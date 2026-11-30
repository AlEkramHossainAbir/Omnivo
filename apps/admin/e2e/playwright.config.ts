import { defineConfig, devices } from '@playwright/test';

// Step 23b.8: the Admin console's browser tests, on MSW's mock API (`pnpm dev:mock`). Its own port:
// the console's `pnpm dev` (5174) and the ERP app's tests (4173) may run at the same time
const PORT = 4174;

export default defineConfig({
  testDir: '.',
  // *.e2e.ts, never *.spec.ts: Vitest's default pattern takes *.spec.ts, and `pnpm test` would try
  // to run these files
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // A test.only left behind would quietly shrink the suite in CI
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${String(PORT)}`,
    // A failed test keeps its whole record (DOM, network, screenshots):
    // `pnpm exec playwright show-trace`
    trace: 'retain-on-failure',
    // The console shows times in the browser's own zone (lib/staff.ts → localTimeZone)
    timezoneId: 'Asia/Dhaka',
  },
  // The two sizes of CLAUDE.md: a desktop, and a 390px phone, where tables become cards (below 860px)
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  // The console on the mock API: no API, Postgres or Docker, so the tests run on CI's plain runner.
  // The real sign-in, team and plan routes are covered by the API's integration tests
  webServer: {
    command: `pnpm exec vite --mode mock --port ${String(PORT)} --strictPort`,
    cwd: '..',
    url: `http://localhost:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
  },
});
