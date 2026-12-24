# Step 36: the shop in Google (robots.txt, sitemap, canonical, structured data)

Status: 36a built on 2026-12-17 (36a.1–36a.9, and the checks of 36a.10 on this machine; § 17 says which ran and
§ 18 what was built differently). Deployed to production with the merge into `main`; the § 13.3 checks passed on
2026-12-20 (172 products in the sitemap). Search Console (§ 13.4) is next. The decisions in § 1 were agreed on 2026-12-17 (O1–O8, all as
recommended). 36b (§ 15) is not built and needs its own discussion.

## 0. Why this step

A shop on its own domain (nirvorshop on `nirvorshopbd.com`) can now be listed by Google. Caddy does not add
`noindex` to it (step 29f, decision G7), and the subdomain sends every visit there with a 301. But a search for a
product of the shop does not find it. Google needs four things from a shop, and the shop gives none of them today:

| What Google looks for | What the shop gives today | What it means |
|---|---|---|
| `/robots.txt`: the rules for crawlers and the address of the sitemap | Nothing. `/robots.txt` is the shop's "page not found" | Google may crawl, but it has no sitemap address and wastes visits on the checkout, the search and `/c/…/more` partials |
| `/sitemap.xml`: a list of every page worth listing | Nothing | Google finds a product only by following links. Most products sit behind "Load More", so Google sees few of them |
| `<link rel="canonical">` on every page | Only on a product page of a design with size chips (Bento). Classic has none | `/c/all`, `/c/all?sort=price_asc`, `/c/all?cursor=…` and `/p/neem?add=1` look like different pages with the same content. Google splits the page's value between them |
| Structured data (JSON-LD) | None | Google can't show the price, "In stock" and the photo in its results. Google Merchant Center's free listings also read it |

Some smaller gaps:

- The home page has no `<meta name="description">`, so Google writes its own line from the page's text (often the
  header's words).
- `/search`, `/checkout`, `/checkout/verify`, `/checkout/paid`, `/order/<no>` and `/track` have no `noindex`.

What already works and must stay as it is:

- The pages are drawn on the server (Astro SSR). Google gets the whole HTML without running a script.
- Product pages have a title and a description from the listing's SEO fields (`seo.title`, `seo.description`, the
  API fills them in `public-storefront.service.ts`).
- `<html lang>` follows the shop's language.
- An unknown product or category answers 404, so Google drops an old address.
- Photos have alt text (required in the ERP).

Why we can't use Astro's own sitemap package (`@astrojs/sitemap`): it is made at build time from `site` in
`astro.config.ts`. Our shop server is one build for every tenant, and each tenant has its own host and its own
products. So the sitemap must be made per request, from the host and the API, like every other page.

## 1. Decisions to agree first

Agreed on 2026-12-17: every decision below as written ("R" for all).

