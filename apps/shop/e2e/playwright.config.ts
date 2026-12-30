import { defineConfig, devices } from '@playwright/test';

// Step 26e: the storefront's own Playwright tests, on the built server (decision 8). Its own port:
// the shop's `pnpm dev` (4321) and the ERP app's tests (4173, 4174) can run at the same time.
const PORT = 4331;
// Step 29b.6: the same build started again with SHOP_MOCK_DESIGN=bento, for the tests in e2e/bento/
// (docs/step-29-storefront-designs.en.md, 9.5, moved here from 29c)
const BENTO_PORT = 4332;
// Step 33: the same build with SHOP_MOCK_HERO=picture, for e2e/hero-picture.e2e.ts (both designs:
// Bento through the mock's design preview token)
const HERO_PORT = 4333;
const HERO_TEST = 'hero-picture.e2e.ts';
// Step 34a: the same build with SHOP_MOCK_COD_CHECK, for e2e/cod-check/: a Classic shop whose staff
// call the shopper, and a Bento shop that checks nothing
const CALL_PORT = 4334;
const NO_CHECK_PORT = 4335;
// Step 35a: the same build with SHOP_MOCK_ACCOUNTS=on, for e2e/accounts/: the same tests on a Classic
// shop on a computer and on a Bento shop on a phone. Every other project has the switch off
const ACCOUNTS_PORT = 4336;
const BENTO_ACCOUNTS_PORT = 4337;
// Step 45: the same build with SHOP_MOCK_CHATS=on, for e2e/chat-button.e2e.ts: the same tests on a
// Classic shop on a computer and on a Bento shop on a phone
const CHAT_PORT = 4338;
const BENTO_CHAT_PORT = 4339;
const CHAT_TEST = 'chat-button.e2e.ts';
// Step 46: the same build with SHOP_MOCK_COUNTRIES=on, for e2e/origin-badge.e2e.ts, on the same two
// shops. No phone code, so an order is placed in one page. 4341 is the website's
const ORIGIN_PORT = 4340;
const BENTO_ORIGIN_PORT = 4342;
const ORIGIN_TEST = 'origin-badge.e2e.ts';

