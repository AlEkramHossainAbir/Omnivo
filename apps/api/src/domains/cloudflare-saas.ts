import { z } from 'zod';

import {
  type CreateAnswer,
  type CustomHostname,
  type CustomHostnames,
  detailOf,
  type HostnameState,
} from './custom-hostnames.js';

// Step 29f: Cloudflare for SaaS's custom hostnames API, on the zone of the shops' fallback origin
// (config.ts → domainsConfig). Four calls, all under /zones/<zone>/custom_hostnames.

const API = 'https://api.cloudflare.com/client/v4/zones';

// Cloudflare answers in about a second; 15 seconds is a slow network, not an answer to wait for.
// The job or the next 5-minute check asks again
const TIMEOUT_MS = 15_000;

export interface CloudflareSaasSettings {
  zoneId: string;
  token: string;
}

// The two statuses of a custom hostname, as Cloudflare names them. Only the ones the code acts
// on: any other word is "pending" (Cloudflare adds new ones from time to time, and a word this
// code does not know must never fail a check or mark a shop's domain as refused)
const BLOCKED = new Set(['blocked', 'pending_blocked', 'test_blocked']);
const GONE = new Set(['moved', 'deleted', 'pending_deletion']);
const SERVING = new Set(['active', 'active_redeploying']);

// Only what the code reads: a field added to the answer must not fail a check that worked.
// .catch on the words: an answer whose status is missing or not a string is "pending" (above)
const hostnameSchema = z.object({
  id: z.string().min(1),
  hostname: z.string(),
  status: z.string().catch('pending'),
  ssl: z
    .object({
      status: z.string().catch('pending'),
      validation_errors: z.array(z.object({ message: z.string() })).catch([]),
    })
    .partial()
    .nullish(),
  verification_errors: z.array(z.string()).catch([]).optional(),
});
type HostnameBody = z.infer<typeof hostnameSchema>;

const envelopeSchema = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number(), message: z.string() })).catch([]),
  // Missing on an error answer
  result: z.unknown().optional(),
});

// What Cloudflare's answer says about the domain. A certificate that is not issued yet keeps a
// serving hostname "pending": the shop must not open on a name the browser would warn about
function stateOf(body: HostnameBody): HostnameState {
  const words =
    detailOf(body.verification_errors?.[0]) ?? detailOf(body.ssl?.validation_errors?.[0]?.message);
  if (BLOCKED.has(body.status)) return { kind: 'refused', detail: words };
  if (GONE.has(body.status)) return { kind: 'gone', detail: words };
  if (SERVING.has(body.status) && body.ssl?.status === 'active') return { kind: 'active' };
  return { kind: 'pending', detail: words };
}

function toHostname(body: HostnameBody): CustomHostname {
  return { id: body.id, hostname: body.hostname, state: stateOf(body) };
}

// Thrown when the call went wrong, never for the domain's own answer (custom-hostnames.ts). The
// message names the HTTP status and Cloudflare's codes only: never the token
export class CloudflareCallError extends Error {}

export class CloudflareSaas implements CustomHostnames {
  // fetch is a parameter so the unit test can answer for Cloudflare (as the purge's test does)
  constructor(
    private readonly settings: CloudflareSaasSettings,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async create(hostname: string): Promise<CreateAnswer> {
    const answer = await this.call('POST', '', {
      hostname,
      // G3: the certificate is checked over HTTP through the CNAME itself, so the owner adds one
      // DNS record and no TXT. TLS 1.2 at least, as on the rest of the zone
      ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
    });
    if (answer.ok)
      return { kind: 'made', hostname: toHostname(hostnameSchema.parse(answer.result)) };
    // A 4xx with Cloudflare's own errors is its word on the name (taken by another account, not a
    // name it takes): the card shows it. 401, 403 and 429 are about us, not the name: tried again
    if (answer.status >= 400 && answer.status < 500 && ![401, 403, 429].includes(answer.status)) {
      return {
        kind: 'refused',
        detail: detailOf(answer.errors.map((error) => error.message).join('; ')) ?? 'refused',
      };
    }
    throw this.failure(answer);
  }

  async find(hostname: string): Promise<CustomHostname | null> {
    const answer = await this.call('GET', `?${new URLSearchParams({ hostname }).toString()}`);
    if (!answer.ok) throw this.failure(answer);
    // ?hostname= is an exact match at Cloudflare; the filter is for a name in other letters case
    const list = z.array(hostnameSchema).parse(answer.result);
    const found = list.find((body) => body.hostname.toLowerCase() === hostname);
    return found === undefined ? null : toHostname(found);
  }

  async get(id: string): Promise<CustomHostname | null> {
    const answer = await this.call('GET', `/${encodeURIComponent(id)}`);
    if (answer.ok) return toHostname(hostnameSchema.parse(answer.result));
    if (answer.status === 404) return null;
    throw this.failure(answer);
  }

  async remove(id: string): Promise<void> {
    const answer = await this.call('DELETE', `/${encodeURIComponent(id)}`);
    if (answer.ok || answer.status === 404) return;
    throw this.failure(answer);
  }

  private async call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<{
    ok: boolean;
    status: number;
    errors: { code: number; message: string }[];
    result: unknown;
  }> {
    let response: Response;
    try {
      response = await this.fetchFn(`${API}/${this.settings.zoneId}/custom_hostnames${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.settings.token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // A timeout or a network error: its name only, never the request (it has the token)
      throw new CloudflareCallError(
        `Cloudflare did not answer (${error instanceof Error ? error.name : 'unknown'})`,
      );
    }
    // A body that is not Cloudflare's JSON (a proxy's HTML page) is no answer: an empty envelope,
    // so a 502 page is a failure with its status and a 200 page is not a success
    const parsed = envelopeSchema.safeParse(await response.json().catch(() => null));
    const envelope = parsed.success ? parsed.data : { success: false, errors: [], result: null };
    return {
      ok: response.ok && envelope.success,
      status: response.status,
      errors: envelope.errors,
      result: envelope.result,
    };
  }

  private failure(answer: { status: number; errors: { code: number }[] }): CloudflareCallError {
    const codes = answer.errors.map((error) => String(error.code)).join(', ') || 'none';
    return new CloudflareCallError(
      `Cloudflare's custom hostnames failed (HTTP ${String(answer.status)}, codes ${codes})`,
    );
  }
}