| # | Decision | Agreed |
|---|---|---|
| O1 | Where search engines may list a shop | Only on its active own domain. A shop on `<name>.omnivosoft.com` stays `noindex` (Caddy's `common` block, decision G7), its `robots.txt` says `Disallow: /`, and it has no sitemap. Reason: a shop's address on our domain may change, and two hosts with one shop split its ranking |
| O2 | What the sitemap lists | The home page, `/c/all`, every category, every shown product (`/p/<slug>`) and the text pages the shop has written. Never the search, a filter, a sort, a cursor or an order page |
| O3 | Products with size chips (Bento) | One address per product, the one the size pages already point to as canonical (`options[0]`, the first variant). The other sizes stay reachable, but are not listed |
| O4 | Canonical | On every page, the page's own path with no query string, on `https`. The product page of a design with size chips keeps its own rule (decision 2 of step 29b.6) |
| O5 | Pages kept out of the index | `/search`, a category with a search (`/c/<slug>?q=…`), the checkout and its pages, `/order/<no>`, `/track`. They get the `X-Robots-Tag: noindex` header (as `/account` and `/saved` already do), and `robots.txt` disallows their crawl |
| O6 | Structured data | `Product` with one `Offer` on a product page, `BreadcrumbList` on product and category pages, `OnlineStore` and `WebSite` on the home page. No `brand` (we have no brand field), no reviews (we have none), no shipping or returns blocks yet (§ 9) |
| O7 | The home page's description | A sentence from the shop's words now (36a). A field the owner types ("Shop description for search engines") is sub-step 36b, later |
| O8 | Database | No migration in 36a. `storefront_listings.updated_at` is already readable by `omnivo_public` (migration `0064` grants `SELECT` on the whole table) |

## 2. Before you start (on the live servers, no code)

1. **Search Console** is done for `nirvorshopbd.com` (2026-12-17). Good. Use a **Domain property** (DNS check), not a
   URL-prefix one, so `www.` and the bare name are both covered.
2. **One host only.** Check which name the shop's "Your own domain" card holds (ERP → Shop settings). It is the
   `www.` name if the owner followed the hint (`www.nirvorshopbd.com`). Then the bare name `nirvorshopbd.com` must
   answer a **301** to `https://www.nirvorshopbd.com/…` with the same path. Check it:

   ```sh
   curl -sI https://nirvorshopbd.com/p/some-product | head -5
   # Expect: HTTP/2 301 and location: https://www.nirvorshopbd.com/p/some-product
   ```

   If the bare name shows the shop itself (200), or redirects every path to the home page, fix it in the owner's
   Cloudflare (a Redirect Rule, "Redirect from root to WWW", status 301, keep the query string). Two hosts with the
   same pages is the same problem as a missing canonical. This is DNS work for the owner, not our code.
3. **Googlebot is not blocked.** In Search Console, open "URL inspection", paste a product page address and press
   "Test live URL". It must say "URL is available to Google", with a screenshot of the real page. If it shows a
   Cloudflare challenge page, turn off "Bot Fight Mode" or the WAF rule in the zone that serves the domain (our zone,
   because Cloudflare for SaaS runs the custom hostname through it). Verified bots, like Googlebot, must pass.
4. **Write down the domain name.** The examples below use `www.nirvorshopbd.com`.

## 3. The sub-steps

| Sub-step | What | Where |
|---|---|---|
| 36a.1 | The sitemap's route in the contracts | `packages/contracts` |
| 36a.2 | The API's answer | `apps/api/src/storefront/` |
| 36a.3 | The API's tests | `apps/api/src/storefront/*.int.spec.ts` |
| 36a.4 | The shop's data source learns the route | `apps/shop/src/data/` |
| 36a.5 | `lib/seo.ts`, `/robots.txt` and `/sitemap.xml` | `apps/shop/src/lib/`, `apps/shop/src/pages/` |
| 36a.6 | Canonical on every page, `noindex` on private pages | the two layouts, six pages |
| 36a.7 | Structured data (JSON-LD) | `apps/shop/src/lib/structured-data.ts`, a component, three pages |
| 36a.8 | The home and category descriptions | the pages, `packages/i18n` shop words |
| 36a.9 | Tests in the shop | unit tests, one Playwright file |
| 36a.10 | Checks, deploy and Search Console | this machine, then the servers |
| 36b | (later) The owner's own shop description | migration, contracts, API, ERP, shop |

Each sub-step type-checks on its own, so you can stop after any of them.

---

## 4. Sub-step 36a.1: the contract

File: `packages/contracts/src/storefront.ts`.

Add the schema next to the other public answers (near `shopTextPageSchema`):

```ts
// Step 36 (decision O2): at most this many product addresses in one sitemap answer. Google takes
// 50,000 addresses in one file; a shop has a few hundred. The cap keeps one answer small, and the
// API cuts the list (newest change first) instead of failing when a shop grows past it
export const SHOP_SITEMAP_MAX = 5000;

// Step 36: the products for the shop's /sitemap.xml. Only the products: the shop makes the
// addresses of the home page, the categories and the text pages from answers it already has
export const shopSitemapSchema = z.object({
  listings: z
    .array(
      z.object({
        slug: z.string().min(1),
        // When the listing last changed, for <lastmod>
        updatedAt: z.iso.datetime({ offset: true }),
      }),
    )
    .max(SHOP_SITEMAP_MAX),
});
export type ShopSitemap = z.infer<typeof shopSitemapSchema>;
```

Why it is written this way:

- **Only the products.** The shop already asks `/public/v1/categories` (every page does) and `/public/v1/shop`
  (its `pages` field lists the text pages the shop has written). Asking the API for them again would duplicate code
  and give two answers that can disagree.
- **`updatedAt` on products only.** Google reads `<lastmod>` only when it is honest. A product row's `updated_at`
  changes when its name, price, photos or description change, which is exactly when Google should look again. A
  category page changes every time any product in it changes; a date for it would be a guess, so it gets none.
- **`.max(SHOP_SITEMAP_MAX)`.** The contract says the most the shop will ever receive. Without a cap, a tenant with a
  very large catalog would make one huge answer that the shop keeps in memory.

Add the route inside `publicStorefrontRoutes`, after `textPage`:

```ts
  // Step 36: the shop's /sitemap.xml. A GET with no input, so the shop's answer cache keeps it
  // 30 seconds per host, like the other reads
  sitemap: defineRoute({
    method: 'GET',
    path: '/public/v1/sitemap',
    summary: "The shown listings' addresses and when each changed, for the sitemap (no login)",
    auth: 'public',
    status: 200,
    response: shopSitemapSchema,
  }),
```

`publicStorefrontRoutes` is already registered in `packages/contracts/src/routes.ts`
(`publicStorefront: publicStorefrontRoutes`), so nothing else is needed for the route to exist. `auth: 'public'`
because the shop's other reads are public: a sitemap holds only what every visitor can already see.

Name the route in the guard test too: `packages/contracts/src/storefront.spec.ts`, the test "keeps every route that
writes or shows an order behind the shop server's key", lists every `public` and every `shop` route by name. Add
`'sitemap'` to its `public` list, with the comment "Step 36: the sitemap's products. Only what the category pages
already show anyone". The test is there so that nobody adds a public route without thinking about whether it should
need the shop's key; without the line it fails.

After this sub-step, run `pnpm gen:openapi` so `packages/contracts/openapi.json` has the new path. The OpenAPI check
(`pnpm test:openapi`) fails until you do.

## 5. Sub-step 36a.2: the API's answer

### 5.1 `listing-sql.ts`: the rows

File: `apps/api/src/storefront/listing-sql.ts`.

First, let the shown listings carry their `updated_at`. In `shownListings()`, add `l.updated_at` to the select list:

```sql
    SELECT l.id, l.slug, l.name, l.alt_name, l.pack_size, l.category_id, l.badges, l.images,
           l.published_at, l.updated_at,
           ...
```

Why here and not in a new query: `shownListings()` is the one place that decides "this listing is in the shop"
(published, product and variant not archived, has a price). The sitemap must list exactly what the shop shows, so it
must start from the same subquery. Adding a column does not change any other read: `LISTING_COLUMNS` picks its
columns by name, and `facesOf()` uses `shown.*` only to rank rows.

Then add the sitemap's own read at the end of the file:

```ts
// ---------------------------------------------------------------------------------------------
// Step 36: the sitemap

const sitemapRowSchema = z.object({ slug: z.string(), updated_at: isoSchema });

// Every shown listing's slug and its last change, newest change first. `grouped` (a design with
// variant_chips, decision O3): one row per product, the first variant's, because every size's page
// names that one as its canonical (optionsFor keeps the variants' order). A sitemap that listed the
// other sizes would list pages that say "the real page is another one"
export async function sitemapListings(
  tx: Transaction,
  shop: ShopScope,
  grouped: boolean,
  max: number,
): Promise<{ slug: string; updatedAt: string }[]> {
  const shown = shownListings(shop);
  const from = grouped
    ? sql`(SELECT DISTINCT ON (s.product_id) s.*
             FROM (${shown}) s
            ORDER BY s.product_id, s.variant_position, s.id) shown`
    : sql`(${shown}) shown`;
  const rows = z.array(sitemapRowSchema).parse(
    await tx.execute(sql`
      SELECT shown.slug, ${isoText(sql`shown.updated_at`)} AS updated_at
        FROM ${from}
       ORDER BY shown.updated_at DESC, shown.id
       LIMIT ${max}`),
  );
  return rows.map((row) => ({ slug: row.slug, updatedAt: row.updated_at }));
}
```

Notes on the lines:

- **`DISTINCT ON (s.product_id) … ORDER BY s.product_id, s.variant_position, s.id`** picks the same listing that
  `siblingsOf()` puts first (`ORDER BY shown.product_id, shown.variant_position, shown.id`). If the two orders ever
  differ, the sitemap would list a size page whose canonical points elsewhere. Keep them the same, and the test in
  § 6 checks it.
- **Not `facesOf()`.** That picks the card's "face" (in stock first, on sale first), which changes during the day.
  The canonical never changes with stock, so the sitemap must not either.
- **`isoText()`**, the file's own helper, turns the timestamp into ISO text. A raw query would give Postgres's own
  text, which the zod check (`z.iso.datetime`) refuses.
- **`ORDER BY shown.updated_at DESC, shown.id` and `LIMIT`.** If a shop ever has more than the cap, the newest
  changes stay in the list, and the order is total (the id breaks ties), so two calls give the same answer.
- `max` comes in as an argument (the service passes `SHOP_SITEMAP_MAX`), so the SQL file does not import the
  contract's constant twice and a test can pass a small number.

### 5.2 The service

File: `apps/api/src/storefront/public-storefront.service.ts`. Import `SHOP_SITEMAP_MAX` and `type ShopSitemap` from
`@omnivo/contracts` and `sitemapListings` from `./listing-sql.js`, then add after `textPage()`:

```ts
  // Step 36: the shop's /sitemap.xml. Through ShopDb.read like every public read, so it runs as
  // omnivo_public inside this shop's workspace and a host can never list another shop's products
  sitemap(visit: ShopVisit): Promise<ShopSitemap> {
    return this.shopDb.read(visit, async (tx, shop) => ({
      listings: await sitemapListings(
        tx,
        shop,
        designHas(shop.design, 'variant_chips'),
        SHOP_SITEMAP_MAX,
      ),
    }));
  }
```

`shop.design` is the design of this answer (the saved one, or the previewed one). The rule asks the feature, never
`shop.design === 'bento'` ("Features, not ids" in CLAUDE.md), so a future design with size chips gets the same
sitemap without a change here.

### 5.3 The controller

File: `apps/api/src/storefront/public-storefront.controller.ts`, after `textPage`:

```ts
  @Endpoint(routes.publicStorefront.sitemap)
  @Header('Cache-Control', 'no-store')
  sitemap(@ShopVisit() visit: ShopVisit): Promise<RouteResponse<Routes['sitemap']>> {
    return this.storefront.sitemap(visit);
  }
```

`no-store` like every other answer of this controller: a cache in front of the API keys an answer by its address,
not by the `X-Shop-Host` header, so it could give one shop's sitemap to another (decision of step 26f.3). The shop
server keeps its own short cache per host.

## 6. Sub-step 36a.3: the API's tests

File: `apps/api/src/storefront/public-storefront.int.spec.ts`. Add a `describe('GET /public/v1/sitemap')` that uses
the file's existing workspace setup and `get()` helper:

1. **Lists only shown listings.** Make one published listing, one draft, one whose product is archived and one with
   no price. The answer has the first one's slug only. This proves the sitemap uses `shownListings()`.
2. **`updatedAt` moves.** Update the published listing's name through the admin service (or SQL in the test), ask
   again: its `updatedAt` is later than before, and it is first in the list.
3. **One per product with size chips.** Put the shop on Bento (`storefront_settings.design = 'bento'`) with a
   product of two published variants. The answer has one row, the slug of the variant with the lower `position`.
   Then ask `/public/v1/products/<the other slug>` and check that its `options[0].slug` is the same slug. This
   ties the sitemap to the canonical rule, so a later change to one of them fails here.
4. **Classic lists every size.** The same data on Classic gives both slugs (Classic has no size chips, and each
   size page is its own canonical).
5. **The parse.** Every answer goes through `shopSitemapSchema.parse()`, like the file's other tests.

File: `apps/api/src/storefront/storefront.tenant-leak.int.spec.ts`. Add one case: workspace A's host never sees a
slug of workspace B in its sitemap. This is the guard that matters most: a sitemap is a list of all products, so a
leak there would show a whole catalog.

Run them by name (rule 8), with vitest itself, in `apps/api`:

```sh
pnpm exec vitest run src/storefront/public-storefront.int.spec.ts src/storefront/storefront.tenant-leak.int.spec.ts
```

Not `pnpm test:integration public-storefront`: that script already passes the filter `.int.spec`, and vitest runs a
file that matches **any** of its filters, so the extra word changes nothing and every integration file runs (each with
its own containers).

## 7. Sub-step 36a.4: the shop's data source

### 7.1 The interface

File: `apps/shop/src/data/types.ts`. Import `ShopSitemap` and add to `ShopSource`, after `textPage`:

```ts
  // Step 36: the products of /sitemap.xml (the API's shown listings, one per product for a design
  // with size chips). Only asked on the shop's own domain (lib/seo.ts → isListedHost)
  sitemap(): Promise<ShopSitemap>;
```

Every source must now implement it, so the type check lists the places to change (the two below and the mock).

### 7.2 The API source

File: `apps/shop/src/data/api/api-source.ts`, next to `textPage`:

```ts
    // Step 36: a GET, so the answer cache keeps it 30 seconds per host. Google asks for the sitemap
    // a few times a day; the cache only matters when several crawlers come at once
    sitemap: async () => must(await api.get(routes.sitemap), 'sitemap'),
```

`must()` turns a refusal into an exception, which the page turns into a 500. That is right here: the sitemap has no
"normal" refusal (no 404 like an unknown product).

### 7.3 The mock

File: `apps/shop/src/data/mock/mock-source.ts`, inside `createMockSource()`'s returned object:

```ts
    // Step 36: every listing of the catalog, with one fixed date, so the tests can expect it
    sitemap: () =>
      Promise.resolve({
        listings: mockCatalog.map((listing) => ({
          slug: listing.slug,
          updatedAt: MOCK_SITEMAP_UPDATED_AT,
        })),
      }),
```

with `const MOCK_SITEMAP_UPDATED_AT = '2026-11-01T00:00:00.000Z';` at the top of the file. A fixed date, not
`now()`: a test can check the exact `<lastmod>`.

For the Bento mock (`designedMockSource()`, the `id === 'bento'` branch), override `sitemap` so it keeps only the
first listing of each product group, like the API does. Use the same grouping the Bento mock already uses for its
cards (`mockGrouping` from `mock/products.ts`). If that is more work than it is worth, leave a comment that the Bento
mock lists every size, because no e2e test of Bento reads the sitemap. The API's test (§ 6, case 3) is the real guard.

Also add the route to two test files:

- `apps/shop/src/data/mock/mock.spec.ts`: parse the mock's `sitemap()` with `shopSitemapSchema`, like its other
  answers. It keeps the mock true to the contract.
- `apps/shop/src/data/api/api-source.spec.ts`: the fake API must answer `/public/v1/sitemap` from the mock (look at
  how `/public/v1/pages/` is answered, around line 135), and one test checks that `source.sitemap()` returns the
  mock's slugs.

## 8. Sub-step 36a.5: `lib/seo.ts`, `/robots.txt` and `/sitemap.xml`

### 8.1 `lib/seo.ts`: the rules, as plain functions

New file: `apps/shop/src/lib/seo.ts`. Plain functions, so the unit tests check the rules without Astro (like
`lib/product-share.ts` and `server/own-domain.ts`).

```ts
import type { PublicShop } from '@omnivo/contracts';

// Step 36: what the shop tells search engines (docs/step-36-shop-seo.en.md).

const LOCAL_HOST = /^(localhost|.+\.localhost|127\.0\.0\.1)$/;

// The address of this request's own host, always https outside this machine. Moved here from
// lib/product-share.ts, which now imports it: the canonical, the sitemap and the share tags must
// agree on the scheme, or Google sees http and https as two pages
export function siteAddress(pageUrl: URL): URL {
  const site = new URL('/', pageUrl);
  if (!LOCAL_HOST.test(site.hostname)) site.protocol = 'https:';
  return site;
}

// Decision O1: a search engine may list this host only when it is the shop's active own domain.
// The subdomain answers 301 to the domain anyway (server/own-domain.ts), and a shop with no
// domain stays unlisted (Caddy's noindex on *.omnivosoft.com). A preview is never listed
export function isListedHost(shop: Pick<PublicShop, 'ownDomain' | 'preview'>, url: URL): boolean {
  return !shop.preview && shop.ownDomain !== null && url.hostname === shop.ownDomain;
}

// Decision O4: the page's own path on this host, with no query string. `path` is for a page whose
// canonical is another page (a size page of a design with size chips)
export function canonicalAddress(pageUrl: URL, path: string = pageUrl.pathname): string {
  return new URL(path, siteAddress(pageUrl)).href;
}

// Decision O5: the paths a crawler has no reason to visit. Each one is also `noindex` on the page
// itself (or is not a page), so a crawler that ignores robots.txt still lists none of them
const DISALLOWED = [
  '/api/',
  '/checkout',
  '/order/',
  '/account',
  '/saved',
  '/track',
  '/t/',
  '/search',
  '/c/*/more',
] as const;

// The whole robots.txt. `sitemap` is the sitemap's whole address on a listed host, else null:
// an unlisted host asks crawlers to stay away completely
export function robotsText(sitemap: string | null): string {
  if (sitemap === null) return 'User-agent: *\nDisallow: /\n';
  const lines = ['User-agent: *', ...DISALLOWED.map((path) => `Disallow: ${path}`), '', `Sitemap: ${sitemap}`];
  return `${lines.join('\n')}\n`;
}

export interface SitemapEntry {
  // A whole address
  loc: string;
  // ISO date and time, or null when we can't say honestly (a category page)
  lastmod: string | null;
}

// XML's five special characters. A slug is only letters, digits and hyphens today, but the
// address is still escaped: a sitemap that does not parse is ignored as a whole
function xmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function sitemapXml(entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const lastmod = entry.lastmod === null ? '' : `<lastmod>${xmlText(entry.lastmod)}</lastmod>`;
    return `<url><loc>${xmlText(entry.loc)}</loc>${lastmod}</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}
