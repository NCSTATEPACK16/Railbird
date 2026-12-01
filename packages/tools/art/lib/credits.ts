// art:credits — regenerates the Assets table in CREDITS.md from art/manifest.json.
import type { Manifest } from './manifest.ts';

const HEADER = '| Item | Source | License | AI-generated | Prompt |\n|---|---|---|---|---|\n';
const PUBLIC_PREFIX = 'packages/game/public/';

const cell = (s: string) => s.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
/** Markdown code span that survives a backtick in the value. */
const code = (s: string) => (s.includes('`') ? `\`\` ${cell(s)} \`\`` : `\`${cell(s)}\``);

export function renderAssetsTable(manifest: Manifest): string {
  const rows = Object.keys(manifest.assets)
    .sort()
    .map((path) => {
      const e = manifest.assets[path]!;
      const item = path.startsWith(PUBLIC_PREFIX) ? path.slice(PUBLIC_PREFIX.length) : path;
      const credit = e.credit?.trim();
      const source = credit ? `${e.source} — ${credit}` : e.source;
      const prompt = e.prompt ? code(e.prompt) : '—';
      return `| ${code(item)} | ${cell(source)} | ${cell(e.license)} | ${e.ai_generated ? 'yes' : 'no'} | ${prompt} |\n`;
    });
  return HEADER + rows.join('');
}

/** Swaps the table under `## Assets` (or appends one), leaving all other text untouched. */
export function replaceAssetsTable(md: string, table: string): string {
  const head = /^## Assets[ \t]*$/m.exec(md);
  if (!head) throw new Error('CREDITS.md has no "## Assets" section');
  const start = head.index + head[0].length;
  const next = /^## /m.exec(md.slice(start));
  const end = next ? start + next.index : md.length;
  const section = md.slice(start, end);
  const rest = md.slice(end);

  const lines = section.split('\n');
  const first = lines.findIndex((l) => l.startsWith('| Item |'));
  let body: string;
  if (first === -1) {
    body = section.replace(/\s*$/, '') + '\n\n' + table;
  } else {
    let last = first;
    while (last + 1 < lines.length && lines[last + 1]!.startsWith('|')) last++;
    const before = lines.slice(0, first).join('\n');
    const after = lines.slice(last + 1).join('\n');
    body = before + (before ? '\n' : '') + table + after;
  }
  if (rest && !body.endsWith('\n\n')) body = body.replace(/\n*$/, '\n\n');
  return md.slice(0, start) + body + rest;
}
