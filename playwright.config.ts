import { defineConfig } from '@playwright/test';

const isCI = Boolean(process.env['CI']);
const url = 'http://localhost:4173';

/** Runs against the production build, so what is tested is what is deployed. */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: url, trace: 'on-first-retry' },
  // No device preset: presets spoof a Windows user agent, which would make the app
  // expect Ctrl shortcuts even when the tests run on macOS.
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
