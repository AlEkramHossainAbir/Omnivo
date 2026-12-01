// Step 23c.4: the addresses of the website's browser tests. The config starts the servers on them,
// the global setup starts the fake API, and the tests open the pages.

// The website reads the API on every page and keeps nothing fresh (src/server/plan-reader.ts), so
// what a page shows depends only on what the API answers. Each case gets its own website server,
// pointed at its own folder of one fake API (API_URL keeps a path, src/server/config.ts). A test
// never switches a shared fake from one answer to another, so the tests can run in parallel
// without one test's switch landing in another test's page.
export const SCENARIOS = {
  // The newest release has plans and an add-on
  release: 4351,
  // Nothing published yet: the API answers `release: null` and no products
  unpublished: 4352,
  // The API answers 503 to every page, and the server has never had a good answer to keep
  down: 4353,
} as const;
export type Scenario = keyof typeof SCENARIOS;

// Its own ports: the website's `pnpm dev` (4341), the shop's tests (4331) and the ERP app's and
// the console's tests (4173, 4174) can all run at the same time as these
export const API_PORT = 4350;

export function siteUrl(scenario: Scenario): string {
  return `http://127.0.0.1:${String(SCENARIOS[scenario])}`;
}

// The app's address the website writes into its links. The tests read the links and never follow
// them, so a name that resolves nowhere (.test is reserved for that) is enough
export const APP_URL = 'https://app.omnivo.test';
