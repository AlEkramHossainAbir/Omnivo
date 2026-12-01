import { describe, expect, it } from 'vitest';

import { PermanentJobError } from '../common/outbox/outbox.js';
import { CloudflarePurger, type WebsitePurgeSettings } from './cloudflare-purge.js';

const SETTINGS: WebsitePurgeSettings = {
  zoneId: '023e105f4ecef8ad9ca31a8372d0c353',
  token: 'Y8wq2m4b1c3d5e6f7g8h9i0jKlMnOpQrStUvWxYz',
  urls: ['https://omnivosoft.com/'],
};

// A fetch that answers one body and remembers what it was asked, as the courier adapter's test does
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
  return { calls, fetchFn };
}

// Cloudflare's own error shape: { success: false, errors: [{ code, message }] }
function refused(code: number, status: number) {
  return answering({ success: false, errors: [{ code, message: 'Authentication error' }] }, status);
}

describe('Cloudflare purge (step 23c)', () => {
  it('asks the zone to clear the page by its address, with the token as a bearer', async () => {
    const { calls, fetchFn } = answering({ success: true, errors: [], result: { id: 'p1' } });
    await new CloudflarePurger(SETTINGS, fetchFn).purge();
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(
      'https://api.cloudflare.com/client/v4/zones/023e105f4ecef8ad9ca31a8372d0c353/purge_cache',
    );
    expect(call?.init?.method).toBe('POST');
    expect(new Headers(call?.init?.headers).get('Authorization')).toBe(`Bearer ${SETTINGS.token}`);
    expect(call?.init?.body).toBe(JSON.stringify({ files: ['https://omnivosoft.com/'] }));
  });

  // The same answer on every try: no retries, and the token never in the message
  it.each([400, 401, 403])('stops at once on HTTP %i', async (status) => {
    const purge = new CloudflarePurger(SETTINGS, refused(10000, status).fetchFn).purge();
    await expect(purge).rejects.toBeInstanceOf(PermanentJobError);
    await expect(purge).rejects.toThrow(`HTTP ${String(status)}, codes 10000`);
    await expect(purge).rejects.not.toThrow(SETTINGS.token);
  });

  it.each([429, 500, 503])('tries again on HTTP %i', async (status) => {
    const purge = new CloudflarePurger(SETTINGS, refused(971, status).fetchFn).purge();
    await expect(purge).rejects.toThrow(`Cloudflare did not purge (HTTP ${String(status)}`);
    await expect(purge).rejects.not.toBeInstanceOf(PermanentJobError);
  });

  // A 200 is not a purge: only success: true is
  it('tries again on a 200 that is not a success, or not JSON', async () => {
    await expect(
      new CloudflarePurger(SETTINGS, answering({ success: false, errors: [] }).fetchFn).purge(),
    ).rejects.toThrow('HTTP 200');
    await expect(
      new CloudflarePurger(SETTINGS, answering('<html>Bad gateway</html>').fetchFn).purge(),
    ).rejects.toThrow('HTTP 200');
  });

  it('tries again when Cloudflare does not answer, naming only the error', async () => {
    const timeout: typeof fetch = () =>
      Promise.reject(new DOMException('The operation timed out.', 'TimeoutError'));
    await expect(new CloudflarePurger(SETTINGS, timeout).purge()).rejects.toThrow(
      'Cloudflare did not answer (TimeoutError)',
    );
  });
});
