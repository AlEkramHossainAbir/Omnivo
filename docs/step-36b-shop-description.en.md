# Step 36b: The owner's own shop description

Today the shop's home page tells Google the same plain sentence for every shop: "Shop nirvorshop online and get your
order at your door. Call 09612-345678 for help." (step 36a, § 11.1). It is true for every shop, and that is why it says
almost nothing. This step lets the owner write their own sentence in ERP → Shop settings, for example "Original Indian
and Thai cosmetics. Next-day delivery in Dhaka, cash on delivery." When the box is empty, the shop keeps today's
sentence, so a shop that does nothing sees no change at all.

This is item 1 of step 36's § 15. Items 2 to 5 (delivery data in the offer, a return policy, `ProductGroup`, empty
categories in the sitemap) are not part of it: each needs data we do not have yet, or a signal from Search Console first.

## 1. Decisions (agreed 2026-12-23, "R" for all)

| #   | Decision |
| --- | -------- |
| R1  | **Only the home page** uses it. Category pages keep their own sentence from the shop's words (36a, § 11.2). |
| R2  | **One box, in the shop's main language** (`storefront_settings.language`). A shop with the language switch on shows it on the pages in that language only; the pages in the other language keep 36a's sentence in their own language. One page never mixes two languages. |
| R3  | **Share tags:** if the home page has share tags, they use it too. Today it has none (`ShareTags` is drawn by the product page only), so nothing changes here. Adding share tags to the home page is not part of this step. |
| R4  | **In the "Name and address" card** of Shop settings, not a card of its own. |
| R5  | **Rules:** trimmed, line breaks and runs of spaces become one space, 1 to 160 characters, empty = none (`NULL`). The error is the existing `too_long`. |
| R6  | **Audit:** no action of its own. It is one more field of `storefront.created` / `storefront.updated`. |

## 2. The parts

| Part | Files |
| ---- | ----- |
| Database | `packages/db/src/schema/storefront.ts`, migration `0127_storefront-seo-description.sql` (generated) |
| Contracts | `packages/contracts/src/storefront-admin.ts`, `packages/contracts/src/storefront.ts`, their specs |
| API | `apps/api/src/storefront/admin/settings.service.ts`, `apps/api/src/storefront/public-storefront.service.ts` |
| ERP | `apps/app/src/routes/storefront-settings.tsx`, `apps/app/src/mocks/storefront-data.ts`, `storefront-seed.ts`, `packages/i18n/src/locales/en.ts`, `bn.ts` |
| Shop | `apps/shop/src/lib/seo.ts`, `apps/shop/src/pages/index.astro`, `apps/shop/src/data/mock/shop.ts` |
| Tests | `packages/contracts/src/storefront.spec.ts`, `storefront-admin.spec.ts`, `apps/api/src/storefront/storefront-admin.int.spec.ts`, `public-storefront.int.spec.ts`, `apps/shop/src/lib/seo.spec.ts`, `apps/app/e2e/storefront.e2e.ts` |

One deploy. The migration only adds a nullable column, so the old API keeps working while it runs (the rule in
`CLAUDE.md`: "Every migration must work with the old code too").

Each part below type-checks on its own if you go in this order: database, contracts, API, shop, ERP.

## 3. The database

### 3.1 The column: `packages/db/src/schema/storefront.ts`

Add the column after `accountsOn` (around line 172), before `launchedAt`:

```ts
    // Step 36b: the owner's own line for search engines, on the home page (meta description).
    // NULL: the shop writes one from its name and hotline (36a). In the shop's main language only
    // (decision R2). 1 to 160 characters: about what Google shows before it cuts the line
    seoDescription: text('seo_description'),
```

Why nullable with no default: `NULL` is the honest "the owner wrote nothing". A default of `''` would need every reader
to treat `''` and `NULL` the same, and the check below would have to allow `''`. With `NULL`, the old API (which does
not know the column) inserts rows that are valid at once.

Then add the check in the table's list of checks, after `storefront_settings_payment_check`:

```ts
    // Step 36b: never an empty string (empty is NULL) and never longer than the form allows. The
    // API trims it and folds line breaks first; this is the last net for a script that skips it
    check(
      'storefront_settings_seo_description_check',
      sql`${table.seoDescription} IS NULL OR char_length(${table.seoDescription}) BETWEEN 1 AND 160`,
    ),
```

`char_length` counts characters (code points). JavaScript's `.length`, which the contract uses, counts UTF-16 units, and
a character outside the Basic Multilingual Plane (an emoji) counts as 2 there. So a value the contract lets through is
never longer in Postgres than in JavaScript: the two limits can't disagree in the bad direction. Bangla letters are all in
the Basic Multilingual Plane, so for them the two counts are the same.

The check does not test for line breaks. The API folds them (R5), and a line break in a meta tag is harmless: the
browser and Google read it as a space. A second rule in SQL would be one more place to keep in step for no real gain.

### 3.2 The migration

```sh
pnpm --filter @omnivo/db generate --name storefront-seo-description
```

It must make `packages/db/migrations/0127_storefront-seo-description.sql` with exactly two statements:

```sql
ALTER TABLE "storefront_settings" ADD COLUMN "seo_description" text;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_seo_description_check" CHECK ("storefront_settings"."seo_description" IS NULL OR char_length("storefront_settings"."seo_description") BETWEEN 1 AND 160);
```

Read the file before you run it. If drizzle-kit wrote anything else (a change to another table), the schema and the
database were already apart before this step: stop and find out why, do not migrate it.

Why this is safe on production's real data:

- `ADD COLUMN` with no default does not rewrite the table; it only changes the catalog.
- `ADD CONSTRAINT … CHECK` reads every row once to check it. Every row is `NULL`, and there is one row per shop, so it
  takes a moment.
- No grant: `omnivo_public` already reads the whole table (migration `0064`, `GRANT SELECT ON storefront_settings`), and
  `omnivo_app` writes it. A column added later is covered by a table-level grant.
- No RLS change: the policies are per row, not per column.

Then run it on the dev database:

```sh
pnpm db:migrate
```

## 4. The contracts

### 4.1 The form's field: `packages/contracts/src/storefront-admin.ts`

Next to `nameSchema` (around line 148), add the rule and its limit:

```ts
// Step 36b (decision R5): the home page's line for search engines. Line breaks and runs of spaces
// become one space (a meta tag has no lines), then trimmed. Empty = none (NULL). Left out = keep
// what is saved, so an ERP tab opened before 36b can't wipe it
export const STOREFRONT_SEO_DESCRIPTION_MAX = 160;
const shopSeoDescriptionSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ' ').trim())
  .pipe(z.string().max(STOREFRONT_SEO_DESCRIPTION_MAX, errorCode('too_long')))
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .optional();
```

Why each piece:

- **The folding comes before the limit** (`transform` then `pipe`). The owner sees a counter of the text they typed. If
  the limit came first, two pasted line breaks with spaces around them could push a 158-character sentence over 160,
  although the saved sentence would be 158. Folding first means the API checks what it keeps.
- **`/\s+/g`** matches spaces, tabs and line breaks (`\n`, `\r\n`), and also the no-break space (`U+00A0`) that some
  Bangla keyboards and Word paste in. All of them become one plain space.
- **`errorCode('too_long')`**: the ERP shows the text of `errors.too_long` under the box (`applyApiError`). Without it,
  zod's own English message would reach the screen, which the rule "Error messages are never written in code" forbids.
- **`.nullable()`** takes `null` as "none". The ERP's page sends the form's values after its own parse
  (`zodResolver`), so an emptied box reaches the API as `null`, not `''`. Without it, emptying the box is a 500
  (`invalid_type`, "expected string, received null"). `optionalText()` is `.nullable()` for the same reason. The e2e
  test of § 8.6 found this.
- **`.optional()`** works like `codCheck` and `accountsOn` above it: the input type is `string | undefined`. The API
  keeps the saved value when it is left out (§ 5.1). Without this, the first save from an ERP tab still running the old
  code (open since before the deploy) would send no field, and a non-optional schema would refuse the whole save.
