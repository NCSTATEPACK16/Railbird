import { defineConfig } from '@playwright/test';

// WebKit at the PLAN §3 device sizes. Screenshots land in docs/screenshots/cardlab/.
// The suite runs against the production build (vite preview), which is what Netlify serves.
// E2E_PORT lets parallel worktrees run the suite side by side.
const PORT = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    browserName: 'webkit',
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm build && pnpm preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false, // always serve a fresh build, never a stale preview
    timeout: 120_000,
  },
});
