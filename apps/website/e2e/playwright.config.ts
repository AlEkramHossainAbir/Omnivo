import { defineConfig, devices } from '@playwright/test';

import { API_PORT, APP_URL, SCENARIOS, type Scenario, siteUrl } from './sites.js';

// Step 23c.4: the website's own Playwright tests, on its built server, like the shop's. One build,
// three servers of it (sites.ts), and a fake API in this process (global-setup.ts).

// One website server for one scenario. Its API_URL is the scenario's folder of the fake API
function site(scenario: Scenario, command: string) {
  return {
    command,
    cwd: '..',
    env: {
      HOST: '127.0.0.1',
      PORT: String(SCENARIOS[scenario]),
      APP_URL,
      API_URL: `http://127.0.0.1:${String(API_PORT)}/${scenario}`,
    },
    // /health never asks the API (src/pages/health.ts), so a server counts as up before the fake
    // API is: Playwright starts the web servers first and the global setup after them
    url: `${siteUrl(scenario)}/health`,
    // Room for the build on a slow CI runner: it takes a few seconds on a laptop
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  };
}

export default defineConfig({
  testDir: '.',
  // *.e2e.ts, like the shop and the ERP app: Vitest takes *.spec.ts (src only, vitest.config.ts)
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // A test.only left in by mistake would quietly make the CI run small
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './global-setup.ts',
  use: {
    // The release's server: the scenario most tests need. The others are opened by full address
    baseURL: siteUrl('release'),
    // On a failure, the whole record (DOM, network, screenshots): `pnpm exec playwright show-trace`
    trace: 'retain-on-failure',
    // No WebGL: a CI runner has no GPU, so the book draws in software and holds the main thread
    // long enough to time a test out. No test looks at the book; the page then runs its no-stage
    // fallback, the same page a browser without WebGL gets
    launchOptions: { args: ['--disable-webgl', '--disable-3d-apis'] },
  },
  // A desktop, and a 390px phone, where the plan cards stack and the header's nav goes
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  // The built server, as the stack runs it (`node dist/server/entry.mjs`), not `astro dev`, which
  // adds its own toolbar and scripts to every page. `astro build` without `astro check`: the type
  // check is its own CI step. Playwright starts the servers one after the other, in this order, and
  // waits for each to answer, so the two later ones start from the build the first one made
  webServer: [
    site('release', 'pnpm exec astro build && node dist/server/entry.mjs'),
    site('unpublished', 'node dist/server/entry.mjs'),
    site('down', 'node dist/server/entry.mjs'),
  ],
});
