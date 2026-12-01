import type { PublicPlanCatalog } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { createPlanReader, pageCacheControl, type PlanRead } from './plan-reader';

const API = 'http://api:3000';

function release(n: number): PublicPlanCatalog {
  return {
    release: n,
    publishedAt: '2026-11-30T06:00:00.000Z',
    preview: false,
    products: [
      {
        code: 'starter',
        type: 'plan',
        name: { en: 'Starter', bn: null },
        audience: { en: 'For a shop', bn: null },
        bullets: [],
        badge: null,
        highlight: false,
        contactSales: false,
        prices: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            interval: 'month',
            currency: 'BDT',
            amount: `${String(n)}00.00`,
          },
        ],
      },
    ],
  };
}

// A fake API: each call takes the next answer from the list. A function answer throws, as fetch
// does when nothing answers
type Answer = { status: number; body: unknown } | (() => never);

function fakeApi(answers: Answer[]) {
  const asked: string[] = [];
  // The reader always asks with a string address, so anything else is the test's own mistake
  const send: typeof fetch = (input) => {
    if (typeof input !== 'string') throw new Error('the reader asked with a Request or a URL');
    asked.push(input);
    const answer = answers.shift();
    if (answer === undefined) throw new Error('the test asked once too often');
    if (typeof answer === 'function') return Promise.reject(new Error('fetch failed'));
    return Promise.resolve(
      new Response(JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'content-type': 'application/json' },
      }),
    );
  };
  return { send, asked };
}

const fails = (): never => {
  throw new Error('fetch failed');
};

function reader(answers: Answer[]) {
  const api = fakeApi(answers);
  const warnings: string[] = [];
  const plans = createPlanReader({
    apiUrl: API,
    fetch: api.send,
    warn: (message) => warnings.push(message),
  });
  return { plans, asked: api.asked, warnings };
}

describe('createPlanReader', () => {
  it('asks the API on every read, at the public route', async () => {
    const { plans, asked } = reader([
      { status: 200, body: release(1) },
      { status: 200, body: release(2) },
    ]);
    expect(await plans.read()).toEqual({ state: 'fresh', catalog: release(1) });
    // No copy in memory: a Publish in between shows on the next read (decision 2)
    expect(await plans.read()).toEqual({ state: 'fresh', catalog: release(2) });
    expect(asked).toEqual([`${API}/public/v1/plans`, `${API}/public/v1/plans`]);
  });

  it('has nothing before any good answer', async () => {
    const { plans, warnings } = reader([fails]);
    expect(await plans.read()).toEqual({ state: 'none' });
    expect(warnings).toEqual(['[plans] GET /public/v1/plans got no answer: Error: fetch failed']);
  });

  it('falls back to the last good answer on each kind of failure', async () => {
    const { plans, warnings } = reader([
      { status: 200, body: release(4) },
      fails,
      { status: 503, body: { code: 'unavailable' } },
      { status: 200, body: { release: 'five' } },
      { status: 200, body: { ...release(5), preview: true } },
    ]);
    await plans.read();
    for (let i = 0; i < 4; i += 1) {
      expect(await plans.read()).toEqual({ state: 'kept', catalog: release(4) });
    }
    expect(warnings).toEqual([
      '[plans] GET /public/v1/plans got no answer: Error: fetch failed',
      '[plans] GET /public/v1/plans answered 503',
      '[plans] GET /public/v1/plans answered a body that breaks the contract',
      '[plans] GET /public/v1/plans answered a preview',
    ]);
  });

  it('keeps "nothing published" as a good answer too', async () => {
    const empty = { release: null, publishedAt: null, preview: false, products: [] };
    const { plans } = reader([{ status: 200, body: empty }, fails]);
    await plans.read();
    expect(await plans.read()).toEqual({ state: 'kept', catalog: empty });
  });

  it('never lets an older answer replace a newer one as the kept answer', async () => {
    // Two pages drawn at once: release 7 arrives first, then the slower request's release 6
    const { plans } = reader([
      { status: 200, body: release(7) },
      { status: 200, body: release(6) },
      fails,
    ]);
    await plans.read();
    // The page that asked gets what the API said to it
    expect(await plans.read()).toEqual({ state: 'fresh', catalog: release(6) });
    expect(await plans.read()).toEqual({ state: 'kept', catalog: release(7) });
  });

  it('gives up after its timeout', async () => {
    const plans = createPlanReader({
      apiUrl: API,
      timeoutMs: 20,
      // An API that never answers, but stops when the page's signal ends it, as fetch does
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('The operation was aborted due to timeout'));
          });
        }),
      warn: () => undefined,
    });
    expect(await plans.read()).toEqual({ state: 'none' });
  });
});

describe('pageCacheControl', () => {
  it('lets the CDN keep a fresh page 5 minutes and anything else 30 seconds', () => {
    const fresh: PlanRead = { state: 'fresh', catalog: release(1) };
    const kept: PlanRead = { state: 'kept', catalog: release(1) };
    expect(pageCacheControl(fresh)).toBe('public, max-age=0, s-maxage=300');
    expect(pageCacheControl(kept)).toBe('public, max-age=0, s-maxage=30');
    expect(pageCacheControl({ state: 'none' })).toBe('public, max-age=0, s-maxage=30');
  });
});
