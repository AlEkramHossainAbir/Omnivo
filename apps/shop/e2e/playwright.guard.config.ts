import { defineConfig } from '@playwright/test';

import base from './playwright.config.js';

// Step 29a: the Classic guard (classic-guard.guard.ts), with the same server, widths and port as the
// e2e tests. Its own file name pattern, so `test:e2e` and CI never run it: its pictures belong to
// the machine that took them
export default defineConfig({
  ...base,
  testMatch: '*.guard.ts',
  // Each picture is compared once; a retry would only hide a page that moves on its own
  retries: 0,
});
