import type { PublicPlanCatalog } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { createPreviewReader } from './preview-reader';

const API = 'http://api:3000';
const TOKEN = 'k3J9xQ2mT8vR5nW1pL7cY4hD6fB0aZsEuGiOoNqXwVt';

function draft(preview: boolean): PublicPlanCatalog {
  return {
    release: null,
    publishedAt: null,
    preview,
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
            amount: '1800.00',
          },
        ],
      },
    ],
  };
}

// The API's problem body, as its filter sends it
function problem(status: number, code: string) {
  return { title: 'Not Found', status, detail: 'The preview link is not valid any more.', code };
}

interface Asked {
  url: string;
  method: string | undefined;
  body: unknown;
}

// One answer per reader. null = nothing answers (fetch throws)
function reader(answer: { status: number; body: unknown } | null) {
  const asked: Asked[] = [];
  const warnings: string[] = [];
  const previews = createPreviewReader({
    apiUrl: API,
    fetch: (input, init) => {
      if (typeof input !== 'string') throw new Error('the reader asked with a Request or a URL');
      const sent = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
      asked.push({ url: input, method: init?.method, body: sent });
      if (answer === null) return Promise.reject(new Error('fetch failed'));
      return Promise.resolve(
        new Response(JSON.stringify(answer.body), {
          status: answer.status,
          headers: { 'content-type': 'application/json' },
        }),
      );
    },
    warn: (message) => warnings.push(message),
  });
  return { previews, asked, warnings };
}

describe('createPreviewReader', () => {
  it('posts the token in the body, never in the address', async () => {
    const { previews, asked } = reader({ status: 200, body: draft(true) });
    expect(await previews.read(TOKEN)).toEqual({ state: 'draft', catalog: draft(true) });
    expect(asked).toEqual([
      { url: `${API}/public/v1/plans/preview`, method: 'POST', body: { token: TOKEN } },
    ]);
  });

  it('reads the API’s "not valid any more" as an ended link, quietly', async () => {
    const { previews, warnings } = reader({
      status: 404,
      body: problem(404, 'plan_preview_invalid'),
    });
    expect(await previews.read(TOKEN)).toEqual({ state: 'ended' });
    // An ended link is the normal end of a preview, not something for the server's log
    expect(warnings).toEqual([]);
  });

  it('reads any other 404 as a failure, not as an ended link', async () => {
    // A wrong API_URL that reaches some other server, or a route renamed in the API
    const { previews, warnings } = reader({ status: 404, body: problem(404, 'not_found') });
    expect(await previews.read(TOKEN)).toEqual({ state: 'failed' });
    expect(warnings).toEqual(['[preview] POST /public/v1/plans/preview answered 404']);
  });

  it('fails, and logs why without the token, on each kind of failure', async () => {
    const cases = [
      { answer: null, line: 'got no answer: Error: fetch failed' },
      { answer: { status: 503, body: {} }, line: 'answered 503' },
      {
        answer: { status: 200, body: { release: 'one' } },
        line: 'answered a body that breaks the contract',
      },
      { answer: { status: 200, body: draft(false) }, line: 'answered a release, not a preview' },
    ];
    for (const { answer, line } of cases) {
      const { previews, warnings } = reader(answer);
      expect(await previews.read(TOKEN)).toEqual({ state: 'failed' });
      expect(warnings).toEqual([`[preview] POST /public/v1/plans/preview ${line}`]);
      expect(warnings.join('\n')).not.toContain(TOKEN);
    }
  });

  it('keeps nothing: an ended link after a good answer stays ended', async () => {
    // Two readers would hide the point, so one fetch answers both calls in turn
    const answers = [
      { status: 200, body: draft(true) },
      { status: 404, body: problem(404, 'plan_preview_invalid') },
    ];
    const previews = createPreviewReader({
      apiUrl: API,
      fetch: () => {
        const answer = answers.shift();
        if (answer === undefined) throw new Error('the test asked once too often');
        return Promise.resolve(
          new Response(JSON.stringify(answer.body), { status: answer.status }),
        );
      },
      warn: () => undefined,
    });
    expect((await previews.read(TOKEN)).state).toBe('draft');
    expect(await previews.read(TOKEN)).toEqual({ state: 'ended' });
  });
});
