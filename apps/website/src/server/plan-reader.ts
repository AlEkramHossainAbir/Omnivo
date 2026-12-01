import { type PublicPlanCatalog, publicPlanCatalogSchema, routes } from '@omnivo/contracts';

// Step 23c (decision 2): how the website's server gets the newest release for the pricing section.
//
// It asks the API on every page it draws. There is no "fresh for a minute" copy in memory: the
// CDN in front already keeps the page for 5 minutes, and Publish clears the CDN. A copy here would
// outlive that clearing: Cloudflare would fetch the page again at once, get the old copy from this
// memory, and keep the old prices for 5 more minutes.
//
// What it does keep is the last good answer, only to use when the API fails (down, slow, a 5xx, a
// body that breaks the contract). A marketing page that loses its prices for a minute is worse
// than one that shows the prices of a minute ago.

export type PlanRead =
  // The API answered now
  | { state: 'fresh'; catalog: PublicPlanCatalog }
  // The API failed; this is the last answer it gave this process
  | { state: 'kept'; catalog: PublicPlanCatalog }
  // The API failed and nothing was kept (the server just started): the section is hidden
  | { state: 'none' };

export interface PlanReader {
  read(): Promise<PlanRead>;
}

export interface PlanReaderOptions {
  apiUrl: string;
  // How long a page waits for the API before it uses the kept answer. The page is drawn for the
  // CDN, so a visitor rarely waits at all, but a page that hangs 8 seconds when the API does is
  // worse than one with a minute-old price
  timeoutMs?: number;
  // For the tests, which answer without a network and keep the log quiet
  fetch?: typeof fetch;
  warn?: (message: string) => void;
}

export function createPlanReader({
  apiUrl,
  timeoutMs = 3_000,
  fetch: send = fetch,
  warn = (message) => {
    console.warn(message);
  },
}: PlanReaderOptions): PlanReader {
  const path = routes.publicPlans.plans.path;
  let kept: PublicPlanCatalog | null = null;

  // The catalog, or null after a log line that says why not. Never throws: every failure ends in
  // the kept answer or a page without prices, never in a 500 for the whole home page
  async function ask(): Promise<PublicPlanCatalog | null> {
    let response: Response;
    try {
      response = await send(`${apiUrl}${path}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      warn(`[plans] GET ${path} got no answer: ${String(error)}`);
      return null;
    }
    if (response.status !== 200) {
      warn(`[plans] GET ${path} answered ${String(response.status)}`);
      return null;
    }
    const body: unknown = await response.json().catch(() => null);
    const parsed = publicPlanCatalogSchema.safeParse(body);
    if (!parsed.success) {
      warn(`[plans] GET ${path} answered a body that breaks the contract`);
      return null;
    }
    // The newest release is never a preview. One that says so (a routing mistake that sent the
    // preview route's answer) must not reach the cached page, nor be kept
    if (parsed.data.preview) {
      warn(`[plans] GET ${path} answered a preview`);
      return null;
    }
    return parsed.data;
  }

  return {
    async read() {
      const catalog = await ask();
      if (catalog === null)
        return kept === null ? { state: 'none' } : { state: 'kept', catalog: kept };
      // Two pages drawn at once can get their answers in either order. Release numbers only grow,
      // so the older of two answers never replaces the newer one as the kept answer
      if (kept === null || (catalog.release ?? 0) >= (kept.release ?? 0)) kept = catalog;
      return { state: 'fresh', catalog };
    },
  };
}

// The page's Cache-Control for what the reader gave (decision 2). The browser always asks again
// (max-age=0) and gets the CDN's copy; s-maxage is how long the CDN keeps it.
// - fresh: 5 minutes. A Publish clears it before then (the worker's purge job, part 1)
// - kept or none: 30 seconds, so the CDN asks again soon after the API is back. A page with no
//   prices kept for 5 minutes would hide the prices for 5 minutes after a one-second blip
export function pageCacheControl(read: PlanRead): string {
  return read.state === 'fresh'
    ? 'public, max-age=0, s-maxage=300'
    : 'public, max-age=0, s-maxage=30';
}
