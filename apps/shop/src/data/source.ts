import {
  SHOP_API_KEY,
  SHOP_API_URL,
  SHOP_MOCK_ACCOUNTS,
  SHOP_MOCK_CHATS,
  SHOP_MOCK_COD_CHECK,
  SHOP_MOCK_COUNTRIES,
  SHOP_MOCK_DESIGN,
  SHOP_MOCK_HERO,
  SHOP_SOURCE,
} from 'astro:env/server';

import { createAnswerCache } from './api/answer-cache';
import { createApiSource } from './api/api-source';
import { createShopApi } from './api/shop-api';
import { shopConfigOf } from './config';
import {
  designedMockSource,
  mockPreviewSource,
  withMockAccounts,
  withMockChats,
  withMockHero,
} from './mock/mock-source';
import type { ShopSource } from './types';

// Step 26a: the only door to the shop's data. No page or component imports the mock directly
// (src/boundaries.spec.ts), so swapping the source cannot leave one page on fake data.
// Step 26f.5: the door is per request. The real source answers for the shop the request's host
// names, so src/middleware.ts asks sourceFor() once per request and puts the answer in
// Astro.locals.source, which every page and route reads.

// Read once, when the server starts. astro:env reads them at run time ("secret" in
// astro.config.ts), so one built image serves the mock or the API by its environment
const config = shopConfigOf(SHOP_SOURCE, SHOP_API_URL, SHOP_API_KEY);

// One cache for the whole server, every shop's answers in it, keyed by host (decision 24):
// fresh for 30 seconds, then (step 29c.1) used while a new one is fetched for 30 more, so a price
// changed in the ERP shows within a minute, as the ERP's pages promise; at most 1,000 answers
const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 1_000 });

// Step 27a: no mock order books here any more (26f.5's decision b kept one per host). The API keeps
// every shop's orders in its own tables, numbered per shop

// Step 29a: the mock in the design the server was started with (SHOP_MOCK_DESIGN), made once.
// Step 29d.6: with that design's checkout too (mock-source.ts → designedMockSource)
// Step 33: with a full-picture hero when the server was started with SHOP_MOCK_HERO=picture
// Step 34a: and checking its Cash on Delivery orders as SHOP_MOCK_COD_CHECK says
// Step 35a: and with the shoppers' accounts on when it was started with SHOP_MOCK_ACCOUNTS=on
// Step 45: and with a Telegram bot when it was started with SHOP_MOCK_CHATS=on
// Step 46: and with countries on some products when it was started with SHOP_MOCK_COUNTRIES=on
const mockSource = withMockChats(
  withMockAccounts(
    withMockHero(
      designedMockSource(SHOP_MOCK_DESIGN, SHOP_MOCK_COD_CHECK, SHOP_MOCK_COUNTRIES === 'on'),
      SHOP_MOCK_HERO,
    ),
    SHOP_MOCK_ACCOUNTS === 'on',
  ),
  SHOP_MOCK_CHATS === 'on',
);

// Step 29e: `preview` is the design preview token from the browser's cookie (null: none), which
// the middleware reads. The real source sends it to the API with every read; the mock answers it
// from its fixed tokens (mock/design-preview.ts)
export function sourceFor(url: URL, preview: string | null): ShopSource {
  if (config.source === 'mock') {
    // Step 33: the preview's hero follows SHOP_MOCK_HERO too, so one server shows both designs' picture hero
    return preview === null ? mockSource : withMockHero(mockPreviewSource(preview), SHOP_MOCK_HERO);
  }
  // The host without its port: the API strips it too, and "acme.localhost:4331" and
  // "acme.localhost" are one shop. URL has made it lower case already. Behind the proxy this is the
  // shopper's host, not the proxy's (security.allowedDomains in astro.config.ts)
  const host = url.hostname;
  return createApiSource(
    createShopApi({
      apiUrl: config.apiUrl,
      key: config.apiKey,
      host,
      cache,
      preview: preview ?? undefined,
    }),
  );
}
