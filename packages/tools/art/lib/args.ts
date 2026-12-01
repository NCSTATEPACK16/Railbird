// Tiny argv parser shared by the art CLIs: `--key value`, `--flag`, and positionals.
export type ArgSpec = { options?: string[]; flags?: string[] };
export type Args = { opts: Record<string, string>; flags: Set<string>; positional: string[] };

export function parseArgs(argv: string[], spec: ArgSpec): Args {
  const opts: Record<string, string> = {};
  const flags = new Set<string>();
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const name = a.slice(2);
    if (spec.flags?.includes(name)) flags.add(name);
    else if (spec.options?.includes(name)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`--${name} needs a value`);
      opts[name] = v;
    } else throw new Error(`unknown option --${name}`);
  }
  return { opts, flags, positional };
}

/** Runs a CLI body, printing errors as one clean message and exiting 1. */
export function main(name: string, body: () => number | void): void {
  try {
    process.exitCode = body() ?? 0;
  } catch (e) {
    console.error(`${name}: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
