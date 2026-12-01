// Lets plain Node (with its built-in TypeScript type stripping) run the core
// sources, which use extensionless relative imports as bundlers allow.
// Usage: node --import ./solver/ts-resolve.mjs solver/solve.ts
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      const relative = specifier.startsWith('./') || specifier.startsWith('../');
      if (relative && !/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});