- No `normalize('NFC')`: this text is never searched or compared, only shown. Keep what the owner typed.

Then add it to `settingsFieldsSchema` (line 238), after `address`:

```ts
  address: nameSchema(300),
  // Step 36b
  seoDescription: shopSeoDescriptionSchema,
```

`createStorefrontSettingsInputSchema` and `updateStorefrontSettingsInputSchema` both start from `settingsFieldsSchema`,
so both get it. `StorefrontSettingsFormValues` (`z.input<…>`) now has `seoDescription?: string`.

`packages/contracts/src/index.ts` already has `export * from './storefront-admin.js';`, so the exported
`STOREFRONT_SEO_DESCRIPTION_MAX` reaches the ERP with no change there. The ERP's counter uses it, so the box and the API
share one number.

### 4.2 The settings answer: same file, `storefrontSettingsSchema` (line 327)

After `address: z.string(),`:

```ts
  // Step 36b: null = the owner wrote none
  seoDescription: z.string().nullable().default(null),
```

`.default(null)` here too: the ERP is built from the same commit as the API, but during a deploy an ERP tab can talk to
an API that is one version older for a few minutes. With the default, that answer still parses.

### 4.3 The public shop: `packages/contracts/src/storefront.ts`

In `publicShopSchema` (line 55), after `address`:

```ts
  // Step 36b: the owner's own line for search engines, in the shop's main language (decision R2).
  // null: the shop writes one from its name and hotline. Default null: an API from before it (a
  // deploy in progress) means the shop's own sentence, never a failed answer
  seoDescription: z.string().nullable().default(null),
```