export default defineConfig({
  testDir: '.',
  // *.e2e.ts, like the ERP app: vitest picks up *.spec.ts, and these files are not vitest tests
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  // A test.only left in by mistake would quietly make the CI run small
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    // On a failure, the whole record (DOM, network, screenshots): `pnpm exec playwright show-trace`
    trace: 'retain-on-failure',
  },
  // The two widths the storefront is drawn for (CLAUDE.md → Storefront shape and layout): Figma's
  // 1440px desktop, and a 390px phone, below `md`, where the phone layout applies
  // Step 29b.6: the Classic projects leave e2e/bento/ out, so the Classic suite stays what it was
  projects: [
    {
      name: 'desktop',
      testIgnore: ['bento/**', 'cod-check/**', 'accounts/**', HERO_TEST, CHAT_TEST, ORIGIN_TEST],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'phone',
      testIgnore: ['bento/**', 'cod-check/**', 'accounts/**', HERO_TEST, CHAT_TEST, ORIGIN_TEST],
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
    // Step 29b.6: a mock shop in the Bento design, at the desktop width
    {
      name: 'bento',
      testDir: './bento',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://127.0.0.1:${String(BENTO_PORT)}`,
      },
    },
    // Step 29c.8: the same Bento tests on a phone (Pixel 7: touch, no hover), since Bento draws
    // every page itself. A test that only makes sense at one width skips itself by `isMobile`
    {
      name: 'bento-phone',
      testDir: './bento',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: `http://127.0.0.1:${String(BENTO_PORT)}`,
      },
    },
    // Step 33: the mock's hero as one full picture, on a computer and a phone
    {
      name: 'hero-picture',
      testMatch: HERO_TEST,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://127.0.0.1:${String(HERO_PORT)}`,
      },
    },
    {
      name: 'hero-picture-phone',
      testMatch: HERO_TEST,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: `http://127.0.0.1:${String(HERO_PORT)}`,
      },
    },
    // Step 34a
    {
      name: 'cod-call',
      testMatch: 'cod-check/call.e2e.ts',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://127.0.0.1:${String(CALL_PORT)}`,
      },
    },
    {
      name: 'cod-no-check',
      testMatch: 'cod-check/no-check.e2e.ts',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: `http://127.0.0.1:${String(NO_CHECK_PORT)}`,
      },
    },
    // Step 35a
    {
      name: 'accounts',
      testMatch: 'accounts/account.e2e.ts',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://127.0.0.1:${String(ACCOUNTS_PORT)}`,
      },
    },
    {
      name: 'accounts-bento-phone',
      testMatch: 'accounts/*.e2e.ts',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: `http://127.0.0.1:${String(BENTO_ACCOUNTS_PORT)}`,
      },
    },
    // Step 45
    {
      name: 'chat-button',
      testMatch: CHAT_TEST,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://127.0.0.1:${String(CHAT_PORT)}`,
      },
    },
    {
      name: 'chat-button-bento-phone',
      testMatch: CHAT_TEST,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: `http://127.0.0.1:${String(BENTO_CHAT_PORT)}`,
      },
    },
    // Step 46
    {
      name: 'origin-badge',
      testMatch: ORIGIN_TEST,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://127.0.0.1:${String(ORIGIN_PORT)}`,
      },
    },
    {
      name: 'origin-badge-bento-phone',
      testMatch: ORIGIN_TEST,
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        baseURL: `http://127.0.0.1:${String(BENTO_ORIGIN_PORT)}`,
      },
    },
  ],
  // The built server, as staging runs it (`node dist/server/entry.mjs`), not `astro dev`: the
  // cookies are Secure only in a build (src/server/cookies.ts), and `astro dev` adds its own
  // toolbar and scripts to every page. `astro build` without `astro check`: the type check is its
  // own CI step. The mock source answers, so no API, database or Docker is needed
  webServer: [
    {
      command: 'pnpm exec astro build && node dist/server/entry.mjs',
      cwd: '..',
      env: { HOST: '127.0.0.1', PORT: String(PORT) },
      url: `http://127.0.0.1:${String(PORT)}`,
      // Room for the build on a slow CI runner: it takes a few seconds on a laptop
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
    // Step 29b.6: no build here. Playwright starts the servers one after the other, each once the
    // one before answers, so the build above is done; a second `astro build` at the same time
    // would write the same dist/ folder twice. SHOP_MOCK_DESIGN is read when the server starts
    // (astro.config.ts), so one build serves both designs
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: { HOST: '127.0.0.1', PORT: String(BENTO_PORT), SHOP_MOCK_DESIGN: 'bento' },
      url: `http://127.0.0.1:${String(BENTO_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    // Step 33: no build either, like the Bento server
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: { HOST: '127.0.0.1', PORT: String(HERO_PORT), SHOP_MOCK_HERO: 'picture' },
      url: `http://127.0.0.1:${String(HERO_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    // Step 34a: no build either
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: { HOST: '127.0.0.1', PORT: String(CALL_PORT), SHOP_MOCK_COD_CHECK: 'call' },
      url: `http://127.0.0.1:${String(CALL_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(NO_CHECK_PORT),
        SHOP_MOCK_DESIGN: 'bento',
        SHOP_MOCK_COD_CHECK: 'none',
      },
      url: `http://127.0.0.1:${String(NO_CHECK_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    // Step 35a: no build either. No phone code, so an order is placed in one page
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(ACCOUNTS_PORT),
        SHOP_MOCK_ACCOUNTS: 'on',
        SHOP_MOCK_COD_CHECK: 'none',
      },
      url: `http://127.0.0.1:${String(ACCOUNTS_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(BENTO_ACCOUNTS_PORT),
        SHOP_MOCK_DESIGN: 'bento',
        SHOP_MOCK_ACCOUNTS: 'on',
        SHOP_MOCK_COD_CHECK: 'none',
      },
      url: `http://127.0.0.1:${String(BENTO_ACCOUNTS_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    // Step 45: no build either
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(CHAT_PORT),
        SHOP_MOCK_CHATS: 'on',
      },
      url: `http://127.0.0.1:${String(CHAT_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(BENTO_CHAT_PORT),
        SHOP_MOCK_DESIGN: 'bento',
        SHOP_MOCK_CHATS: 'on',
      },
      url: `http://127.0.0.1:${String(BENTO_CHAT_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    // Step 46: no build either
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(ORIGIN_PORT),
        SHOP_MOCK_COUNTRIES: 'on',
        SHOP_MOCK_COD_CHECK: 'none',
      },
      url: `http://127.0.0.1:${String(ORIGIN_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node dist/server/entry.mjs',
      cwd: '..',
      env: {
        HOST: '127.0.0.1',
        PORT: String(BENTO_ORIGIN_PORT),
        SHOP_MOCK_DESIGN: 'bento',
        SHOP_MOCK_COUNTRIES: 'on',
        SHOP_MOCK_COD_CHECK: 'none',
      },
      url: `http://127.0.0.1:${String(BENTO_ORIGIN_PORT)}`,
      timeout: 60_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
