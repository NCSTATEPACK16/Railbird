// Only the slice of Vite's import.meta.glob these tests use, so core needs
// neither @types/node nor vite/client (core's tsconfig has no DOM or Node types).
interface ImportMeta {
  glob<T = unknown>(
    pattern: string | string[],
    options: { query: '?raw'; import: 'default'; eager: true },
  ): Record<string, T>;
}
