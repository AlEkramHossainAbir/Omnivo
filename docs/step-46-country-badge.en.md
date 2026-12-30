# Step 46: the country a product was made in, as a badge in the shop

nirvorshop sells "Pond's Bright Beauty" from India and from Thailand. The two have the same name, so today the country
is typed into the name ("Ponds bright beauty indian"). This step gives the product a country of its own. The shop shows
it as a small badge under the name, and the search finds it.

**Status: built (2026-12-30), not deployed yet.** § 10 says which checks ran.

## 1. How it works

1. On the product's page in the app, pick "Country of origin" from a list. It is optional.
2. Within about a minute (70 seconds at most), every shop listing of that product shows the badge: "India", or "ভারত" in
   Bangla.
3. A shopper who searches "indian", "ভারত" or "thai cream" finds it.
4. An order keeps the country the product had that day. The team sees it on the order, in the Packed dialog and in
   "Record what came back".

A product with no country looks the same as before, in every design.

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| B1 | **The country is on the product,** not on a variant or a listing. | An Indian and a Thai cream have their own stock, cost and barcode, so they are two products already. |
| B2 | **A code from a list** (ISO 3166-1 alpha-2: `IN`, `TH`), never typed text. | "India", "INDIA" and "ভারত" typed by three people would be three countries. |
| B3 | **The names come from `Intl.DisplayNames`.** | No list of 249 names to keep in two languages. |
| B4 | **The badge is under the name, beside the pack size,** in the design's own colors. | It belongs to what the product is, not to the offers on the photo ("NEW", "৳10 OFF"). |
| B5 | **Words only, no flag.** | The shop uses no emoji, and Windows draws a flag emoji as two letters. |
| B6 | **Every design,** Classic too. No `designHas()` feature. | What a product is does not depend on the look. |
| B7 | **The search matches a country by a whole word only.** | "চিনি" (sugar) and China are one letter apart in the search key. See § 5. |

## 3. Database (`packages/db`)

- `products.origin_country`, with the check `products_origin_country_check` (two capital letters). The check knows only
  the shape. Which codes are countries is in the contract, so a new country needs no migration.
- `storefront_order_lines.origin_country`: a copy, like the name and the price on the same line. Without the copy, a
  later change of the product would change what an old order says was sold.

Two migrations. `0136` (made by Drizzle) adds the columns. Both can be empty, so the old API keeps working while it runs.
`0137` is written by hand:

```sql
GRANT SELECT (origin_country) ON products TO omnivo_public;
```

**This line matters most in the step.** The shop's role reads `products` by named columns. Without the grant, every list
of every shop fails, also in shops that use no country. `omnivo_shop` gets it through `omnivo_public`.

## 4. Contracts (`packages/contracts`)

- `src/countries.ts`: `COUNTRY_CODES` and `countryName(code, language)`. It is also the entry `@omnivo/contracts/countries`.
  The cart drawer's script runs in the browser and needs a name, and the main entry would bring all of zod with it.
  It is here and not in `@omnivo/i18n`, because the API needs it too and does not load that package.
- Three names are our own (Hong Kong, Macao, Palestine), because `Intl` gives long ones like "Hong Kong SAR China".
- An unknown code comes back as it is, never as an error. The shop must not lose a page over a badge.
- `src/country-search.ts`: `countriesMatching(wordKey)`, used by the API and by the shop's mock.

The product form's field:

```ts
originCountry: z
  .union([z.enum(COUNTRY_CODES), z.literal('')])
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .optional(),
```

- **`optional()` is for old tabs.** An app tab opened before the deploy sends the whole product without this field. The
  API then keeps the saved country. If "not sent" meant "none", that old tab would wipe it.
- `''` is what an empty select sends, and it means none.
- In the answers the field has `.default(null)`. The shop can then read an answer from an API that does not send it yet.

## 5. API (`apps/api`)

