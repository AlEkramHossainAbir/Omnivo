import {
  type ErrorCode,
  type PublicPlanCatalog,
  problemSchema,
  publicPlanCatalogSchema,
  routes,
} from '@omnivo/contracts';

// Step 23c (decision 5): how the preview page's server asks the API for the draft. Unlike the
// plan reader (plan-reader.ts), it keeps nothing: a draft is one person's work in progress, and an
// answer for one token must never be shown for another, nor after its link has ended.

export type PreviewRead =
  // The draft, as the pricing section would show it once published
  | { state: 'draft'; catalog: PublicPlanCatalog }
  // The link is wrong, ended or deleted. The API does not say which, on purpose
  | { state: 'ended' }
  // The API could not answer: worth a "Try again", unlike an ended link
  | { state: 'failed' };

export interface PreviewReader {
  read(token: string): Promise<PreviewRead>;
}

export interface PreviewReaderOptions {
  apiUrl: string;
  // Longer than the home page's 3 seconds: here a person from the team waits for the answer, and
  // there is no kept answer to fall back on, so a slow answer beats an error
  timeoutMs?: number;
  // For the tests
  fetch?: typeof fetch;
  warn?: (message: string) => void;
}

// The one answer that means "this link does not work". Any other 404 (a wrong API_URL that reaches
// some other server, a route renamed in the API) is a failure: telling the team their link ended
// would send them to make new links that fail the same way
const ENDED: ErrorCode = 'plan_preview_invalid';

export function createPreviewReader({
  apiUrl,
  timeoutMs = 5_000,
  fetch: send = fetch,
  warn = (message) => {
    console.warn(message);
  },
}: PreviewReaderOptions): PreviewReader {
  const { method, path } = routes.publicPlans.preview;

  return {
    async read(token) {
      let response: Response;
      try {
        // The token goes in the body, never in the address: the API's access log keeps addresses
        response = await send(`${apiUrl}${path}`, {
          method,
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        // The log line names the route, never the token: a log is read by more people than the
        // console's Publish page
        warn(`[preview] ${method} ${path} got no answer: ${String(error)}`);
        return { state: 'failed' };
      }
      const body: unknown = await response.json().catch(() => null);
      if (response.status === 404 && problemSchema.safeParse(body).data?.code === ENDED) {
        return { state: 'ended' };
      }
      if (response.status !== 200) {
        warn(`[preview] ${method} ${path} answered ${String(response.status)}`);
        return { state: 'failed' };
      }
      const parsed = publicPlanCatalogSchema.safeParse(body);
      if (!parsed.success) {
        warn(`[preview] ${method} ${path} answered a body that breaks the contract`);
        return { state: 'failed' };
      }
      // The mirror of the plan reader's check: an answer that is not a preview is a release, and a
      // page that says "draft" over the published prices would make the team think the draft is
      // already out
      if (!parsed.data.preview) {
        warn(`[preview] ${method} ${path} answered a release, not a preview`);
        return { state: 'failed' };
      }
      return { state: 'draft', catalog: parsed.data };
    },
  };
}
