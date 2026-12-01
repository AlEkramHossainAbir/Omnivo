import { z } from 'zod';

import { PermanentJobError } from '../common/outbox/outbox.js';

// Step 23c: clears the CDN's copy of the website's pricing pages. Cloudflare's "purge by URL"
// (POST /zones/<zone>/purge_cache with { files }), which every Cloudflare plan has. The website's
// Cache Rule leaves the query string out of the cache key, so clearing "/" also clears "/?utm=…"
// (docs/vps-deploy.en.md).

const PURGE_API = 'https://api.cloudflare.com/client/v4/zones';

// Cloudflare answers in about a second. 15 seconds is a slow network, not an answer to wait for:
// the job tries again 10 seconds later
const TIMEOUT_MS = 15_000;

// What the worker's config gives (config.ts → websitePurgeConfig): the zone, a token that may only
// purge that zone's cache, and the whole addresses to clear
export interface WebsitePurgeSettings {
  zoneId: string;
  token: string;
  urls: readonly string[];
}

// Only what the code reads. Cloudflare's answer has more (result.id, messages); a field added there
// must not fail a purge that worked
const answerSchema = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number(), message: z.string() })).default([]),
});

export class CloudflarePurger {
  // fetch is a parameter so the unit test can answer for Cloudflare (as the courier adapter does)
  constructor(
    private readonly settings: WebsitePurgeSettings,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  // Resolves once Cloudflare said success. Throws PermanentJobError when trying again cannot help
  // (a wrong zone or token: 400, 401, 403) and a plain Error when it can (no answer, 429, 5xx), so
  // the job's retries are spent only where they may work. Never logs or throws the token
  async purge(): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchFn(`${PURGE_API}/${this.settings.zoneId}/purge_cache`, {
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          Authorization: `Bearer ${this.settings.token}`,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({ files: this.settings.urls }),
      });
    } catch (error) {
      // Only the error's name in the message, which BullMQ keeps on the job; the error itself
      // stays as the cause for a debugger. The token is in a header, never in either
      throw new Error(
        `Cloudflare did not answer (${error instanceof Error ? error.name : 'unknown error'})`,
        { cause: error },
      );
    }

    const body = answerSchema.safeParse(await response.json().catch(() => null));
    const codes = body.success ? body.data.errors.map((error) => error.code).join(', ') : '';
    const said = `HTTP ${String(response.status)}${codes === '' ? '' : `, codes ${codes}`}`;

    if (response.ok && body.success && body.data.success) return;
    // The token or the zone is wrong, or the token may not purge: the same answer on every try
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new PermanentJobError(`Cloudflare refused the purge (${said})`);
    }
    // 429 (too many purges in a minute), 5xx, or a 200 that is not a success: worth another try.
    // The worker logs each failed try (website-purge-runner.ts)
    throw new Error(`Cloudflare did not purge (${said})`);
  }
}
