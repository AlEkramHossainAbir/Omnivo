import node from '@astrojs/node';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, envField } from 'astro/config';

// Step 26b: every page is made per request on a Node server. The real source (step 26's public
// API) answers for the shop the request's Host names, so a page built ahead of time would show one
// shop on every domain. The server also prices the cart (/api/cart/quote): the browser never works
// out money (system design §14.4).
export default defineConfig({
  output: 'server',
  adapter: node({
    // `node dist/server/entry.mjs` is the whole server, with no Express around it. It reads HOST
    // and PORT from the environment
    mode: 'standalone',
    // The shop takes small JSON bodies only (a cart of 50 lines is about 3 KB). The default is
    // 1 GB, which would let anyone make the server read a huge body into memory
    bodySizeLimit: 64 * 1024,
  }),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
  // The shop is one site per tenant on its own domain (shop.acme.com), always at the root
  trailingSlash: 'never',
  // Step 26e: the shop runs behind a proxy (Caddy on staging), which is the only thing that can
  // reach it. Without this, Astro trusts none of the proxy's headers, and two things go wrong:
  // - Astro.clientAddress is the proxy's address for every visitor, so the /track form's limit
  //   (server/track.ts) would stop everyone at once after one guesser's ten misses
  // - Astro.url is http://localhost:4321, so a browser that sends Origin but not Sec-Fetch-Site
  //   (Safari before 16.4, still on many older iPhones) gets 403 for every form it posts: Astro's
  //   origin check compares the two
  // `[{}]` trusts Host, X-Forwarded-Host, -Proto and -For from any request, because a tenant's shop
  // can be on any domain. That is safe only while nothing but the proxy can reach the server, and
  // the proxy writes X-Forwarded-For itself (infra/staging/Caddyfile → the shop), never passing on
  // one the visitor sent
  // Step 27d (decision 2): checkOrigin off, because SSLCommerz posts the shopper back from its own
  // site, and Astro's check would answer that post 403 with no way to leave one path out. The
  // middleware runs the same check itself, with only the gateway's two paths let through
  // (src/server/origin-check.ts). Never turn this off without that: every form here would take a
  // post from any site
  security: { allowedDomains: [{}], checkOrigin: false },
  build: { format: 'file' },
  // Step 29c: fast navigation, layer B (docs/step-29c-bento-pages.en.md § 1.5). Astro's prefetch
  // must be on for Bento's own script to call it (src/designs/bento/prefetch-intent.ts).
  // prefetchAll: false, said out loud: with ClientRouter on a page, Astro would otherwise fetch
  // every link the mouse crosses, and Bento's script decides when instead. A Classic page gets
  // Astro's small prefetch module with this, and it fetches nothing: no Classic link asks for it
  prefetch: { prefetchAll: false },
  // Step 26f.5: where the data comes from (src/data/config.ts). "secret" is Astro's word for "read
  // when the server runs, never written into the build": a public server value would be fixed when
  // the image is built, and staging could not switch the same image to the API. Neither is a
  // secret in the usual sense, and neither reaches a browser (context: 'server'). A wrong value
  // (SHOP_SOURCE=apii) fails the first request with Astro's message naming the variable: the
  // node server loads the middleware, which reads them, only when a request comes
  env: {
    schema: {
      SHOP_SOURCE: envField.enum({
        context: 'server',
        access: 'secret',
        values: ['mock', 'api'],
        default: 'mock',
      }),
      SHOP_API_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Step 27a: the key for the order routes (src/data/config.ts). This one is a secret in both
      // senses: anyone who has it can place orders and send SMS in any shop's name
      SHOP_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Step 29a: the mock shop's design ('classic' when not set), so the e2e tests can start one
      // server per design. Only the mock reads it: a real shop's design comes from the API
      SHOP_MOCK_DESIGN: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Step 33: 'picture' gives the mock's hero the full-picture layout, for its e2e tests. Only
      // the mock reads it
      SHOP_MOCK_HERO: envField.string({ context: 'server', access: 'secret', optional: true }),
      // Step 34a: how the mock shop checks a Cash on Delivery order (SHOP_COD_CHECKS), for its e2e
      // tests. Only the mock reads it: a real shop's choice is in its settings, in the API
      SHOP_MOCK_COD_CHECK: envField.enum({
        context: 'server',
        access: 'secret',
        values: ['sms_code', 'call', 'none'],
        default: 'sms_code',
      }),
      // Step 35a: 'on' gives the mock shop the shoppers' accounts, for e2e/accounts/. A real shop's
      // switch is in its settings
      SHOP_MOCK_ACCOUNTS: envField.enum({
        context: 'server',
        access: 'secret',
        values: ['on', 'off'],
        default: 'off',
      }),
      // Step 45: 'on' gives the mock shop a Telegram bot, for e2e/chat-button.e2e.ts
      SHOP_MOCK_CHATS: envField.enum({
        context: 'server',
        access: 'secret',
        values: ['on', 'off'],
        default: 'off',
      }),
      // Step 46: 'on' gives some of the mock's products a country, for e2e/origin-badge.e2e.ts
      SHOP_MOCK_COUNTRIES: envField.enum({
        context: 'server',
        access: 'secret',
        values: ['on', 'off'],
        default: 'off',
      }),
    },
  },
});
