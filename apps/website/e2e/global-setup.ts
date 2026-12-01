import { startFakeApi } from './fake-api.js';
import { API_PORT } from './sites.js';

// Step 23c.4: the fake API runs inside Playwright's own process for the whole run. Playwright
// starts the website servers first (webServer), then this; that order is fine, because a website
// server asks the API only when it draws a page, and the first page is opened after this returns.
// The function it returns is the teardown.
export default async function globalSetup(): Promise<() => Promise<void>> {
  const server = await startFakeApi(API_PORT);
  return () =>
    new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
      // The website servers' fetch keeps its connections open for the next page. close() waits
      // for them to end by themselves, which would hold the run open for seconds after the last
      // test. They carry no work at this point
      server.closeAllConnections();
    });
}
