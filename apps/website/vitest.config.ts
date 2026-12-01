import { defineConfig } from 'vitest/config';

// Step 23c: the website's plain TypeScript (the pricing rules, the plan reader, the config). The
// Astro components are checked by `astro check` and, from part 4, in a browser.
export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
  },
});