```

Why each part is written this way:

- **`siteAddress()` moves here.** Today it is a private function in `lib/product-share.ts`. Three things now need
  the same answer (the share tags, the canonical and the sitemap), so it moves to `lib/seo.ts` and
  `product-share.ts` imports it. **Remove** the copy (and its `LOCAL_HOST`) from `product-share.ts`; keep its
  comment about why https is forced (Facebook keeps previews for weeks), it applies to Google too.
- **`isListedHost()` checks the request's host against `ownDomain`.** It does not ask "has the shop an own domain"
  alone: the subdomain of such a shop must not offer a sitemap of addresses on the subdomain. In practice the
  middleware's 301 sends `/robots.txt` and `/sitemap.xml` on to the domain first (they are not in `STAYS`), and
  Google follows that 301 for `robots.txt`. The check is the second guard.
- **`url.hostname === shop.ownDomain`.** Both are lower case (URL lowers the host; the API keeps the domain lower
  case, see `own-domain.ts`).
- **No `changefreq` and no `priority`.** Google ignores both. Writing them only makes the file bigger.
- **`Disallow: /c/*/more`.** Google understands `*` in robots.txt. These partials are HTML pieces for "Load More".
  They already say `noindex`, but every crawl of one is a request to our server and the API for nothing.
- **`/_astro/` is not disallowed, on purpose.** Google draws the page with its CSS and scripts to check it works on
  a phone. Blocking them makes Google think the page is broken.
- **The trade-off of disallow plus noindex.** A page that is disallowed is never fetched, so Google never sees its
  `noindex`. If someone links to `/search?q=x` from another site, Google may list the bare address with no text. That
  is rare for these pages, and it costs nothing; the crawl saved is worth more. A listed page that must vanish from
  Google must **not** be disallowed, or Google never learns that it is `noindex`. None of the pages above was ever
  listed (the shop had no sitemap and they have no inbound links), so this is safe now.

### 8.2 `/robots.txt`

New file: `apps/shop/src/pages/robots.txt.ts`. Astro serves a file named `robots.txt.ts` at `/robots.txt`.

```ts
import type { APIRoute } from 'astro';

import { isListedHost, robotsText, siteAddress } from '../lib/seo';

// Step 36: the rules for crawlers, per host (decision O1). Made on each request, not a file in
// public/, because one shop server answers for every tenant's host
export const GET: APIRoute = async ({ locals, url }) => {
  const shop = await locals.source.shop();
  const sitemap = isListedHost(shop, url) ? new URL('/sitemap.xml', siteAddress(url)).href : null;
  return new Response(robotsText(sitemap), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      // An hour: Google reads robots.txt about once a day, and a domain that stops working must
      // not keep its "come in" for long
      'cache-control': 'public, max-age=3600',
    },
  });
};
```

What happens on each kind of host, with no extra code:

| Host | What answers |
|---|---|
| `www.nirvorshopbd.com` (active own domain) | The rules above plus `Sitemap: https://www.nirvorshopbd.com/sitemap.xml` |
| `nirvorshop.omnivosoft.com` (has an own domain) | The middleware's 301 to the own domain's `/robots.txt` |
| `<shop>.omnivosoft.com` (no own domain) | `Disallow: /` (and Caddy's `noindex` header) |
| A host with no shop | The middleware's "No shop" 404, before this file runs |
| A design preview | `Disallow: /`: `shop.preview` is true, and the middleware's `previewAnswer()` adds `no-store` |

`locals.source.shop()` costs nothing extra: the middleware asked for it already, and the answer cache answers the
second call.

### 8.3 `/sitemap.xml`

New file: `apps/shop/src/pages/sitemap.xml.ts`.

```ts
import type { APIRoute } from 'astro';

import { ALL_SLUG } from '../lib/listing-query';
import { canonicalAddress, isListedHost, sitemapXml, type SitemapEntry } from '../lib/seo';

// Step 36: the pages search engines may list (decision O2), only on the shop's own domain
export const GET: APIRoute = async ({ locals, url }) => {
  const { source } = locals;
  const shop = await source.shop();
  // Not a listed host: no sitemap at all. A plain 404, not the shop's 404 page: a crawler reads
  // only the status
  if (!isListedHost(shop, url)) return new Response(null, { status: 404 });

  const [categories, sitemap] = await Promise.all([source.categories(), source.sitemap()]);
  const at = (path: string): string => canonicalAddress(url, path);

  const entries: SitemapEntry[] = [
    { loc: at('/'), lastmod: null },
    { loc: at(`/c/${ALL_SLUG}`), lastmod: null },
    ...categories.map((category) => ({ loc: at(`/c/${category.slug}`), lastmod: null })),
    ...sitemap.listings.map((listing) => ({ loc: at(`/p/${listing.slug}`), lastmod: listing.updatedAt })),
    ...shop.pages.map((slug) => ({ loc: at(`/pages/${slug}`), lastmod: null })),
  ];

  return new Response(sitemapXml(entries), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      // An hour, like robots.txt. A new product reaches Google through the sitemap within the
      // hour plus Google's own visit, which is fast enough for a shop
      'cache-control': 'public, max-age=3600',
    },
  });
};
```

Notes:

- **`canonicalAddress(url, path)`** builds every `<loc>`. So the sitemap and each page's canonical (§ 9) come from
  one function and can never disagree on the scheme or the host. Google treats a sitemap address that differs from
  the page's canonical as a weak signal and may skip it.
- **`ALL_SLUG`** comes from `lib/listing-query.ts`, the same constant the category drawer uses for "All Products".
  Do not write `'all'` by hand.
- **`shop.pages`** lists only the text pages the owner has written, so the sitemap never lists a "page not found".
- **An empty category is still listed.** Its page exists and says "nothing yet". If that becomes a problem (Google
  may call such pages "soft 404"), leave out categories with no shown listing later; it needs a count from the API.
- The middleware's browser cache (`server/browser-cache.ts`) does not touch these two paths: it adds its header only
  on the browsing pages it lists.

## 9. Sub-step 36a.6: canonical on every page, `noindex` on private pages

### 9.1 The layouts make the canonical by default

Files: `apps/shop/src/components/layout/ClassicLayout.astro` and `apps/shop/src/designs/bento/Layout.astro`.

In both, import `canonicalAddress` from `lib/seo` and change the canonical line:

```astro
---
// Step 36 (decision O4): every page has a canonical, its own path without the query string, unless
// the page names another one (a size page of a design with size chips)
const canonicalHref = canonical ?? canonicalAddress(Astro.url);
---
<link rel="canonical" href={canonicalHref} />
```

Then remove the old conditional line (`{canonical !== undefined && <link rel="canonical" … />}`) and its comment
"only when the page sends one, so a Classic page's `<head>` is unchanged": the point of this step is to change it.

Update the comment of `canonical` in `apps/shop/src/designs/types.ts` (`LayoutProps`) to say: "Left out, the layout
uses the page's own path without its query string (step 36)."

Why in the layout and not in each page:

- Every page draws through `ShopLayout`, so one line covers the home page, the categories, `/c/all`, the text pages
  and any page added later. A page can't forget it.
- **Without the query string** joins `/c/all?sort=price_asc`, `/c/all?cursor=…`, `/c/all?offer=1` and
  `/p/neem?add=1` (the share link) into one page each. Their content is the same list or the same product, so Google
  should count them as one.
- `/c/skin-care?cursor=…` (page 2 without a script) points to page 1. Google's advice for pagination is a canonical to
  itself, so page 2's products are found. Here the sitemap lists every product directly, so page 2 has nothing Google
  needs, and joining is simpler.
- A page that answers 404 (an unknown product) also gets a canonical. Google ignores the canonical of a 404, so it
  does no harm.
- The Classic guard compares pictures; a `<link>` in the `<head>` draws nothing, so the guard must stay green.

The product page (`apps/shop/src/pages/p/[slug].astro`) keeps its own rule and passes `undefined` for Classic. Change
its ``new URL(`/p/${first.slug}`, Astro.url).href`` to ``canonicalAddress(Astro.url, `/p/${first.slug}`)``, so it
also forces https like the rest. Today it uses the request's own scheme, which is https behind the proxy, so nothing
changes for a shopper; the change makes the two rules one.

One existing test says the old rule and must change with it: `apps/shop/e2e/bento/shared-data.e2e.ts`, the test "a
product with sizes names its first size as the page to keep". Its last two checks expected no canonical (on a product
with one size, and on Classic). Now a one-size product (`/p/davidoff-espresso-coffee`) names its own address, and
Classic's `/p/sprite-cold-drink-1-25ltr` names itself (Classic has no size chips). The first check, a size page that
points to the first size, stays as it is.

### 9.2 `noindex` on private pages

Add this line to the frontmatter of each page below, the same line `account/index.astro` and `saved.astro` already
use:

```ts
// Step 36 (decision O5): not a page for a search engine
Astro.response.headers.set('X-Robots-Tag', 'noindex');
```

| File | Why it must not be listed |
|---|---|
| `apps/shop/src/pages/search.astro` | Search results are thin, endless pages (one per word typed). Google asks shops to keep them out |
| `apps/shop/src/pages/checkout.astro` | A form, the same for every shopper |
| `apps/shop/src/pages/checkout/verify.astro` | Bound to one browser's order cookie |
| `apps/shop/src/pages/checkout/paid.astro` | The same |
| `apps/shop/src/pages/order/[no].astro` | One shopper's order |
| `apps/shop/src/pages/track.astro` | A form; its answer is one shopper's order |

And in `apps/shop/src/pages/c/[slug].astro`, only for a search inside a category:

```ts
// Step 36: /c/skin-care?q=neem is a search, not the category page
if (query.q !== null) Astro.response.headers.set('X-Robots-Tag', 'noindex');
```

Put it after `const { shop, query, … } = load;`, where `query` exists. A plain category page (no `q`) stays listable.

Why the header and not a `<meta name="robots">` tag: it is what the shop already does on its other private pages, it
works for answers that are not HTML too, and it needs no new prop on the layouts. `checkout/pay/return.ts` needs
nothing: it only answers 303.

## 10. Sub-step 36a.7: structured data (JSON-LD)

JSON-LD is a block of JSON in the page's `<head>` that tells Google what the page is in a fixed vocabulary
(schema.org). Google uses it for the price, stock and photo in its results, and for the "Home › Skin care" trail
under the title.

### 10.1 `lib/structured-data.ts`: building the data

New file: `apps/shop/src/lib/structured-data.ts`.

```ts
import type { PublicShop, ShopCategory, ShopProduct } from '@omnivo/contracts';

import { categoryPath } from './category-tree';
import { canonicalAddress, siteAddress } from './seo';

// Step 36 (decision O6): the schema.org data of a page, as plain objects. Plain functions, so the
// tests check them without Astro. components/JsonLd.astro writes them into the page

// One JSON-LD object. Its values are strings, numbers, other objects or lists of them; unknown
// is the honest type for "any JSON value" here, and JSON.stringify takes it as it is
export type JsonLd = Record<string, unknown>;

const SCHEMA = 'https://schema.org';

function absolute(pathOrUrl: string, pageUrl: URL): string {
  // The API sends whole photo addresses; the mock sends paths on the shop
  return new URL(pathOrUrl, siteAddress(pageUrl)).href;
}

export function productJsonLd(product: ShopProduct, shop: PublicShop, pageUrl: URL): JsonLd {
  // The page's own address: with size chips each size has its own price, so the offer belongs to
  // this page, not to the canonical one
  const url = canonicalAddress(pageUrl);
  const offer: JsonLd = {
    '@type': 'Offer',
    url,
    priceCurrency: 'BDT',
    // A decimal string ("229", "247.50"), never a number (CLAUDE.md: money is a string end to end)
    price: product.price,
    availability: `${SCHEMA}/${product.inStock ? 'InStock' : 'OutOfStock'}`,
    itemCondition: `${SCHEMA}/NewCondition`,
    seller: { '@type': 'Organization', name: shop.name },
  };
  // Only while a sale runs: the sale price is valid until its end. A plain price has no end date,
  // and a made-up one would be a lie Google can check
  if (product.compareAtPrice !== null && product.saleUntil !== null) {
    offer.priceValidUntil = product.saleUntil.slice(0, 10);
  }
  const data: JsonLd = {
    '@context': SCHEMA,
    '@type': 'Product',
    name: product.name,
    image: product.images.map((image) => absolute(image.url, pageUrl)),
    offers: offer,
  };
  if (product.seo.description !== '') data.description = product.seo.description;
  if (product.sku !== null) data.sku = product.sku;
  return data;
}

// "Home › Skin care › Face care", then the product when there is one. `category` null: /c/all
export function breadcrumbJsonLd(
  categories: ShopCategory[],
  category: ShopCategory | null,
  last: { name: string; path: string } | null,
  homeName: string,
  pageUrl: URL,
): JsonLd {
  const byId = new Map(categories.map((entry) => [entry.id, entry]));
  const trail = categoryPath(categories, category?.slug ?? null).flatMap((id) => {
    const entry = byId.get(id);
    return entry === undefined ? [] : [{ name: entry.name, path: `/c/${entry.slug}` }];
  });
  const items = [{ name: homeName, path: '/' }, ...trail, ...(last === null ? [] : [last])];
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: canonicalAddress(pageUrl, item.path),
    })),
  };
}

// The home page: who runs the shop, and the site itself
export function storeJsonLd(shop: PublicShop, pageUrl: URL): JsonLd[] {
  const home = canonicalAddress(pageUrl, '/');
  const sameAs = Object.values(shop.social).filter((link): link is string => link !== null);
  const store: JsonLd = {
    '@context': SCHEMA,
    '@type': 'OnlineStore',
    name: shop.name,
    url: home,
    telephone: shop.hotline,
    address: { '@type': 'PostalAddress', streetAddress: shop.address, addressCountry: 'BD' },
  };
  if (shop.logo !== null) store.logo = absolute(shop.logo.url, pageUrl);
  if (sameAs.length > 0) store.sameAs = sameAs;
  return [store, { '@context': SCHEMA, '@type': 'WebSite', name: shop.name, url: home }];
}

// The text for <script type="application/ld+json">. JSON.stringify does not escape "<", so a
// product named "</script><script>…" would end the block and run as a script. < is the same
// character to a JSON reader and never closes a tag
export function jsonLdText(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
```

Why each part is written this way:

- **`Record<string, unknown>` and not a schema.org type package.** We need about fifteen fields. A package such as
  `schema-dts` adds a dependency for types only, and `unknown` (not `any`, rule 3) is honest for "a JSON value".
- **`price` is the string from the API.** schema.org takes the price as text, and turning it into a `number` would
  break the rule that money is never a JavaScript number.
- **`availability` comes from `inStock`**, the same field the page uses for its "Out of stock" button, so the data
  and the page never disagree. Google punishes structured data that does not match the visible page: it can take
  away the rich results of the whole site.
- **`priceValidUntil` only during a sale.** `compareAtPrice !== null` means a sale runs now (the API decides it with
  the same clock as the price), and `saleUntil` is its end.
- **No `brand`.** We have no brand field. The Rich Results Test will warn "missing field brand"; it is a warning,
  not an error, and the product still gets rich results. Putting the shop's name as the brand would be wrong (the
  shop sells Himalaya, it is not Himalaya).
- **No `aggregateRating` or `review`.** We have no reviews. Made-up ratings break Google's rules.
- **The offer's `url` is the page itself**, while the page's canonical may be the first size. Every size page tells
  the truth about its own price. Google's richer form for sizes (`ProductGroup` with `hasVariant`) is in § 13.
- **`OnlineStore`** is the schema.org type Google lists for an online-only shop's organization data. `addressCountry:
  'BD'` because every Omnivo shop is in Bangladesh; if that ever changes, it becomes a shop setting.
- **`jsonLdText()` escapes `<`.** The product name, the description and the shop's address are typed by people.
  Astro's `set:html` writes the text as it is, so without the escape a name with `</script>` would be a script
  injection on the shop. The test in § 12 checks exactly this.
- **`categoryPath()`** is the existing helper the category drawer uses (`lib/category-tree.ts`). It already stops
  on a loop in the data, so a broken parent link can't hang the page.

### 10.2 The component and the layouts

New file: `apps/shop/src/components/JsonLd.astro`, shared by every design like `ShareTags.astro`:

```astro
---
import { type JsonLd, jsonLdText } from '../lib/structured-data';

// Step 36: a page's schema.org data. One file for every design: a design's layout only puts it in
// its <head>. Crawlers run no script, so it must be in the server's HTML
interface Props {
  data: JsonLd[];
}

const { data } = Astro.props;
---

{data.length > 0 && <script type="application/ld+json" is:inline set:html={jsonLdText(data)} />}
```

- **`is:inline`** tells Astro to write the tag as it is. Without it Astro may treat the tag as a script to bundle.
  Bento's rule "no `is:inline` page logic" (CLAUDE.md, fast navigation) is about code that runs; this is data that
  no browser runs.
- One `<script>` with a list (`[…]`) is valid JSON-LD and keeps the head short.

In `apps/shop/src/designs/types.ts`, add to `LayoutProps`:

```ts
  // Step 36: the page's schema.org data (lib/structured-data.ts). Left out: none
  jsonLd?: JsonLd[] | undefined;
```

`| undefined` because `exactOptionalPropertyTypes` is on, like `canonical` and `share`.

In both layouts, take `jsonLd` from `Astro.props` and add after the share tags:

```astro
{jsonLd !== undefined && <JsonLd data={jsonLd} />}
```

A new design's layout must draw it too. Add that sentence to the "Sharing a product" paragraph's neighbour in
CLAUDE.md when you write the docs (§ 14).

### 10.3 The pages

**Product page** (`apps/shop/src/pages/p/[slug].astro`): after `const category = …`, build the data and pass it:

```ts
// Step 36: the product and its trail for Google
const jsonLd = [
  productJsonLd(product, shop, Astro.url),
  breadcrumbJsonLd(
    categories,
    category ?? null,
    { name: product.name, path: `/p/${product.slug}` },
    t('shop.home.breadcrumb'),
    Astro.url,
  ),
];
```

and `jsonLd={jsonLd}` on `<ShopLayout>`.

**Category page** (`apps/shop/src/pages/c/[slug].astro`): only when it is not a search, so a `noindex` page carries
no data:

```ts
const jsonLd =
  query.q === null
    ? [breadcrumbJsonLd(categories, category ?? null, null, t('shop.home.breadcrumb'), Astro.url)]
    : undefined;
```

On `/c/all` the category is null, so the trail is "Home" alone. That is still valid. If you want "Home › All
Products", pass `{ name: t('shop.listing.all'), path: '/c/all' }` as `last` when `category` is null.

**Home page** (`apps/shop/src/pages/index.astro`): `jsonLd={storeJsonLd(shop, Astro.url)}`.

The word "Home" in the trail is a new shop word: add `breadcrumb: 'Home'` under `home` in
`packages/i18n/src/locales/shop/en.ts`, and `breadcrumb: 'হোম'` in `bn.ts` (the type check fails if `bn.ts` lacks
it). It is a word Google shows to the searcher, so it follows the shop's language like the page.

## 11. Sub-step 36a.8: the home and category descriptions

### 11.1 The home page

Today `index.astro` passes no `description`. Add one from the shop's words:

`packages/i18n/src/locales/shop/en.ts`, under `home`:

```ts
    // Step 36: the home page's line in search results (meta description). The shop's facts only:
    // nothing here may promise what a shop does not offer
    description: 'Shop {{shop}} online and get your order at your door. Call {{hotline}} for help.',
```

`bn.ts`:

```ts
    description: '{{shop}} থেকে অনলাইনে কিনুন, অর্ডার পৌঁছে যাবে আপনার দরজায়। দরকারে কল করুন {{hotline}}।',
```

and in `index.astro`:

```astro
description={t('shop.home.description', { shop: shop.name, hotline: shop.hotline })}
```

Why so plain: the sentence must be true for every shop. "Cash on Delivery" is not true for a shop that takes only
online payment; "free delivery" is not true for most. 36b lets the owner write their own.

### 11.2 The category pages

Same idea, under `listing` in both files:

```ts
    description: 'Buy {{title}} online from {{shop}}. See prices and order for home delivery.',
```

```ts
    description: '{{shop}} থেকে অনলাইনে {{title}} কিনুন। দাম দেখুন, ঘরে বসে অর্ডার করুন।',
```

In `c/[slug].astro`, pass `description={t('shop.listing.description', { title, shop: shop.name })}` only when
`query.q === null` (a search page is `noindex`; its description does not matter).

Both keys go into `en.ts` first, then `bn.ts` (CLAUDE.md, Language).

## 12. Sub-step 36a.9: tests in the shop

### 12.1 Unit tests (Vitest, next to the code)

`apps/shop/src/lib/seo.spec.ts`:

- `isListedHost`: true for the own domain; false for the subdomain of a shop with a domain; false with
  `ownDomain: null`; false in a preview even on the own domain.
- `canonicalAddress`: drops `?sort=…&cursor=…`; forces https on `www.example.com`; keeps `http` and the port on
  `localhost:4331`; with a `path`, uses the path.
- `robotsText(null)` is exactly `User-agent: *\nDisallow: /\n`; `robotsText('https://…/sitemap.xml')` ends with the
  `Sitemap:` line and has no `Disallow: /` line alone (that would block the whole site: the worst bug this step can
  have, so test it directly).
- `sitemapXml`: escapes `&` in an address; leaves out `<lastmod>` when null; the result parses as XML (Node has no
  XML parser built in; checking that it starts with the XML declaration and has as many `<url>` as entries is
  enough).

`apps/shop/src/lib/structured-data.spec.ts`:

- A product named `Neem </script><script>alert(1)</script>` gives text with no `</script>` in it, and
  `JSON.parse(text)` gives back the same name. This is the security test.
- `availability` is `OutOfStock` when `inStock` is false.
- `priceValidUntil` is there only with a running sale.
- Image addresses are whole (`https://…`), also from the mock's paths.
- The breadcrumb's positions are 1, 2, 3 and its last item is the product.

Update `apps/shop/src/lib/product-share.spec.ts` only if it imported `siteAddress` from `product-share.ts`; its
behaviour must not change.

### 12.2 One Playwright file

`apps/shop/e2e/seo.e2e.ts`, on the mock (the default project, Classic at 1440px; the 390px project runs it too, which
is fine). The mock shop has `ownDomain: null`, so it is an unlisted host, and the test checks that side:

- `GET /robots.txt` is 200, `text/plain`, and is `Disallow: /`.
- `GET /sitemap.xml` is 404.
- `/c/all?sort=price_asc` has `<link rel="canonical" href="http://127.0.0.1:4331/c/all">`.
- A product page has one `script[type="application/ld+json"]` whose JSON has a `Product` with `priceCurrency`
  `BDT`.
- `/search?q=neem` and `/checkout` answer with the header `x-robots-tag: noindex`.

The listed side (robots with a sitemap, the sitemap's XML) is covered by the unit tests and by the API source's
test; the mock does not need a fake own domain for it.

Run it by name (rule 8): `pnpm --filter @omnivo/shop test:e2e seo`.

## 13. Sub-step 36a.10: checks, deploy, and Search Console

### 13.1 Checks on this machine (rule 8)

Run here:

- `pnpm typecheck`
- `pnpm test` (the unit tests)
- `pnpm format` (no `warn` line)
- `pnpm gen:openapi`, then `pnpm test:openapi`
- `pnpm boundaries` (the shop's new `lib/` files import only contracts and other `lib/` files)
- The step's own tests: the two API specs of § 6 by name (the `vitest run` line there), `pnpm --filter @omnivo/shop test:e2e seo`
- The Classic guard: `pnpm --filter @omnivo/shop test:guard`. The layouts changed, so run it before and after. It must
  pass unchanged: nothing in this step is drawn.

Leave to CI: lint, the full integration and tenant-leak suites, every e2e suite, build. No `pnpm db:migrate`: 36a has
no migration.

The guide's own checks section, when you write it down after building, must say which of these ran here and which
were left to CI.

### 13.2 Break it on purpose (quick checks that the tests catch the bugs that matter)

1. In `robotsText()`, return `Disallow: /` for a listed host too. The unit test must fail.
2. In `jsonLdText()`, remove the `replaceAll('<', …)`. The script injection test must fail.
3. In `sitemapListings()`, order the Bento rows by `s.id` only. The API test of § 6 case 3 must fail.

Put each one back after.

### 13.3 Deploy

The usual way: `dev` (the demo) first, then the merge into `main`. The demo shop has no own domain, so there
`/robots.txt` says `Disallow: /` and `/sitemap.xml` is 404. That is the expected result, and it checks the unlisted
side on a real server.

After the production deploy, on the own domain:

```sh
curl -s https://www.nirvorshopbd.com/robots.txt
# Expect the Disallow lines and: Sitemap: https://www.nirvorshopbd.com/sitemap.xml

curl -s https://www.nirvorshopbd.com/sitemap.xml | head -20
# Expect <urlset …>, the home page, /c/all, the categories, then /p/… with <lastmod>

curl -s https://www.nirvorshopbd.com/c/all?sort=price_asc | grep -o '<link rel="canonical"[^>]*>'
# Expect href="https://www.nirvorshopbd.com/c/all"

curl -sI https://nirvorshop.omnivosoft.com/robots.txt | grep -i location
# Expect the 301 to https://www.nirvorshopbd.com/robots.txt
```

### 13.4 Search Console (the owner, or you, once)

1. **Sitemaps** → add `https://www.nirvorshopbd.com/sitemap.xml` → Submit. After a few minutes it should say
   "Success" with the number of addresses found. If it says "Couldn't fetch", open the address in a browser; a
   Cloudflare challenge there means § 2 step 3 is not done.
2. **URL inspection** → the home page and the 5 to 10 best-selling products → "Request indexing". There is a daily
   limit of about 10; the sitemap does the rest.
3. **Rich Results Test** (`https://search.google.com/test/rich-results`) → one product page. It must find "Product
   snippets" and "Merchant listings" with no errors. Warnings about `brand`, `shippingDetails` and
   `hasMerchantReturnPolicy` are expected (§ 15).
4. After one to two weeks: **Pages** (indexing report). "Indexed" should grow towards the number of products.
   "Excluded by noindex" will list the checkout and search pages: that is correct. "Duplicate, Google chose a
   different canonical" on a product page needs a look: usually the bare domain still answers 200 (§ 2 step 2).
5. Later: **Google Merchant Center** (free listings in the Shopping tab). Link it to the same Google account and
   choose "add products from your website"; it reads the JSON-LD of this step.

## 14. What to update in the docs when this is built

- CLAUDE.md, under "Sharing a product" or a new short section "Search engines (step 36)": only the own domain is
  listed (O1); `lib/seo.ts` is the one place for canonical, robots and sitemap addresses; every design's layout must
  draw `JsonLd.astro`; a new private page sets `X-Robots-Tag: noindex` and goes into `DISALLOWED`; a new browsing
  page needs nothing (the layout gives it a canonical).
- This guide's status line, and a "what was built differently" section at the end if anything changed.

## 15. Sub-step 36b (later): the owner's own description, and more data

Not part of 36a. Each item needs its own short discussion first.

1. **A shop description for search engines** (built in step 36b, `docs/step-36b-shop-description.en.md`). A text box in ERP → Shop settings, "Description for search engines"
   (optional, at most 160 characters, with a hint: "Google shows it under your shop's name"). Migration: a nullable
   `storefront_settings.seo_description text` with a check of 1 to 160 characters (nullable, so the migration works
   with the old code: CLAUDE.md, "Migrations run on production at the `main` deploy"). No grant needed: `omnivo_public`
   reads the whole table (migration `0064`). Contracts: `publicShopSchema.seoDescription: z.string().nullable()
   .default(null)` (a default, so a shop server newer than its API still parses), the settings schema of the admin
   route, the API's save and `shop()` answer. The home page uses it, else § 11.1's sentence.
2. **Delivery data in the product's offer** (`shippingDetails`): the shop's zones and their charges are in the
   checkout settings, so the offer can say "delivery from ৳80 in Bangladesh". It clears one Merchant Center warning.
   Needs the checkout settings on the product page (one cached call).
3. **A return policy** (`hasMerchantReturnPolicy`): needs a real setting first (days, who pays). Never invent one.
4. **Sizes as one product** (`ProductGroup` with `hasVariant`) for designs with size chips: Google's newer form for
   "one product in 250 g and 1 kg". Worth it once Bento has more than one shop.
5. **Leave empty categories out of the sitemap**, if Search Console reports them as "soft 404".

## 16. What this step does not do (and why)

- **Ranking.** Code only makes the shop readable and clear to Google. Where it ranks depends on the product names,
  the descriptions, and links from other sites (the shop's Facebook page, Instagram, local directories), which is the
  owner's work. Good product names (the way people search, for example "Pond's Bright Beauty Serum Cream 50g") and
  the listing's SEO title and description (the listing editor's "Search engines" card) matter more than anything in
  this step.
- **Shops without an own domain** stay unlisted (O1). If a shop on `<name>.omnivosoft.com` must be found on Google,
  the answer is an own domain (step 29f), not a change here.
- **The marketing website** (`apps/website`) is a separate site with its own `SITE_INDEXABLE` switch. Not part of
  this step.

## 17. Checks that ran (36a.10, 2026-12-17)

On this machine (rule 8):

| Check | Result |
|---|---|
| `pnpm typecheck` | Passed, 17 of 17 packages |
| `pnpm test` (unit tests) | Passed: api 394, app 327, shop and the rest. The app's first run timed out in `offline-session.spec.ts`'s `beforeAll` (its first import, while the type check ran beside it); alone it passed 327 of 327 |
| `pnpm format` | No `warn` in the repo's files. The two warnings were snapshots of the Playwright browser tool in `.playwright-mcp/`, which git ignores, so CI never sees them |
| `pnpm gen:openapi`, `pnpm test:openapi` | Passed; `openapi.json` unchanged by the run |
| `pnpm boundaries` | No violations |
| `pnpm test:bundle-size` | Passed |
| The API's specs of § 6 | 46 of 46 (`public-storefront.int.spec.ts`, `storefront.tenant-leak.int.spec.ts`) |
| The shop's own tests | `seo.spec.ts`, `structured-data.spec.ts`; `e2e/seo.e2e.ts` 8 of 8 (desktop and phone) |
| The Classic guard | Passed, 18 pictures, against pictures taken on 13 and 15 Dec 2026 (before this step) |
| Break it on purpose (§ 13.2) | 1 and 2 failed their test as they should. 3 at first did **not** fail (see § 18); after the fix it fails. Each was put back |

Left to CI: lint, the full integration and tenant-leak suites, every e2e suite, build. No `pnpm db:migrate`: 36a has no
migration. Not done yet: the deploy (§ 13.3) and Search Console (§ 13.4).

## 18. What was built differently

- **§ 6 case 3 pins the listing ids.** Listing ids are random (`gen_random_uuid()`), so with the small size listed first
  the test passed whether the SQL picked by the variants' order or by the id alone: break-it check 3 passed one run in
  two. The test now sets the large size's id to the lowest UUID and the small size's to the highest, so a pick by id
  fails every time.
- **The run commands of § 6** were wrong (`test:integration public-storefront` runs every integration file); § 6 now
  says `pnpm exec vitest run` with the two files.
- **`e2e/bento/shared-data.e2e.ts`** had to change with the canonical rule (§ 9.1 now says so).
- **The breadcrumb of `/c/all`** is "Home › All Products" (the optional form of § 10.3).
- **A search page's description** is `''`, not left out: `exactOptionalPropertyTypes` refuses `undefined`, and the
  layouts draw no `<meta name="description">` for `''`.
- **New shop words** need `pnpm --filter @omnivo/i18n build` before the shop's type check, because the shop reads
  `@omnivo/i18n` from its `dist`.
- **The breadcrumb test** has four items (Home › Cosmetics › Skin care › the product): the mock's Skin care sits under
  Cosmetics.
