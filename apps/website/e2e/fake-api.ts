import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import {
  type ErrorCode,
  type PlanInterval,
  type PublicPlan,
  type PublicPlanCatalog,
  routes,
} from '@omnivo/contracts';

import { SCENARIOS, type Scenario } from './sites.js';

// Step 23c.4: the two API routes the website's server calls, answered from memory. The global
// setup starts it once for every test (global-setup.ts). It answers only what the website asks,
// with the contract's own types, so a change to the contract that the website must follow breaks
// the type check here too.

const price = (interval: PlanInterval, amount: string): PublicPlan['prices'][number] => ({
  id: randomUUID(),
  interval,
  currency: 'BDT',
  amount,
});
const en = (text: string): PublicPlan['name'] => ({ en: text, bn: null });

function plan(code: string, fields: Partial<PublicPlan>): PublicPlan {
  return {
    code,
    type: 'plan',
    name: en(code),
    audience: en(''),
    bullets: [],
    badge: null,
    highlight: false,
    contactSales: false,
    prices: [],
    ...fields,
  };
}

// The newest release. Each product is there for a rule of src/data/pricing.ts that a visitor can
// see: a ৳0 plan ("Start free"), two plans whose year saves exactly 2 months (the switch's pill),
// a highlighted plan with a badge, a "Talk to us" plan, and an add-on in the list under the cards
const products: PublicPlan[] = [
  plan('free', {
    name: en('Free'),
    audience: en('To try Omnivo with one person'),
    bullets: [en('1 user')],
    prices: [price('month', '0.00')],
  }),
  plan('starter', {
    name: en('Starter'),
    audience: en('For a shop or a small trader'),
    bullets: [en('Up to 5 users'), en('POS counter')],
    prices: [price('month', '1500.00'), price('year', '15000.00')],
  }),
  plan('growth', {
    name: en('Growth'),
    audience: en('For a distributor with depots'),
    bullets: [en('Up to 25 users')],
    badge: en('Most popular'),
    highlight: true,
    prices: [price('month', '4500.00'), price('year', '45000.00')],
  }),
  plan('enterprise', {
    name: en('Enterprise'),
    audience: en('For a factory with many branches'),
    contactSales: true,
  }),
  plan('shop_addon', {
    type: 'addon',
    name: en('Online shop'),
    audience: en('Your own shop at your own address'),
    bullets: [en('Steadfast booking')],
    prices: [price('month', '800.00'), price('year', '8000.00')],
  }),
];

const release: PublicPlanCatalog = {
  release: 2,
  publishedAt: '2026-11-30T06:00:00.000Z',
  preview: false,
  products,
};
const unpublished: PublicPlanCatalog = {
  release: null,
  publishedAt: null,
  preview: false,
  products: [],
};

// A draft: the release with Starter renamed and priced again, so a test can tell the two apart
function draftWith(starterName: string): PublicPlanCatalog {
  return {
    release: null,
    publishedAt: null,
    preview: true,
    products: products.map((product) =>
      product.code === 'starter'
        ? {
            ...product,
            name: en(starterName),
            prices: [price('month', '1800.00'), price('year', '18000.00')],
          }
        : product,
    ),
  };
}

// The names the tests look for
export const DRAFT_STARTER = 'Starter (draft)';
export const OTHER_STARTER = 'Starter (other draft)';
export const SLOW_STARTER = 'Starter (slow draft)';
// How long a "slow" preview waits: long enough for a test to open another link first, short of
// the preview reader's 5 seconds (src/server/preview-reader.ts), so it still answers
export const SLOW_MS = 2_000;

// The preview's answer is picked by the token's first word (helpers.ts, previewHash). A token is
// otherwise random, so tests never share one: the "flaky" word's memory is per token
export const PREVIEW_WORDS = ['draft', 'other', 'slow', 'empty', 'ended', 'down', 'flaky'] as const;
export type PreviewWord = (typeof PREVIEW_WORDS)[number];

const ENDED: ErrorCode = 'plan_preview_invalid';

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      text += chunk;
    });
    request.on('end', () => {
      resolve(text);
    });
    request.on('error', reject);
  });
}

function wordOf(body: string): string {
  const parsed: unknown = JSON.parse(body);
  if (typeof parsed !== 'object' || parsed === null || !('token' in parsed)) return '';
  return typeof parsed.token === 'string' ? (parsed.token.split('-')[0] ?? '') : '';
}

function isScenario(name: string): name is Scenario {
  return Object.hasOwn(SCENARIOS, name);
}

export function startFakeApi(port: number): Promise<Server> {
  // The "flaky" tokens already asked once: the first ask fails, every later one gets the draft
  const asked = new Set<string>();

  async function preview(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readBody(request);
    const word = wordOf(body);
    switch (word) {
      case 'draft':
        send(response, 200, draftWith(DRAFT_STARTER));
        return;
      case 'other':
        send(response, 200, draftWith(OTHER_STARTER));
        return;
      case 'slow':
        setTimeout(() => {
          send(response, 200, draftWith(SLOW_STARTER));
        }, SLOW_MS);
        return;
      case 'empty':
        send(response, 200, { ...draftWith(DRAFT_STARTER), products: [] });
        return;
      case 'ended':
        // The API's own answer for a wrong, ended or deleted link (a problem with this one code)
        send(response, 404, { title: 'Not Found', status: 404, detail: 'ended', code: ENDED });
        return;
      case 'flaky':
        if (!asked.has(body)) {
          asked.add(body);
          send(response, 503, {});
          return;
        }
        send(response, 200, draftWith(DRAFT_STARTER));
        return;
      default:
        send(response, 503, {});
    }
  }

  const server = createServer((request, response) => {
    // "/release/public/v1/plans": the first folder is the scenario, the rest the API's own route
    const [, scenario = '', ...rest] = (request.url ?? '').split('/');
    const path = `/${rest.join('/')}`;
    if (!isScenario(scenario)) {
      send(response, 404, {});
      return;
    }
    if (
      request.method === routes.publicPlans.preview.method &&
      path === routes.publicPlans.preview.path
    ) {
      preview(request, response).catch(() => {
        send(response, 400, {});
      });
      return;
    }
    if (request.method === 'GET' && path === routes.publicPlans.plans.path) {
      if (scenario === 'down') send(response, 503, {});
      else send(response, 200, scenario === 'release' ? release : unpublished);
      return;
    }
    send(response, 404, {});
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve(server);
    });
  });
}