This default matters more than the one above. The shop server and the API deploy as two images. If the shop starts first
and reads an old API's answer, a required field would fail `publicShopSchema.parse`, and every page of every shop on that
server would be an error until the API catches up. It is the same rule as `icon` and `accounts` above it ("Tolerant
enums" in `CLAUDE.md`).

## 5. The API

### 5.1 Saving: `apps/api/src/storefront/admin/settings.service.ts`

In `columnsOf()` (around line 147), after `address`:

```ts
    address: input.address,
    // Step 36b: left out = keep it (an ERP tab from before 36b); null = the owner emptied the box
    seoDescription:
      input.seoDescription === undefined ? (before?.seoDescription ?? null) : input.seoDescription,
```

Why not `input.seoDescription ?? before?.seoDescription ?? null` like `codCheck`: here `null` is a real choice ("I
emptied the box"), not "not sent". `??` treats `null` like `undefined`, so an owner could never remove their sentence:
the old one would come back on every save. Only `undefined` means "keep".

The type: `input.seoDescription` is `string | null | undefined` (the zod output), `before?.seoDescription` is
`string | null | undefined` (the row, or no row on the first save). The expression narrows to `string | null`, which is
what the Drizzle column takes.

In `snapshot()` (around line 192), after `address`:

```ts
    seoDescription: row.seoDescription,
```

This is decision R6: `storefront.updated`'s `diff()` now names the field when it changes, with its old and new text, and
`storefront.created` lists it. A plain string or `null` is an `AuditValue`, so nothing else is needed.

In `toSettings()` (around line 562), after `address`:

```ts
    seoDescription: row.seoDescription,
```

Nothing else in the service changes: `create()` and `update()` spread `columnsOf()`, and the `find()` row (`select()` of
the whole table) carries the new column, so `before.seoDescription` exists with no change to the query.

### 5.2 The public answer: `apps/api/src/storefront/public-storefront.service.ts`

In `shop()` (around line 160), after `address`:

```ts
        address: settings.address,
        // Step 36b: the shop decides on which page it shows (decision R2: the main language only)
        seoDescription: settings.seoDescription,
```

The API sends it whatever the language switch says. Which page shows it is the shop's job, because only the shop knows
the language of the page it is drawing (the `omnivo_shop_lang` cookie, `pageLanguage()`). The query is already
`select()` of the whole row, so it needs no change.

Run `pnpm gen:openapi` after this part: the two answers and the input got a field.

## 6. The shop

### 6.1 The rule: `apps/shop/src/lib/seo.ts`

Add a function at the end. It is a plain function so the unit tests can check R2 without Astro:

```ts
// Step 36b (decision R2): the home page's meta description. The owner's own line only on a page in
// the shop's main language, the language they wrote it in; elsewhere (and when they wrote none)
// the shop's own sentence, which comes in the page's language
export function homeDescription(
  shop: Pick<PublicShop, 'language' | 'seoDescription'>,
  pageLanguage: Language,
  fallback: string,
): string {
  if (shop.seoDescription === null || pageLanguage !== shop.language) return fallback;
  return shop.seoDescription;
}
```

Add `import type { Language } from '@omnivo/i18n';` at the top (`shop-language.ts` imports it the same way; a type
import adds nothing to the browser).

Why `fallback` is a parameter and not worked out inside: the sentence comes from `t()`, which only the page has. Passing
it in keeps `seo.ts` free of the words and of i18next.

### 6.2 The home page: `apps/shop/src/pages/index.astro`

Today the page calls `pageLanguage()` inside `shopLocale(...)`. Keep the language in a constant, so the description uses
the same answer:

```astro
---
import { homeDescription } from '../lib/seo';
// …the other imports

const shop = await source.shop();
const needs = homeNeeds(shop.design);
// Step 36b: kept, because the description asks which language this page is in (decision R2)
const language = pageLanguage(shop, Astro.request);
const [locale, categories, home, checkout] = await Promise.all([
  shopLocale(language),
  // …as before
]);
---

<ShopLayout
  …
  description={homeDescription(
    shop,
    language,
    t('shop.home.description', { shop: shop.name, hotline: shop.hotline }),
  )}
  …
>
```

Every design gets it: the description goes to `ShopLayout`, which passes it to Classic's and Bento's layouts, and both draw
`<meta name="description">` when it is not `''`. No design file changes.

The text is put into an attribute by Astro, which escapes `"`, `<` and `&`. So an owner who types
`Best "original" products <today>` can't break the tag. Do not use `set:html` or build the tag by hand.

A change in the ERP shows on the shop within about a minute, like every setting (the shop's answer cache), plus the
browser's 10 seconds on browsing pages (`fast_navigation`). Google shows it only after it crawls the home page again,
which can take days. "Request indexing" of the home page in Search Console speeds it up.

### 6.3 The mock: `apps/shop/src/data/mock/shop.ts`

After `address`:

```ts
  // Step 36b: none, so the mock's home page shows the shop's own sentence, as most shops do
  seoDescription: null,
```

The object ends in `satisfies PublicShop`, and `PublicShop` is the parse's output type, where the field is required
(`.default(null)` makes it `string | null`, never missing). So the type check names this file until the line is there.
It may name other places that build a `PublicShop` by hand (test fixtures): give each `seoDescription: null`.

## 7. The ERP

### 7.1 The words: `packages/i18n/src/locales/en.ts` and `bn.ts`

Under `storefront.settings`, after `nameHint` (en.ts line 5523):

```ts
      // Step 36b
      seoDescription: 'Description for search engines',
      seoDescriptionHint:
        'Google shows it under your shop’s name. Empty: the shop writes one from its name and hotline.',
      // Only while "Also show the shop in …" is ticked (decision R2)
      seoDescriptionLanguageHint: 'Shown on the {{language}} pages only. Write it in {{language}}.',
      seoDescriptionPlaceholder:
        'Original Indian and Thai cosmetics. Next-day delivery in Dhaka, cash on delivery.',
      seoCount: '{{count}} of {{max}} characters',
```

`bn.ts`, the same keys:

```ts
      seoDescription: 'সার্চ ইঞ্জিনের জন্য বর্ণনা',
      seoDescriptionHint:
        'Google-এ আপনার শপের নামের নিচে এটা দেখায়। ফাঁকা রাখলে শপ নিজের নাম আর হটলাইন দিয়ে একটা লিখে নেয়।',
      seoDescriptionLanguageHint: 'শুধু {{language}} পাতাগুলোতে দেখায়। {{language}}-তেই লিখুন।',
      seoDescriptionPlaceholder:
        'ভারত আর থাইল্যান্ডের আসল কসমেটিকস। ঢাকায় পরদিন ডেলিভারি, ক্যাশ অন ডেলিভারি।',
      seoCount: '{{max}}-এর মধ্যে {{count}} অক্ষর',
```

The placeholder is a real example of a good sentence (the "industry-real examples" rule), not "Enter a description":
most owners have never written a meta description, and the example shows what one looks like. `{{language}}` is the
language's own name, as `secondLanguage` already gets it (`otherLanguage` in the page; here the main one).

`seoCount` is its own key and does not reuse `storefront.listing.seoCount`: the two pages are separate chunks and may be
worded apart later. The words are the same today.

The type check fails while `bn.ts` lacks a key. After a change to the shop's own words you would need
`pnpm --filter @omnivo/i18n build`; these are the ERP's words, so it is not needed here.

### 7.2 The form: `apps/app/src/routes/storefront-settings.tsx`

**Imports.** Add `TextAreaField` to the `@omnivo/ui` import (line 42) and `STOREFRONT_SEO_DESCRIPTION_MAX` to the
`@omnivo/contracts` import.

**Starting values.** In `settingsFormValues()` (line 106), both branches:

```ts
      // before the first save (the `shop === null` branch)
      address: setup.suggested.address,
      // Step 36b: none yet; the shop writes its own sentence
      seoDescription: '',
```

```ts
      // a saved shop
      address: shop.address,
      seoDescription: shop.seoDescription ?? '',
```

Why always send it, although the schema allows leaving it out: the form owns the field now. `''` becomes `null` in the
schema, which the API saves as "none". Leaving it out is only for the old tabs.

**The counter.** Next to the other `watch()` calls (around line 322):

```ts
  // Step 36b: the box's counter. What the API keeps is folded first (R5), so this may count a few
  // more than it saves, never fewer: the owner is never told "fits" for a line the API refuses
  const seoDescription = watch('seoDescription') ?? '';
  const secondLanguageOn = watch('secondLanguageOn') === true;
```

`watch('seoDescription')` is `string | undefined` (the field is optional in the form type), hence `?? ''`. The page does
not watch `secondLanguageOn` yet (its checkbox is a `Controller`), so the second line is new too; `=== true` turns its
`boolean | undefined` into a plain `boolean`.

**The box.** In the "Name and address" card, after the language select and its checkbox block (the `shows.language &&`
block ending around line 405), still inside the card's grid:

```tsx
          {/* Step 36b (R4): the whole row, under the name and the language it is written in */}
          <div className="sm:col-span-2">
            <TextAreaField
              label={t('storefront.settings.seoDescription')}
              optional
              placeholder={t('storefront.settings.seoDescriptionPlaceholder')}
              hint={[
                t('storefront.settings.seoDescriptionHint'),
                shows.language && secondLanguageOn
                  ? t('storefront.settings.seoDescriptionLanguageHint', { language: shopLanguageName })
                  : null,
                t('storefront.settings.seoCount', {
                  count: seoDescription.length,
                  max: STOREFRONT_SEO_DESCRIPTION_MAX,
                }),
              ]
                .filter((line) => line !== null)
                .join(' ')}
              {...register('seoDescription')}
              error={errors.seoDescription?.message}
            />
          </div>
```

Why each choice:

- **After the language, not between name and language:** the card's grid puts the name and the language side by side
  from `sm`. A full-width box between them would split that pair. Under both, it reads as "the name, its language, and
  what Google says about it", which is R4's intent.
- **`sm:col-span-2`:** a text area in one column of two is too narrow for a 160-character sentence; it would wrap after
  every few words.
- **`optional`:** `Field` writes "(optional)" in `ink-3` after the label, per the design system's form label rule.
- **The language line only when the switch is shown and ticked** (`shows.language` is the design's `language_switch`
  feature): R2 means the sentence is hidden on half the pages then, and the owner must know. A Classic shop never sees
  the line.
- **`shopLanguageName`:** the main language's own name. The page has only `otherLanguage` today (line 323), so add the
  main one right under it, the same way:

  ```ts
  // Step 36b: the language the description is written in, for its hint
  const shopLanguageName = LANGUAGES.find((item) => item.code === shopLanguage)?.label ?? '';
  ```

  The type is `string`: `find()` gives one of `LANGUAGES`' items or `undefined`, `?.label` keeps the `undefined`, and
  `?? ''` removes it.
- **No `maxLength` on the box:** the browser would cut a pasted sentence silently at 160 units. The counter and the
  API's `too_long` under the box tell the owner instead, and they can shorten it themselves.
- **`register`, not a `Controller`:** it is a plain text value, like the address.

The page's save bar already shows while the form has changes, and the update route already sends the whole form, so
nothing else is needed for saving.

### 7.3 The ERP's mock: `apps/app/src/mocks/storefront-data.ts` and `storefront-seed.ts`

The mock API must answer like the real one, or `dev:mock` and the e2e tests drift from production.

In `fieldsOf()` (line 217), after `address`, the same rule as § 5.1:

```ts
    seoDescription:
      input.seoDescription === undefined ? (before?.seoDescription ?? null) : input.seoDescription,
```

In `settingsSnapshot()` and in the answer (around line 265): `seoDescription: shop.seoDescription`.

In `storefront-seed.ts` (around line 495), the seeded shop: `seoDescription: null`.

The mock's handlers (`apps/app/src/mocks/handlers.ts`, around line 5990) read the body with
`readBody(routes.storefront.createSettings.body, request)`, which parses it with the route's own schema. So the folding
and the limit of R5 happen in the mock too, with no code of its own.

## 8. Tests

### 8.1 Contracts: `packages/contracts/src/storefront-admin.spec.ts`

In the settings block:

- `'  Original\n\ncosmetics  '` parses to `'Original cosmetics'`.
- `''` and `'   \n '` parse to `null`.
- A string of 160 `'a'` passes; 161 fails with `too_long` at the path `['seoDescription']`.
- 159 letters with two line breaks in the middle (161 units typed) passes, because it is folded first. This is the test
  that proves the `pipe` comes after the `transform`; it fails if someone moves the `.max()` up.
- Left out: the output has `seoDescription: undefined`.

### 8.2 Contracts: `packages/contracts/src/storefront.spec.ts`

In `describe('public shop')`: an answer with no `seoDescription` (an older API) parses with `seoDescription: null`, and
one with a string keeps it.

### 8.3 API: `apps/api/src/storefront/storefront-admin.int.spec.ts`

`formOf()` (line 114) does not send the field, which is good: it already stands for the old ERP tab. Add to
`describe('the settings')`:

```ts
  it('keeps the shop’s description, folds its lines, and empties it only when asked', async () => {
    const before = await shopNow();
    const saved = await send('PUT', '/storefront/settings', {
      ...formOf(before),
      seoDescription: '  Original Indian cosmetics.\n\nNext-day delivery.  ',
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const shop = storefrontSettingsSchema.parse(saved.json());
    expect(shop.seoDescription).toBe('Original Indian cosmetics. Next-day delivery.');

    // An ERP tab from before 36b sends no field: the sentence stays
    const old = await send('PUT', '/storefront/settings', formOf(shop));
    const kept = storefrontSettingsSchema.parse(old.json());
    expect(kept.seoDescription).toBe('Original Indian cosmetics. Next-day delivery.');

    // An empty box is "none", not "keep"
    const emptied = await send('PUT', '/storefront/settings', {
      ...formOf(kept),
      seoDescription: '',
    });
    expect(storefrontSettingsSchema.parse(emptied.json()).seoDescription).toBeNull();
  });

  it('refuses a description over 160 characters on its box', async () => {
    const before = await shopNow();
    const long = await refused(
      send('PUT', '/storefront/settings', { ...formOf(before), seoDescription: 'a'.repeat(161) }),
      400,
    );
    expect(long.fieldErrors).toEqual({ seoDescription: ['too_long'] });
  });
```

The second case of the first test ("An ERP tab from before 36b") is the one that guards `=== undefined` in § 5.1. The
third guards against `??`: with `??`, the emptied box would come back as the old sentence.

Also check the audit row of the first save: `storefront.updated` with `seoDescription` in its changes (look at how the
spec reads audit rows elsewhere in the file, and do the same).

### 8.4 API: `apps/api/src/storefront/public-storefront.int.spec.ts`

In `describe('which shop')`, after the first case: set the column with SQL as the migrator
(`UPDATE storefront_settings SET seo_description = 'Original cosmetics.' WHERE tenant_id = …`), ask `/public/v1/shop`,
and expect `seoDescription: 'Original cosmetics.'`; a shop without one answers `null`. Put the column back to `NULL` at
the end, because the other cases share the shop. This proves `omnivo_public` can read the new column (§ 3.2's "No grant").

### 8.5 Shop: `apps/shop/src/lib/seo.spec.ts`

`homeDescription()`:

- no description → the fallback;
- a description and a page in the main language → the description;
- a description and a page in the other language (`language: 'bn'`, page `'en'`) → the fallback.

### 8.6 ERP: `apps/app/e2e/storefront.e2e.ts`

One short test on the mock: open Shop settings, type a sentence in "Description for search engines", see "46 of 160
characters" change as you type, save, reload, and see the sentence still there. Then empty it, save, reload, and see the
box empty with the placeholder.

### 8.7 Break it on purpose

Each one must make a test fail. Put it back after.

1. In § 4.1, move `.max(…)` before the folding `transform` (no `pipe`): § 8.1's "159 letters with two line breaks" fails.
2. In § 5.1, write `input.seoDescription ?? before?.seoDescription ?? null`: § 8.3's "An empty box is none" fails.
3. In § 5.1, write `input.seoDescription ?? null`: § 8.3's "An ERP tab from before 36b" fails.
4. In § 6.1, drop `pageLanguage !== shop.language`: § 8.5's other-language case fails.
5. In § 4.3, drop `.default(null)`: § 8.2's "older API" case fails.

## 9. Checks (rule 8)

| Check | Where |
| ----- | ----- |
| `pnpm typecheck`, the unit tests, `pnpm format` | here |
| `storefront-admin.int.spec.ts`, `public-storefront.int.spec.ts`, by name | here |
| `apps/shop/src/lib/seo.spec.ts`, the shop's `e2e/seo.e2e.ts` | here |
| `apps/app/e2e/storefront.e2e.ts` (the new test), by name | here |
| `pnpm gen:openapi`, `pnpm test:openapi`, bundle size, boundaries | here |
| The Classic guard (`pnpm --filter @omnivo/shop test:guard`) | here: the mock has no description, so every picture must match |
| `pnpm db:migrate` on the dev database, then `\d storefront_settings` shows the column and the check | here |
| The "break it on purpose" list above | here |
| The full integration suite, the full e2e suites, lint, build | left to CI |

At the end of the step, add a section "Checks that ran" to this file that says which of these ran and which were left to
CI, so nobody reads "not run" as "passed".

### On the servers

1. Push to `dev`. On the demo, write a sentence in Shop settings, then open the home page's source
   (`view-source:`) and find `<meta name="description" content="…">` with it. Empty the box, and the old sentence is back
   within about a minute.
2. Merge into `main`. The migration runs on production before the new API starts; nirvorshop's and Sunan Mart's shops
   must look the same as before (they have no description yet).
3. Tell the owners the box exists. On a shop with its own domain (Sunan Mart, nirvorshop), "Request indexing" of the
   home page in Search Console after the owner writes it.

## 10. The notes in `CLAUDE.md`

When the step is done, under "Search engines (step 36a, 2026-12-17)", replace "The owner's own home description is 36b
(not built)." with one line: "36b (2026-12-23): `storefront_settings.seo_description` (1–160, `NULL` = the shop's own
sentence), Shop settings' "Description for search engines", shown by the home page only and only in the shop's main
language (`homeDescription()` in `lib/seo.ts`). Guide: `docs/step-36b-shop-description.en.md`." In step 36's guide, mark
§ 15's item 1 "built in step 36b".

## 11. Checks that ran (2026-12-23)

On this machine (rule 8):

| Check | Result |
| ----- | ------ |
| `pnpm typecheck` | Passed, 17 of 17 packages. The API's alone needed `NODE_OPTIONS=--max-old-space-size=8192` (the machine was short of memory) |
| Unit tests | Passed: api 412, app 333, contracts (`storefront-admin.spec.ts`, `storefront.spec.ts`) 67 + 129, shop's `seo.spec.ts` 17, sync 128. In the parallel `pnpm test`, `@omnivo/sync`'s `queries.spec.ts` once timed out at 11 s; run alone, it passed 9 of 9 |
| `pnpm format` | No `warn` in the repo's files; the warnings are the gitignored `.playwright-mcp/` snapshots, as in 36a |
| `pnpm gen:openapi`, `pnpm test:openapi` | Passed; `openapi.json` has the new field |
| `pnpm boundaries` | No violations |
| The shop's `e2e/seo.e2e.ts` | 8 of 8 (desktop and phone) |
| `apps/app/e2e/storefront.e2e.ts`, the new test | 2 of 2 (desktop and phone), after the fix in § 12 |
| Break it on purpose, 1, 4 and 5 | Each failed its test as it should, and was put back |
| `pnpm test:bundle-size` | **Fails, and failed before this step too:** `storefront-listing.tsx` is 170.1 KB of its 170 KB, the same on a clean `dev` (every change of this step stashed). 36b does not change it. It needs its own fix |
| The Classic guard | 34 of 36 pictures match, the home page's on both sizes too. **Classic search** differs on both sizes, the same on a clean `dev`: its pictures are older than step 40's search. Retake them once the new search page is checked by eye |

Run on 2026-12-24, once Docker answered again:

| Check | Result |
| ----- | ------ |
| `pnpm db:migrate` on the dev database | Ran `0127`; `\d storefront_settings` shows `seo_description` and `storefront_settings_seo_description_check` |
| `storefront-admin.int.spec.ts`, `public-storefront.int.spec.ts` | 85 of 85, after a fix to the test itself (§ 12) |
| Break it on purpose, 2 and 3 | Each failed § 8.3's test at its own step (2 at "An empty box is none", 3 at "An ERP tab from before 36b"), and was put back |

Run the whole spec file for the break-it checks, never `-t "description"`: a filter skips the test that sets the shop
up, and then every test fails for that reason alone.

Left to CI: lint, the full integration and tenant-leak suites, every e2e suite, build.

## 12. What was built differently

- **The schema takes `null`** (§ 4.1 now says so). The guide had `string | undefined` on input. The ERP's page sends the
  form's values after its own parse, where an emptied box is already `null`, so emptying the box was a 500
  (`invalid_type`). The e2e test found it, and a contract test (`takes null as none`) now keeps it.
- **One more contract test** than § 8.1 lists: the no-break space (`U+00A0`) is folded too.
- **The audit check reads `payload->'changes'`.** `audit()` takes `changes`, but `audit_logs` keeps them inside its
  `payload` column; there is no `changes` column. The first run of § 8.3's test failed on that.

## What is not covered

- **A description per language.** One box in the main language (R2). If a shop with the switch on asks for both, it is a
  second column, and `homeDescription()` picks by the page's language.
- **Share tags on the home page** (R3). A shared home page link shows whatever Facebook guesses. It needs a share image
  (the logo is small and square), so it is its own discussion.
- **A description for each category.** R1. The listing editor already has its own SEO boxes per product.
- Items 2 to 5 of step 36's § 15.
