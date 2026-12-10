import { describe, expect, it } from 'vitest';

import { CloudflareCallError, CloudflareSaas } from './cloudflare-saas.js';

const SETTINGS = {
  zoneId: '023e105f4ecef8ad9ca31a8372d0c353',
  token: 'cf-saas-token-at-least-twenty-chars',
};
const BASE =
  'https://api.cloudflare.com/client/v4/zones/023e105f4ecef8ad9ca31a8372d0c353/custom_hostnames';

// A fetch that answers one body and remembers what it was asked, as the purge's test does
function answering(body: unknown, status = 200) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  return { calls, fetchFn, saas: new CloudflareSaas(SETTINGS, fetchFn) };
}

function hostname(status: string, ssl: string, extra: Record<string, unknown> = {}) {
  return { id: 'cf-1', hostname: 'www.sunanshop.com', status, ssl: { status: ssl }, ...extra };
}

const ok = (result: unknown) => ({ success: true, errors: [], result });

describe('Cloudflare for SaaS (step 29f)', () => {
  it('makes the hostname with a certificate checked over HTTP (G3), the token as a bearer', async () => {
    const { calls, saas } = answering(ok(hostname('pending', 'initializing')));
    const answer = await saas.create('www.sunanshop.com');
    expect(answer).toEqual({
      kind: 'made',
      hostname: {
        id: 'cf-1',
        hostname: 'www.sunanshop.com',
        state: { kind: 'pending', detail: null },
      },
    });
    expect(calls[0]?.url).toBe(BASE);
    expect(calls[0]?.init?.method).toBe('POST');
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe(
      `Bearer ${SETTINGS.token}`,
    );
    const body = calls[0]?.init?.body;
    expect(typeof body === 'string' ? JSON.parse(body) : body).toEqual({
      hostname: 'www.sunanshop.com',
      ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
    });
  });

  // Active only when both are: a shop must not open on a name whose certificate is not issued
  it.each([
    ['active', 'active', { kind: 'active' }],
    ['active_redeploying', 'active', { kind: 'active' }],
    ['active', 'pending_validation', { kind: 'pending', detail: null }],
    ['pending', 'pending_validation', { kind: 'pending', detail: null }],
    ['blocked', 'active', { kind: 'refused', detail: null }],
    ['moved', 'active', { kind: 'gone', detail: null }],
    ['deleted', 'deleted', { kind: 'gone', detail: null }],
    // A word this code does not know is pending, never a failure
    ['something_new', 'something_new', { kind: 'pending', detail: null }],
  ])('reads %s / %s', async (status, ssl, state) => {
    const { saas } = answering(ok(hostname(status, ssl)));
    expect((await saas.get('cf-1'))?.state).toEqual(state);
  });

  it("keeps Cloudflare's words about what it waits for, on one short line", async () => {
    const { saas } = answering(
      ok(
        hostname('pending', 'pending_validation', {
          verification_errors: ['custom hostname does not\n CNAME to this zone.'],
        }),
      ),
    );
    expect((await saas.get('cf-1'))?.state).toEqual({
      kind: 'pending',
      detail: 'custom hostname does not CNAME to this zone.',
    });
  });

  it('finds a hostname by its name, and answers null for none', async () => {
    const found = answering(ok([hostname('active', 'active')]));
    expect((await found.saas.find('www.sunanshop.com'))?.id).toBe('cf-1');
    expect(found.calls[0]?.url).toBe(`${BASE}?hostname=www.sunanshop.com`);
    expect(await answering(ok([])).saas.find('www.sunanshop.com')).toBeNull();
  });

  it('answers null for a hostname that is gone, and deleting one is done', async () => {
    const missing = {
      success: false,
      errors: [{ code: 1436, message: 'not found' }],
      result: null,
    };
    expect(await answering(missing, 404).saas.get('cf-1')).toBeNull();
    await expect(answering(missing, 404).saas.remove('cf-1')).resolves.toBeUndefined();
    const deleted = answering(ok({ id: 'cf-1' }));
    await deleted.saas.remove('cf-1');
    expect(deleted.calls[0]?.init?.method).toBe('DELETE');
    expect(deleted.calls[0]?.url).toBe(`${BASE}/cf-1`);
  });

  // Cloudflare's no about the name goes on the card
  it("gives a refused create Cloudflare's words", async () => {
    const { saas } = answering(
      { success: false, errors: [{ code: 1406, message: 'Duplicate custom hostname found.' }] },
      409,
    );
    expect(await saas.create('www.sunanshop.com')).toEqual({
      kind: 'refused',
      detail: 'Duplicate custom hostname found.',
    });
  });

  // About us, not the name: a throw, so the domain keeps its status and the job tries again
  it.each([401, 403, 429, 500, 503])('throws on HTTP %i, never with the token', async (status) => {
    const { saas } = answering(
      { success: false, errors: [{ code: 10000, message: 'Authentication error' }] },
      status,
    );
    const create = saas.create('www.sunanshop.com');
    await expect(create).rejects.toBeInstanceOf(CloudflareCallError);
    await expect(create).rejects.toThrow(`HTTP ${String(status)}, codes 10000`);
    await expect(create).rejects.not.toThrow(SETTINGS.token);
  });

  it('throws on a 200 that is not a success, or not JSON', async () => {
    await expect(answering('<html>Bad gateway</html>').saas.get('cf-1')).rejects.toThrow(
      'HTTP 200',
    );
    await expect(
      answering({ success: false, errors: [] }).saas.find('www.sunanshop.com'),
    ).rejects.toThrow('HTTP 200');
  });

  it('throws when Cloudflare does not answer, naming only the error', async () => {
    const timeout: typeof fetch = () =>
      Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'));
    await expect(new CloudflareSaas(SETTINGS, timeout).get('cf-1')).rejects.toThrow(
      'Cloudflare did not answer (TimeoutError)',
    );
  });
});