- **Reading:** `storefront/listing-sql.ts` takes the country from the product with the join it already has. So nothing is
  copied to a listing, and a change shows on all of the product's listings.
- **Search:** a search word also matches when it names the listing's country. `countriesMatching()` knows the English and
  Bangla names, and a short list of other words ("indian", "থাই", "usa"). It takes a **whole word** and never a close
  one. The search key of "চিনি" is `cini` and China's is `cina`. With the close words of step 40, a shopper looking for
  sugar would get everything made in China.
- **Page title:** a product with a country and no SEO title of its own gets "Bright Beauty Cream (India)". Two pages with
  one title look like copies to Google.
- **The AI in the chat (44b):** its product tool says `madeIn`, and the order summary names the country. Without it, the
  customer could not see which of the two creams is in the order.

## 6. The app (`apps/app`)

- `components/product-form.tsx`: a `SearchSelect` with all countries, sorted by name in the app's language. "Not set" is
  first.
- The shop order page, the Packed dialog and "Record what came back" show the country after the name. The person who
  packs must take the right one of two products with one name.

## 7. The shop (`apps/shop`)

- `lib/origin-badge.ts` holds the look, one per design: Classic `cream` with `brand` text, Bento `soft` with `ink` text.
  It is a file of its own because Astro pages, the cart drawer's script and the React checkout all draw the badge.
- `components/OriginBadge.astro` and `islands/checkout/OriginBadge.tsx` draw it. A screen reader hears "Made in: India".
- Places: the card, the product page, the cart drawer, the checkout and the order page. The search suggestions show it as
  plain text beside the pack size.
- On a Bento card with size chips, the badge is on its own line under the chips, because the chips already say the size.
- **A new design** draws `OriginBadge` on its card, product page, cart and order page, and adds its look to
  `ORIGIN_BADGE`.
- The mock has no countries unless it is started with `SHOP_MOCK_COUNTRIES=on`. So the other tests and the Classic guard
  see what they saw.

## 8. Not in this step

- The POS, the invoice and the receipt.
- A country column in the product CSV import. A product made by an import has no country until someone picks one.
- A filter by country in the shop.

## 9. After the deploy

1. **The demo's shop is a mock,** so the badge is not there. On the demo, check only the product form. The badge is first
   seen on production.
2. On production, open nirvorshop and Sunan Mart right after the deploy, before any country is set. They must look the
   same as before. This also shows that the grant of `0137` is there.
3. Set the country on nirvorshop's products. Then take the country out of the **shop listing's** name. Keep it in the
   product's name in the app: the POS and the invoice do not show the country yet, so the team still needs it there. A
   listing name that differs from the product's stays when the product is saved. The link (slug) does not change.

## 10. Checks

**Ran here (2026-12-30), all passed:**

- The type check of every package. On this computer `api` and `app` need `NODE_OPTIONS=--max-old-space-size=6000`.
- The unit tests, bundle size, OpenAPI and boundaries. `pnpm format` is clean for every file in git (it warns here only
  about `.playwright-mcp/`, a folder of this computer that git ignores).
- The step's own tests: `packages/contracts/src/countries.spec.ts`,
  `apps/api/src/storefront/origin-country.int.spec.ts`, `apps/shop/e2e/origin-badge.e2e.ts` (Classic on a computer, port
  4340, and Bento on a phone, port 4342) and `apps/app/e2e/products.e2e.ts`.
- The integration tests nearest to the change: `products`, `public-storefront`, `shop-packs` and the AI chat's `assistant`.
- The Classic guard: no picture changed.
- `pnpm db:migrate` on the dev database.

**Broken on purpose, and the tests found it:**

- `0137` without its grant: every test that opens a list, a product or the cart fails.
- "Not sent" read as "none": the old tab's test fails.
- The search without countries: the search test fails.

**Left to CI:** lint, the full integration and tenant leak suites, the full e2e suites and the build.
