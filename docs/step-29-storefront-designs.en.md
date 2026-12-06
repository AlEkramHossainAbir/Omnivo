# Step 29: Storefront designs (Classic, Bento, and designs made for one client)

Status: agreed 2026-12-04. **29a is built** (2026-12-04); 29b to 29f are not. This guide is the plan for the whole
step. Each sub-step (29a to 29f) lists its files, its code where the code is the decision, and its tests. Section 7
describes 29a as it was built.

## 1. Why this step

Today every shop has one look: the Figma design in CLAUDE.md → "Storefront design system". Three needs push us past
that:

1. **Sunan Mart** wants the "Bento Market" look (Option C on the design canvas
   `https://claude.ai/artifact/987ce282-079a-4bb1-8a5f-9256b1bbd3ca`) with all of its features: size chips on a card,
   a Bangla second name, category icons, bento tiles, wishlist, bKash and Nagad buttons, delivery time slots and a
   language switch. They do not want to start on a cut-down version and move later. So the features are built
   first, and their shop opens on the full Bento design.
2. **nirvorshop** sells on today's design in production. Nothing they or their shoppers see may change, break or
   slow down while we build this.
3. **More clients** will ask for their own look. Each new look must plug into the same ERP screens (Storefront
   menu), the same API and the same order flow, so we build a look, not a second shop.

The answer is **designs**: one shop app, one data model, many designs. A shop picks one design. Classic (today's look)
is the default, so a shop that does nothing keeps today's look.

## 2. Words used in this guide

- **Design**: a complete look of the shop: its layout, its components and its tokens (colors, fonts, radius,
  motion). Ids: `classic`, `bento`, later others. In code it is `design`, never `theme`: `publicShopSchema.theme`
  already means the tenant's two colors (`brand`, `accent`), and two meanings of one word would cause bugs.
- **Shared data**: what the tenant types in the ERP (listings, categories, banners, collections, settings). Every
  design reads the same shared data. A design may ignore some of it, but it never has data of its own that another
  design could not read, except design settings (below).
- **Feature**: a piece of shared data or behavior that only some designs show, for example `variant_chips` or
  `delivery_slots`. A design lists the features it uses. The ERP shows an editor only when the shop's design uses
  that feature, so a Classic shop's staff never see fields that do nothing for them.
- **Design settings**: a few options that only make sense for one design (Bento's four promise cards). They are a
  JSON object per shop and design, checked by that design's Zod schema. They never hold a reference to a row.
- **Public design**: any shop may choose it (Classic, Bento).
- **Granted design**: made for one client. Only a shop that the Omnivo team granted it to may choose it.

## 3. The decisions

1. **One shop app (`apps/shop`), many designs.** A design is a folder in `apps/shop/src/designs/<id>/`. We do not
   fork the shop per client: the order flow, the phone code, payments, tracking and the API client would have to be
   fixed in every copy.
2. **Classic stays where it is.** Today's components in `apps/shop/src/components/` are the Classic design plus the
   shared parts. We do not move or rename them. Moving 30 files would give a large diff that changes nothing for
   nirvorshop but could break it. New designs live in `src/designs/<id>/`.
3. **The page files stay shared.** `src/pages/*.astro` load the data (as today) and then draw the page through a
   small "dispatcher" component that picks the design's page. Routes, redirects, headers, rate limits and cookies are
   written once.
4. **The default is Classic everywhere.** In the DB (`DEFAULT 'classic'`), in the API (an unknown id is read as
   Classic) and in the shop (an answer without a design is Classic).
5. **Every new piece of data is additive.** New columns are nullable or have a default. A migration must work while
   the old API still runs (CLAUDE.md → Environments).
6. **New behavior is opt-in.** Grouping listings by product, slots, bKash/Nagad buttons, the language switch: each is
   off until a shop turns it on, or asked for only by a design that uses it. A Classic shop gets the same answers as
   today.
7. **The design id is checked in code, not in a DB `CHECK` list.** The list of designs is in
   `packages/contracts/src/storefront-designs.ts`. Adding a design then needs no migration. The DB only checks the
   shape of the id.
8. **Enums the API sends to the shop tolerate unknown values.** If the API knows a badge or design that the running
   shop does not (a deploy in progress, a rollback), the shop drops or replaces the value instead of failing. This
   is done first (29a), before any new value exists.
9. **Design settings are JSON per (shop, design).** Switching from Bento to Classic and back keeps Bento's settings.
10. **Granted designs are written only by the platform**, like `tenant_subscriptions`: a workspace can read its
    grants but never give itself one.
11. **A shop can preview a design before it switches**, and an unlaunched shop can be previewed, so Sunan Mart sees
    its Bento shop before it opens.
12. **A tenant never writes HTML, CSS or code.** A client's own design is built by us, in the repo, reviewed and
    tested like any other code. This keeps every shop safe from another tenant's code.

## 4. How a design is built

A design has three layers. Each layer is chosen to keep a new design small.

| Layer | What it is | Where |
| --- | --- | --- |
| Tokens | Colors, fonts, radius, shadows, motion, as CSS variables in a scope `[data-design='<id>']` | `src/designs/<id>/<id>.css` |
| Components | The parts that look different: layout (header, footer, drawers), home, product card, product page, list page | `src/designs/<id>/*.astro` |
| Shared flows | Checkout logic, phone code, payment return, order page, tracking, text pages, 404 | `src/lib/`, `src/islands/checkout/` (logic), plus a body per design where it differs |

Folder layout after step 29:

```text
apps/shop/src/
  components/            Classic design + shared parts (unchanged)
  designs/
    types.ts             Props every design part receives
    HomeBody.astro       Dispatcher: the home page's body
    ListBody.astro       Dispatcher: category and search lists
    ProductBody.astro    Dispatcher: the product page's body
    ...                  One dispatcher per part a design may draw
                         (the frame's dispatcher is src/layouts/ShopLayout.astro)
    bento/
      bento.css
      Layout.astro  Header.astro  Footer.astro  CartBar.astro  CartDrawer.astro
      Home.astro  BentoGrid.astro  CategoryRail.astro  ProductCard.astro
      ProductPage.astro  ListPage.astro  Sheet.astro  PromiseStrip.astro
      checkout/BentoCheckoutForm.tsx
  islands/checkout/      Shared hooks and API calls; Classic markup
  pages/                 Shared routes (unchanged URLs)
```

A design does not have to draw every page. A page the design does not draw falls back to Classic's body inside the
design's own `Layout`. This is how a client design can start small: tokens, a layout and a card, and nothing else.

## 5. How nirvorshop stays untouched

These rules hold through the whole step. A pull request that breaks one is not merged.

1. `storefront_settings.design` defaults to `'classic'`. No migration ever sets another value.
2. The Classic components are not edited. Two planned exceptions: 29a moves the markup of four page files and of
   `ShopLayout` into Classic components without changing it (7.5), and 29b adds two badge words (8.4).
3. Every new field in a public answer has a default in the shop's parse (`.default(...)` or `.catch(...)`), so a
   new shop works with an old API. A new field from a new API is stripped by an old shop's Zod object, so an old
   shop works with a new API.
4. The API answers a Classic shop exactly as before: grouping (`group=product`) is asked for only by designs that use
   `variant_chips`; slots and channels are empty unless the shop sets them.
5. ERP editors for new features show only when the shop's design uses the feature. nirvorshop's staff see one new
   thing: the "Design" card in Shop appearance (29e), which asks before it switches and offers a preview first.
6. Migrations are additive and run with the old code (CLAUDE.md → Environments).
7. The existing shop e2e tests keep running on Classic, unchanged. They are the first guard. Bento gets its own
   Playwright project.
8. A local "Classic guard" (29a) compares Classic pages before and after each sub-step.
9. Every sub-step goes to the demo first (`dev`), and to production only after the checks in "Rollout" (section 13).

## 6. The sub-steps

| Sub-step | What | What a Classic shop sees |
| --- | --- | --- |
| 29a | Foundation: design id in DB, contract and shop; dispatchers; tolerant enums; mock per design; Classic guard | Nothing |
| 29b | Shared data: variant chips, second name, category icon and tint, new badges, tiles, spotlight, collection subtitle, design settings | Nothing (editors hidden) |
| 29c | The Bento design in the shop: every page | Nothing |
| 29d | Checkout and shopper extras: bKash/Nagad/card buttons, delivery slots, language switch, device wishlist, delivery area button | Nothing unless the shop turns one on |
| 29e | Choosing a design: Design card, preview, staff grants | The Design card, Classic selected |
| 29f | A shop on its own domain (section 15) | Nothing (the card says own domains are optional) |

Sunan Mart opens its shop after 29e and 29f. It may sign up and set up the shop before that (an unlaunched shop is not
public). Its categories, listings and settings carry over, because they are shared data.

---

## 7. Sub-step 29a: foundation

Goal: every layer knows a shop's design, and Classic is drawn through the new path with no visible change.

### 7.1 The design registry

`packages/contracts/src/storefront-designs.ts` (new):

```ts
import { z } from 'zod';

// The designs this code can draw. Order = the order the Design card lists them.
// Adding one: its id here, its entry in SHOP_DESIGNS, its folder in apps/shop/src/designs/.
export const SHOP_DESIGN_IDS = ['classic'] as const;
export type ShopDesignId = (typeof SHOP_DESIGN_IDS)[number];

export const SHOP_DESIGN_DEFAULT: ShopDesignId = 'classic';

// The shape of an id in the DB. Not the list: a new design must not need a migration.
export const SHOP_DESIGN_ID_PATTERN = /^[a-z][a-z0-9-]{1,30}$/;

// Shared data or behavior that only some designs use. The ERP shows an editor only for these.
export const SHOP_DESIGN_FEATURES = [
  'variant_chips',
  'alt_names',
  'category_icons',
  'extra_badges',
  'tiles',
  'spotlight',
  'collection_subtitles',
  'online_channels',
  'delivery_slots',
  'language_switch',
  'wishlist',
] as const;
export type ShopDesignFeature = (typeof SHOP_DESIGN_FEATURES)[number];

interface ShopDesignDef {
  // public: any shop may pick it. granted: only shops the platform granted it to
  availability: 'public' | 'granted';
  features: readonly ShopDesignFeature[];
  // This design's own options. Parsed on every read with .catch, so an old shape never breaks a shop
  settings: z.ZodType<Record<string, unknown>>;
  // The most of each block this design draws
  limits: { tiles: number };
}

export const SHOP_DESIGNS = {
  classic: { availability: 'public', features: [], settings: z.object({}), limits: { tiles: 0 } },
} as const satisfies Record<ShopDesignId, ShopDesignDef>;

export function isShopDesignId(value: string): value is ShopDesignId {
  return (SHOP_DESIGN_IDS as readonly string[]).includes(value);
}

export function designHas(design: ShopDesignId, feature: ShopDesignFeature): boolean {
  return (SHOP_DESIGNS[design].features as readonly ShopDesignFeature[]).includes(feature);
}
```

Why it is written this way:

- `SHOP_DESIGN_IDS` is a tuple `as const`, so `ShopDesignId` is the union `'classic'` (later
  `'classic' | 'bento'`), and every `switch` on it is checked for missing cases.
- `satisfies Record<ShopDesignId, ShopDesignDef>` makes the type checker fail when an id has no entry, while
  `as const` keeps each entry's literal types (Bento's own settings type is not widened).
- `settings` is a Zod schema, not a TypeScript type, because the API must check what the tenant saves, and the shop
  must survive a shape it does not know.
- `designHas()` is the one way to ask about a feature. Screens never compare design ids
  (`if (design === 'bento')`), for the same reason the billing code never checks `plan === 'growth'`: a new design
  then only needs its feature list.
- `SHOP_DESIGN_ID_PATTERN` is used by the DB check. It allows ids we have not written yet, so a rollback of the code
  never meets a DB value it cannot store.

Export it from `packages/contracts/src/index.ts`.

**As built in 29a:** the entries have no `settings` yet (each design's settings schema joins in 29b, with the table
that stores them), so the file imports Zod only for `shopDesignSchema`, the design part of the public answer (7.3).
It also has `shopDesignIdOf(value)`, which turns a DB value into a design this code can draw (unknown = Classic); the
API's two answers and the mock use it, so "unknown means Classic" is written once.

### 7.2 The column

`packages/db/src/schema/storefront.ts`, in `storefrontSettings` (line 74), after `accentColor`:

```ts
    // Step 29a: the shop's design (storefront-designs.ts). Checked by the API against SHOP_DESIGN_IDS;
    // the DB only checks its shape, so adding a design needs no migration
    design: text('design').notNull().default('classic'),
```

and in the table's checks:

```ts
    check('storefront_settings_design_check', sql`${table.design} ~ '^[a-z][a-z0-9-]{1,30}$'`),
```

Run `pnpm db:generate`, name it `0098_storefront-design.sql`. Read the SQL it wrote: it must be one
`ALTER TABLE ... ADD COLUMN "design" text DEFAULT 'classic' NOT NULL` and one `ADD CONSTRAINT`.

Why it is safe on production: Postgres 11 and later add a column with a constant default without rewriting the
table, so the migration is instant. Every existing row (nirvorshop) reads `'classic'`. The old API does not select the
column, so it keeps working while the migration runs. `omnivo_public` already has `SELECT` on the whole table
(`0064_storefront-rules.sql:61`), so no grant is needed.

### 7.3 The public answer

`packages/contracts/src/storefront.ts`, in `publicShopSchema` (line 53):

```ts
  // Step 29a: the design the shop draws. An answer without it (an older API) is Classic, and an id
  // this shop app does not know (a newer API) is Classic too: a shop always draws something
  design: z
    .object({ id: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT) })
    .default({ id: SHOP_DESIGN_DEFAULT }),
```

Why `.catch` and `.default`: the shop parses every API answer with the route's schema and throws when it fails
(`apps/shop/src/data/api/shop-api.ts`, `readAnswer`). Without them, a design id the running shop does not know would
take the whole shop down for every shopper, not only that tenant's. With them, the worst case is that one shop is
drawn in Classic for a minute.

29b widens this to a discriminated union with each design's settings (section 8.8).

**Tolerant badges** (decision 8), in the same file, replacing `badges: z.array(z.enum(SHOP_BADGES))` in
`shopListingSchema`:

```ts
  // Step 29a: a badge this shop app does not know yet is dropped before the check
  badges: z.preprocess(
    (value) => (Array.isArray(value) ? value.filter(isShopBadge) : value),
    z.array(z.enum(SHOP_BADGES)),
  ),
```

Why `preprocess` and not `transform`: `packages/contracts/openapi.json` is made from the response schemas in their
"output" form (`pnpm --filter @omnivo/contracts gen:openapi`, checked in CI). A transform's output cannot be written
in JSON Schema, so the badges would turn into "anything" there. A preprocess runs before the check, so the output is
still a plain array of the enum, and `openapi.json` keeps listing the badges. A value that is not an array at all is
passed on unchanged and still refused. The output type is still `ShopBadge[]`, so no component changes.

### 7.4 The API

`apps/api/src/storefront/public-storefront.service.ts:109` (where the settings row becomes `PublicShop`, next to
`theme: { brand, accent }`): select `design` and map it:

```ts
design: { id: isShopDesignId(row.design) ? row.design : SHOP_DESIGN_DEFAULT },
```

Why the API maps it too: an id written by a newer code version (then rolled back) must not reach the shop as an
unknown value. The shop's `.catch` is the second net, not the first.

Add `design` to `GET /storefront/settings` (the ERP's answer, `packages/contracts/src/storefront-admin.ts`), read
only for now. The ERP uses it from 29b to hide editors.

### 7.5 The shop: dispatchers

`apps/shop/src/designs/types.ts` (new): the props of each page a design may draw. They are the props today's pages
already build, given a name:

```ts
import type { PublicShop, ShopCategory, ShopHome, ShopListingQuery } from '@omnivo/contracts';

import type { ShopLocale } from '../lib/locale';

export interface LayoutProps {
  shop: PublicShop;
  locale: ShopLocale;
  title: string;
  description?: string;
  search?: string | null;
  categories: ShopCategory[];
  currentList?: string | null;
}

export interface HomePageProps {
  shop: PublicShop;
  locale: ShopLocale;
  categories: ShopCategory[];
  home: ShopHome;
  query: ShopListingQuery;
}
// ListPageProps, ProductPageProps, ... the same way, one per dispatcher
```

(`ShopListingQuery` is the type `readListingQuery()` in `src/lib/listing-query.ts` returns; import it from where
that file does.)

A page has two parts a design may draw: the **frame** (header, footer, drawers) and the **body** (what is inside
`<main>`). The frame's dispatcher is `src/layouts/ShopLayout.astro` (every page already imports it), and each body has
its own: `src/designs/HomeBody.astro`, `ListBody.astro` (categories, `/c/all`, search) and `ProductBody.astro`. A page
then reads like this, so the frame and the body can come from different designs:

```astro
<ShopLayout shop={shop} locale={locale} title={...} categories={categories}>
  <HomeBody shop={shop} locale={locale} categories={categories} home={home} query={query} />
</ShopLayout>
```

`apps/shop/src/designs/HomeBody.astro`, the pattern for every dispatcher:

```astro
---
import type { ShopDesignId } from '@omnivo/contracts';

import ClassicHomeBody from '../components/pages/ClassicHomeBody.astro';
import type { HomeBodyProps } from './types';

type Props = HomeBodyProps;

// One case per design that draws its own home page. The `never` line makes the type check fail
// when a design is added to SHOP_DESIGN_IDS and this switch is not told about it
function bodyFor(id: ShopDesignId) {
  switch (id) {
    case 'classic':
      return ClassicHomeBody;
    default: {
      const missing: never = id;
      return missing;
    }
  }
}

const Body = bodyFor(Astro.props.shop.design.id);
---

<Body {...Astro.props} />
```

Why this shape:

- Astro cannot import a component by a string at run time, so each dispatcher imports every design's page and picks
  one. Each design's page declares `type Props = HomePageProps`, so the page's own side is type-checked; the call
  `<Page {...Astro.props} />` passes exactly that type.
- The `never` check is the reason for the `switch`: a map object would silently return `undefined` for a missing
  design.
- Styles: Astro includes the styles of every component the page imports, rendered or not. So a Classic shop also
  downloads Bento's CSS file. It is a few KB, and every rule in it is scoped to `[data-design='bento']`, so it never
  applies to Classic (section 9.1). Fonts load only when a rule that uses them matches, so Classic never downloads
  Bento's fonts.

What moved, unchanged, into Classic components:

- `src/pages/index.astro`'s markup → `src/components/pages/ClassicHomeBody.astro`.
- `src/pages/p/[slug].astro`'s markup → `src/components/pages/ClassicProductBody.astro`. The "Place Order" script
  stays in the page: it is behavior every design shares (`[data-place-order]`), not a look.
- `src/layouts/ShopLayout.astro`'s markup → `src/components/layout/ClassicLayout.astro`. The add-to-cart listener
  moved with it; a new design's layout must have its own listener (or share a module), or its buttons do nothing.
- The list pages already drew `ListingView`, so `ListBody` picks `ListingView` for Classic and nothing moved.

The data loading stays in the page files, so routes, redirects and headers are written once. Every other page (the
checkout, tracking, text pages, 404) only imports `ShopLayout`, so it gets the design's frame without being touched.

Classic's `<html>` now has `data-design="classic"`, and every design's layout sets its own id there. Classic's CSS
ignores it; other designs scope their tokens with it. An attribute changes nothing on screen (the Classic guard
below confirmed it).

`src/designs/types.ts` holds the props of each part (`LayoutProps`, `HomeBodyProps`, `ListBodyProps`,
`ProductBodyProps`). `ListBodyProps` has `shop` though Classic's `ListingView` does not use it: the dispatcher needs
the design id, and a later design may need the shop's colors or name.

### 7.6 The mock per design

`apps/shop/src/data/mock/shop.ts`: the mock shop reads its design from the server's environment, so e2e tests can run
one server per design:

```ts
// Step 29a: SHOP_MOCK_DESIGN picks the mock shop's design ('classic' when not set). Only the mock
// reads it; a real shop's design comes from the API
design: { id: mockDesign() },
```

As built, the mock shop itself says `design: { id: 'classic' }`, and `withMockDesign(source, SHOP_MOCK_DESIGN)` in
`src/data/mock/mock-source.ts` wraps the mock source once, in `src/data/source.ts`, so its `shop()` answers the
design the server was started with. `SHOP_MOCK_DESIGN` is declared in `astro.config.ts` (server, secret, optional,
like the other `SHOP_*` settings: read when the server starts, never built into the image). An unknown value is
Classic (`shopDesignIdOf`), as the API reads one.

### 7.7 The Classic guard

`apps/shop/e2e/classic-guard.guard.ts` with its own config `e2e/playwright.guard.config.ts` (the e2e config's server,
widths and port, with `testMatch: '*.guard.ts'` and no retries) and the script `test:guard`. Its file name does not
end in `.e2e.ts`, so `test:e2e` and CI never run it. It takes full-page screenshots of nine pages (home, a category,
`/c/all` sorted, a search, a product, the checkout, `/track`, a text page, 404) at 1440px and 390px.

How it is used:

1. On a commit before the change: `pnpm --filter @omnivo/shop test:guard --update-snapshots`.
2. After the change: `pnpm --filter @omnivo/shop test:guard`. Any change on Classic is a bug in that change, unless
   it is planned and written in its guide.

The pictures live in `apps/shop/e2e/classic-guard.guard.ts-snapshots/`, in `.gitignore`. Why: screenshots differ
between macOS, Windows and Linux font rendering, so pictures from one machine always fail on another. The guard is a
tool for the person building the step, on one machine. The CI guard is the existing e2e suite, which runs on Classic
unchanged.

Two details found while building it:

- Card photos below the fold are `loading="lazy"`, and a full-page screenshot that scrolls past them caught them half
  decoded. The test now makes every photo eager and waits for `decode()` before the picture.
- Even so, Chromium scales a downsized photo a little differently from run to run: the same commit compared with its
  own pictures differed by 27–36 pixels inside one or two photos. So `maxDiffPixels: 100`. A real change (a card, a
  gap or a word moved by 1px) changes thousands of pixels, so this hides nothing.

**29a's own check:** the pictures were taken on `d9fe8b1` (the commit before 29a, in a separate git worktree), and
29a's code then passed all 18 three times in a row.

### 7.8 29a tests and done

- Unit: `packages/contracts/src/storefront-designs.spec.ts`: every id matches `SHOP_DESIGN_ID_PATTERN`;
  `designHas('classic', …)` is false for every feature; `shopDesignIdOf` reads an unknown id as Classic;
  `publicShopSchema` reads a missing design and an unknown id as Classic; badges drop an unknown value, keep the
  rest in order, and still refuse a value that is not a list; the ERP settings answer reads an unknown design as
  Classic. `storefront.spec.ts`'s public shop fixture now has `design`, because `toEqual` compares the parsed answer.
- API: `public-storefront.int.spec.ts`: the shop answer has `design: { id: 'classic' }`; a row set to `'aurora'`
  (with the test's superuser connection) answers Classic and is put back. `storefront-admin.int.spec.ts`: a new
  shop's settings answer `design: 'classic'`. (Integration tests need Docker, so they run in CI.)
- ERP mocks: `apps/app/src/mocks/storefront-data.ts` and `storefront-seed.ts` give the mock shop `design:
  'classic'`, because `StorefrontSettings` now has the field.
- `openapi.json` regenerated: the shop answer and the settings answer gained `design`; nothing else changed.
- Shop: all existing e2e tests pass with no change (49 passed; one timing test about the phone code's expiry was
  flaky once and then passed 6 times in a row). The Classic guard passes (above).
- `pnpm typecheck` for contracts, db, api, app and shop; contracts (797), shop (274) and api (321) unit tests;
  Prettier on every changed file; eslint on the changed `.ts` files.

**Migration:** `packages/db/migrations/0098_storefront-design.sql`, made by `drizzle-kit generate` (it needs only the
schema, not a database). Its SQL is exactly one `ADD COLUMN "design" text DEFAULT 'classic' NOT NULL` and one
`ADD CONSTRAINT ... CHECK (design ~ '^[a-z][a-z0-9-]{1,30}$')`. The check's pattern comes from the contract's
`SHOP_DESIGN_ID_PATTERN.source`, so the two can never disagree.

---

## 8. Sub-step 29b: shared data

Every item here is shared data: any design may use it. Each is invisible to a Classic shop.

### 8.0 How 29b is built (plan of 2026-12-04)

29b is too big for one pull request. It is built in seven parts, in this order. Each part passes the type check on
its own, and none of them changes how Classic looks.

| Part | What | Why here |
| --- | --- | --- |
| 29b.0 | Take the Classic guard's pictures | They must show the code before any 29b change |
| 29b.1 | DB: the schema, `0099` (generated) and `0100` (rules, written by hand) | Everything else reads these columns |
| 29b.2 | Contracts: the new fields, each with a default (8.1–8.8) | The API, the ERP and the shop all import them |
| 29b.3 | Public API, the simple parts: second name, icon and tint, the badge filter, tiles, spotlight, subtitle, design settings | |
| 29b.4 | Public API: `group=product` (8.1) | The riskiest SQL, so it gets its own pull request |
| 29b.5 | ERP: admin routes and the editors behind `useDesignHas()` (8.9) | |
| 29b.6 | Shop: the `badge=` query, `group=product` when the design asks for it, the canonical link, the i18n keys | |

#### To decide first: when does `'bento'` join the registry?

In 29b, Classic's `features` is `[]`, and `'bento'` joins `SHOP_DESIGN_IDS` only in 29c (section 9). So in 29b no
design uses any of the new features:

- every new ERP editor stays hidden (`useDesignHas()` always answers `false`);
- the shop never sends `group=product`;
- the ERP test "a Classic shop shows none of the new editors" passes, but no test shows that an editor works.

Two ways:

- **A (recommended):** add `'bento'` in 29b. It gets its registry entry (`availability: 'granted'`, its feature
  list, `limits: { tiles: 2 }`), and every dispatcher gets `case 'bento':`, which returns Classic's layout and bodies
  for now. Then the ERP mock (`apps/app/src/mocks/storefront-data.ts` with `design: 'bento'`) and the shop's
  `SHOP_MOCK_DESIGN=bento` can test every editor and the grouped answer in e2e. It is safe: no route writes
  `design` before 29e, so no real shop can become Bento. Section 4 already allows it: a page a design does not draw
  falls back to Classic's body. With A, the first line of section 9 ("Add `'bento'` to `SHOP_DESIGN_IDS`…") moves
  into 29b, and this guide is updated.
- **B:** keep the plan as written. The editors are built in 29b, but tested only in 29c, so a bug in them shows up
  later.

#### 29b.0: the Classic guard

Run this before any 29b change, on the machine that builds 29b (on a commit with no 29b code):

```sh
pnpm --filter @omnivo/shop test:guard --update-snapshots
```

Why first: once 29b.1 starts, the "before" pictures are gone. Why on the same machine: the pictures are in
`.gitignore`, and fonts draw differently on macOS, Windows and Linux (7.7). Pictures from a Windows machine always
fail on a Mac, so a Mac that builds 29b takes its own.

#### 29b.1: the DB

All of it is in `packages/db/src/schema/storefront.ts`.

**1. `storefrontCategories`**, after `position`:

```ts
    // Step 29b (alt_names): a second name under the name, for example in Bangla. NULL = none
    altName: text('alt_name'),
    // Step 29b (category_icons): keys from SHOP_CATEGORY_ICONS and SHOP_TINTS. No CHECK on the
    // lists (decision 7): the API refuses an unknown key on save, and a read maps it to null
    icon: text('icon'),
    tint: text('tint'),
```

and in its checks:

```ts
    check(
      'storefront_categories_alt_name_check',
      sql`char_length(${table.altName}) BETWEEN 1 AND 80`,
    ),
```

- `icon` and `tint` are plain `text`, not `text(..., { enum })` and not checked against the list. A key added to the
  list later then needs no migration, and a key removed later never makes an old row fail.
- `BETWEEN 1 AND 80`: an empty string is not a name (the contract says `.min(1)`), so the API saves "no second
  name" as `NULL`. On `NULL` the check is `NULL`, which a `CHECK` lets through.

**2. `storefrontListings`**, after `packSize`: the same `altName` column and the same check, named
`storefront_listings_alt_name_check`.

**3. `storefrontBanners`**: tiles (8.5) and the hero's additions (8.6).

- `kind`: `text('kind', { enum: ['hero', 'image', 'tile'] })`. Drizzle's `enum` here is only a TypeScript type, not a
  DB enum, so this changes no SQL.
- `desktopImage` and `phoneImage` lose `.notNull()`. The type becomes `StorefrontImage | null`, so the type check now
  stops at every place that reads a banner's pictures (run `pnpm typecheck`; it lists them). Narrow by `kind` there,
  never with `!`.
- New columns:

```ts
    // Step 29b (tiles): the tile's words on its background_color, 4.5:1 (contrastRatio)
    textColor: text('text_color'),
    // Step 29b: a tile's picture, and the hero's square picture in tile layouts. StorefrontImage
    tileImage: jsonb('tile_image').$type<StorefrontImage>(),
    // Step 29b (spotlight): a part of the hero's headline drawn in highlight_color (3:1 on the panel)
    headlineHighlight: text('headline_highlight'),
    highlightColor: text('highlight_color'),
```

- The two checks are written again for three kinds. Rename `storefront_banners_hero_check` to
  `storefront_banners_kind_check`, because it now covers all three:

```ts
    check(
      'storefront_banners_images_check',
      // IS NOT NULL is needed: jsonb_typeof(NULL) is NULL, and a CHECK lets NULL through, so a hero
      // with no picture would pass without it
      sql`(${table.kind} = 'tile' AND ${table.desktopImage} IS NULL AND ${table.phoneImage} IS NULL)
        OR (${table.kind} <> 'tile' AND ${table.desktopImage} IS NOT NULL AND ${table.phoneImage} IS NOT NULL
          AND jsonb_typeof(${table.desktopImage}) = 'object' AND jsonb_typeof(${table.phoneImage}) = 'object')`,
    ),
    check(
      'storefront_banners_tile_image_check',
      sql`${table.tileImage} IS NULL OR jsonb_typeof(${table.tileImage}) = 'object'`,
    ),
    check(
      'storefront_banners_kind_check',
      sql`(${table.kind} = 'hero'
            AND num_nonnulls(${table.headline}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}) = 6
            AND ${table.textColor} IS NULL
            AND (${table.headlineHighlight} IS NULL) = (${table.highlightColor} IS NULL))
        OR (${table.kind} = 'image'
            AND num_nonnulls(${table.headline}, ${table.line}, ${table.eyebrow}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}, ${table.textColor}, ${table.tileImage}, ${table.headlineHighlight}, ${table.highlightColor}) = 0)
        OR (${table.kind} = 'tile'
            AND num_nonnulls(${table.headline}, ${table.backgroundColor}, ${table.textColor}) = 3
            AND num_nonnulls(${table.line}, ${table.buttonLabel}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}, ${table.headlineHighlight}, ${table.highlightColor}) = 0)`,
    ),
```

  Why each case is written this way:
  - Each case lists exactly what its kind has and what it must not have, like the old check (a stray value on the
    wrong kind would never show, and the ERP form would offer to edit it).
  - The hero keeps its six required fields. It may have the new `tile_image`, `headline_highlight` and
    `highlight_color`, but not `text_color` (that is a tile's).
  - `headline_highlight` and `highlight_color` come together: a highlight with no color cannot be drawn. (8.6 does
    not say this; it is added here. The API also checks that the highlight is a part of the headline: a `CHECK` could
    do `strpos`, but the API gives a better error.)
  - A tile needs `headline`, `background_color` and `text_color`; `href` is already `NOT NULL` for every kind.
    `eyebrow` and `tile_image` are optional, so they are in neither list.
- Add `text_color` and `highlight_color` to `storefront_banners_colors_check` with `matches(..., HEX_PATTERN)`, like
  the other four.

**4. `storefrontCollections`**, after `title`:

```ts
    // Step 29b (collection_subtitles): a line under the title ("Most loved this week"). NULL = none
    subtitle: text('subtitle'),
```

and in its checks (the table has none yet, so it gets a checks function like the others):

```ts
    check('storefront_collections_subtitle_check', sql`char_length(${table.subtitle}) BETWEEN 1 AND 60`),
```

**5. `storefrontSettings`**:

```ts
    // Step 29b (spotlight): the listing a design shows large. Its FK, with ON DELETE SET NULL of
    // this one column, is in 0100: drizzle cannot write a column list after SET NULL
    spotlightListingId: uuid('spotlight_listing_id'),
    // "Best seller"; NULL = the design's own word
    spotlightEyebrow: text('spotlight_eyebrow'),
```

with a check `char_length(spotlight_eyebrow) BETWEEN 1 AND 30`.

**6. The new table `storefrontDesignSettings`** (8.8):

- `tenantId` (references `tenants.id`) and `design` (`text`, not null), and the primary key `(tenant_id, design)`.
  One row per shop and design: a shop that tries Bento and goes back to Classic keeps its Bento settings.
- `settings`: `jsonb('settings').$type<Record<string, unknown>>().notNull().default({})`. `unknown`, not a design's
  type: the row may hold a shape an older or newer version wrote, and only the design's Zod schema may say what it
  is.
- `createdAt`, `updatedAt`, `updatedBy` and `version` from `baseColumns()`, as on the other tables (`version` is for
  the save's version check). No `id`: the key is the pair.
- Checks: `design ~ SHOP_DESIGN_ID_PATTERN.source` (as in 0098, so the two patterns can never differ) and
  `jsonb_typeof(settings) = 'object'`.

**Generate:** `pnpm db:generate`, name it `0099_storefront-design-data.sql`, and read the SQL. Then:

- Move the banner checks out of 0099: cut its `DROP CONSTRAINT` and `ADD CONSTRAINT` lines for
  `storefront_banners_images_check`, `storefront_banners_hero_check` and `storefront_banners_kind_check` and write
  them in 0100 (below). Drizzle's snapshot already knows the new checks, so the next `generate` does not write them
  again. If 0099 has no `DROP` for a changed check, drizzle did not see the change: check the names in the schema.
- Everything else in 0099 must be `ADD COLUMN` (nullable, or with a default), `ALTER COLUMN ... DROP NOT NULL`,
  `ADD CONSTRAINT ... CHECK` on the new columns, and the new table. Nothing is dropped except the two old checks.

**The rules migration:** `pnpm --filter @omnivo/db generate --custom --name=storefront-design-data-rules` makes an
empty `0100_storefront-design-data-rules.sql`. What goes in it:

```sql
-- 1) The banner checks for three kinds (29b.1). NOT VALID then VALIDATE: the check of the existing
--    rows is a separate step. The table is small (a few rows per shop), so this is about habit, not time
ALTER TABLE storefront_banners DROP CONSTRAINT storefront_banners_images_check;
ALTER TABLE storefront_banners DROP CONSTRAINT storefront_banners_hero_check;
ALTER TABLE storefront_banners ADD CONSTRAINT storefront_banners_images_check CHECK (...) NOT VALID;
ALTER TABLE storefront_banners ADD CONSTRAINT storefront_banners_kind_check CHECK (...) NOT VALID;
ALTER TABLE storefront_banners VALIDATE CONSTRAINT storefront_banners_images_check;
ALTER TABLE storefront_banners VALIDATE CONSTRAINT storefront_banners_kind_check;

-- 2) The spotlight's listing. SET NULL (spotlight_listing_id): only this column. A plain SET NULL on a
--    two-column key would also set tenant_id to NULL (Postgres 15 and later; the servers run 17)
ALTER TABLE storefront_settings
  ADD CONSTRAINT storefront_settings_spotlight_fk
  FOREIGN KEY (tenant_id, spotlight_listing_id)
  REFERENCES storefront_listings (tenant_id, id)
  ON DELETE SET NULL (spotlight_listing_id);

-- 3) The shop's search also looks in the second names, like 0064's index on lower(name)
CREATE INDEX storefront_listings_alt_name_trgm_idx
  ON storefront_listings USING gin (lower(alt_name) gin_trgm_ops);
CREATE INDEX storefront_categories_alt_name_trgm_idx
  ON storefront_categories USING gin (lower(alt_name) gin_trgm_ops);

-- 4) The design settings: tenant rules like every storefront table (0064, part 1)
ALTER TABLE storefront_design_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_design_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON storefront_design_settings
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- The public shop reads the settings of its design, only while the shop is launched (0064, part 5).
-- omnivo_shop is a member of omnivo_public (0071), so it needs nothing more. omnivo_app gets
-- SELECT, INSERT, UPDATE, DELETE from the default privileges (infra/docker/postgres/init/01-roles.sql)
GRANT SELECT ON storefront_design_settings TO omnivo_public;
CREATE POLICY storefront_public_launched ON storefront_design_settings
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (EXISTS (SELECT 1 FROM storefront_settings s WHERE s.tenant_id = storefront_design_settings.tenant_id));
```

Notes on it:

- The `CHECK (...)` bodies are the same SQL as the schema's checks. Copy them from the `ADD CONSTRAINT` lines you cut
  out of 0099, so the schema and the DB say the same thing.
- The spotlight FK is not in the drizzle schema, so drizzle's snapshot does not know it, and a later `generate` never
  drops it. The comment on the column says where it is.
- No index is needed for the FK: when a listing is deleted, Postgres looks for `storefront_settings` rows by
  `(tenant_id, spotlight_listing_id)`, and the table has one row per workspace, found by `tenant_id`.
- The `omnivo_public` policy hides the settings of a shop that is not launched. 29e's preview opens an unlaunched shop,
  so 29e must change this policy (or read the preview another way). Note it there; nothing to do now.

**Why it is safe on production:** every new column is nullable or has a default, and no tile row exists until the
new API writes one. The old API does not select the new columns. The new checks still require both pictures on a
`hero` and an `image` row, which is what the old API reads. So the old code keeps working while the migration runs.

**Nothing is removed** in 29b.1 except the two old checks, which are replaced in the same migration run.

**Done when:** `pnpm db:migrate` runs on a fresh DB and on a DB with 0098; `pnpm typecheck` passes for db, api, app
and shop (after narrowing the banner pictures); `pnpm format` prints no `warn` line.

### 8.1 Variant chips (`variant_chips`)

**What:** a card shows one product with its sizes as chips ("250 g", "500 g", "1 kg"), each with its own price,
stock and sale. Picking a chip changes the price and what "Add" puts in the cart.

**Data:** nothing new in the DB. Today a listing is one variant, and the sizes of one product are already several
listings with the same `product_id` (`storefront_listings_product_idx`). A chip is a sibling listing.

**Contract** (`packages/contracts/src/storefront.ts`):

```ts
// Step 29b: one size of a product on a grouped card. It is a listing (its own id, page and price),
// so the cart, the quote and the order never learn about groups
export const shopListingOptionSchema = z.object({
  listingId: z.string().min(1),
  slug: z.string().min(1),
  // The listing's pack size, else its variant's option values ("Red / XL"); never empty
  label: z.string().min(1),
  price: shopMoneySchema,
  compareAtPrice: shopMoneySchema.nullable(),
  discount: shopDiscountSchema.nullable(),
  inStock: z.boolean(),
});

// in shopListingSchema:
  // The product's published listings in the variants' order, this one included. [] when the
  // product has one listing, or the request did not ask for groups
  options: z.array(shopListingOptionSchema).max(8).default([]),
```

**API:**

- The list routes (`/public/v1/home`, the listings route, search) take an optional query `group=product`. Without it
  the answer is today's answer, byte for byte, with `options: []`. With it:
  - Filters (category, price, offer, stock, badge, search) apply to listings first. A product appears if any of its
    listings matches.
  - One card per product. Its listing (the "face") is, among the matching listings: in stock before out of stock,
    then on sale before not, then the lowest variant `position`. Example: a price filter of ৳100–৳500 on a honey
    sold at ৳650 (1 kg) and ৳340 (500 g) shows the 500 g card.
  - Sorting and the cursor use the face's values, so "Price: low to high" sorts by what the card shows.
  - `options` lists every published sibling (also ones that do not match the filter, so the shopper can still pick
    1 kg), at most 8, in variant `position` order.
  - SQL: a CTE that ranks the matching listings per product with `row_number() OVER (PARTITION BY product_id ORDER
    BY ...)`, keeps rank 1, then the existing sort, cursor and limit; then one query for the page's siblings
    (`WHERE product_id = ANY($ids)`). Two queries, not one per card.
- A collection keeps the listings the tenant picked. With `group=product`, a second listing of a product already in
  the row is dropped, and each card gets its `options`.
- The product page answer always has `options` (it is one product), so the page can draw chips as links to the
  siblings' pages.

**Shop:** a design that uses the feature sends `group=product` (the dispatcher knows the design, so the page's loader
asks `designHas(shop.design.id, 'variant_chips')`). Classic never sends it.

**Canonical (decision 2):** each size keeps its own page; with `variant_chips` the product page adds
`<link rel="canonical">` to the product's first published listing.

Why not a new "product listing" table: the cart, the quote, stock holds, order lines and couriers all work on a
listing id. Grouping only in the read answer keeps all of that untouched, and the pending "Sell a pack in the shop"
item can later add packs as more chips.

### 8.2 Second name (`alt_names`)

- `storefront_listings.alt_name text NULL` and `storefront_categories.alt_name text NULL`, at most 80 characters
  (checked by the ERP's Zod schema and a `CHECK (char_length(alt_name) <= 80)`).
- Contract: `altName: z.string().min(1).nullable().default(null)` on listings, products and categories.
- Search also looks in `lower(alt_name)`: a trigram index in the rules migration, like 0064's on `name`.
- ERP: "Second name" on the listing editor's Basics card and in the category dialog, hint "Shown under the name,
  for example in Bangla". Shown only with `alt_names`.

### 8.3 Category icon and tint (`category_icons`)

- `storefront_categories.icon text NULL` and `tint text NULL`.
- `packages/contracts/src/storefront-designs.ts`:
  - `SHOP_CATEGORY_ICONS`: a fixed list of keys (`honey`, `oil`, `rice`, `spice`, `tea`, `nut`, `fruit`, `milk`,
    `bakery`, `meat`, `fish`, `baby`, `beauty`, `medicine`, `cleaning`, `phone`, `clothes`, `shoes`, `books`, `toys`,
    `gifts`, `leaf`, `jar`, `bottle`, `sack`, `all`). Each shop design maps a key to a HugeIcons icon
    (`apps/shop/src/designs/bento/category-icons.ts`). Keys, not icon names, in the DB: icon names change between
    HugeIcons versions.
  - `SHOP_TINTS`: `green`, `honey`, `amber`, `clay`, `olive`, `date`, `spice`, `mint`, `walnut`. The colors are in
    each design's tokens, never in the DB.
- No DB `CHECK` on the lists (decision 7). The API refuses an unknown key on save; a read maps an unknown key to
  `null`.
- Contract (categories): `icon: z.enum(SHOP_CATEGORY_ICONS).nullable().catch(null).default(null)`, the same for
  `tint`.
- A category without a tint gets one from the list by its position, so a shop that never sets them still looks
  finished.
- ERP: the category dialog gets "Icon" (a select of the keys with their icons drawn by the app's own HugeIcons) and
  "Color" (swatches). Only with `category_icons`.

### 8.4 New badges (`extra_badges`)

- `SHOP_BADGES` becomes `['most_picked', 'new', 'buy_one_get_one', 'organic', 'seasonal']`. Safe because of 29a's
  tolerant parse.
- Classic's badge component (`src/components/ListingMarks.astro:50`) draws a badge with
  ``t(`shop.card.badge.${rightBadge}`)``, so the two new values need the keys `shop.card.badge.organic` and
  `shop.card.badge.seasonal` in `packages/i18n/src/locales/shop/en.ts` and `bn.ts`, or the type check fails. No
  Classic markup changes. A Classic shop never shows them anyway, because the listing editor offers them only with
  `extra_badges`.
- Listing query: `badge=<one of SHOP_BADGES>`, in `src/lib/listing-query.ts` and the API's listings route, so a
  design can show "Organic" and "Seasonal" filter chips. An unknown value is ignored, like an unknown sort.
- Filter chip words: `shop.filters.organic`, `shop.filters.seasonal` in the same two files.

### 8.5 Tiles (`tiles`)

A tile is a small bento block: an eyebrow, a headline, a background color, a text color, an optional picture and a
link (Option C's "Honey week" and "Organic staples").

- `storefront_banners.kind` gets the value `'tile'`. New columns: `text_color text NULL`, `tile_image jsonb NULL`.
- `desktop_image` and `phone_image` become nullable, and the kind check is rewritten:
  - `hero`: both images, plus the six fields, as today.
  - `image`: both images, none of the words, as today.
  - `tile`: no desktop or phone image; `headline`, `background_color`, `text_color` and `href` required; `eyebrow`
    and `tile_image` optional.
  Write the new check in the rules migration as `DROP CONSTRAINT` then `ADD CONSTRAINT ... NOT VALID` then
  `VALIDATE CONSTRAINT`, so the check of existing rows does not lock the table.
- Old code during the deploy: no tile row exists until the new API writes one, and the new check still requires both
  images on `hero` and `image` rows, so the old API's reads (which expect the images) stay correct.
- Contrast: `text_color` on `background_color` at least 4.5:1, with the one `contrastRatio()` in
  `@omnivo/contracts`, in the form and again in the API.
- Contract: `shopHomeSchema` gets `tiles: z.array(shopTileSchema).max(4).default([])`. Tiles are never in
  `blocks`, so Classic's block list is unchanged.
- A design draws at most `SHOP_DESIGNS[id].limits.tiles` (Bento: 2). The ERP allows up to 4 so a later design can draw
  more, and says which ones the current design shows.
- ERP: a "Tiles" card on Shop appearance, like the picture banners (a dialog: eyebrow, headline, two color boxes
  with the contrast list, picture box, Links to). Only with `tiles`.

### 8.6 Spotlight and hero additions (`spotlight`)

- `storefront_settings.spotlight_listing_id uuid NULL` with a foreign key to the listing
  `ON DELETE SET NULL (spotlight_listing_id)` (the column list matters: a composite key's plain `SET NULL` would also
  null `tenant_id`), and `spotlight_eyebrow text NULL` (at most 30, "Best seller").
- The hero gets `headline_highlight text NULL` (a part of the headline drawn in the highlight color; the API checks
  it is a substring of the headline), `highlight_color text NULL` (3:1 on the panel: large text) and uses
  `tile_image` (from 8.5) as its square picture in tile layouts. Classic ignores all three.
- Contract: `shopHomeSchema.spotlight: { eyebrow, listing } | null` (default `null`); a spotlight whose listing is a
  draft or out of the shop is `null`, so the design draws its fallback (Bento: the first listing of the first
  collection).

### 8.7 Collection subtitle (`collection_subtitles`)

`storefront_collections.subtitle text NULL`, at most 60 ("Most loved this week"). Contract default `null`. ERP: a
box under the title on the collection page, only with the feature.

### 8.8 Design settings

New table `storefront_design_settings`:

| Column | Type | Note |
| --- | --- | --- |
| `tenant_id` | uuid | RLS, part of the key |
| `design` | text | the id's pattern check, part of the key |
| `settings` | jsonb | `'{}'` by default, `jsonb_typeof = 'object'` |
| `created_at`, `updated_at`, `updated_by`, `version` | | the base columns |

Rules migration: RLS by tenant like the other storefront tables; `omnivo_app` all; `omnivo_public` `SELECT`.

- Writing: `PUT /storefront/design-settings/:design` (`storefront.manage`) parses the body with
  `SHOP_DESIGNS[design].settings` and saves it with the version check.
- Reading: the public shop answer includes the settings of the shop's design, parsed with
  `settings.catch(defaults)`, so a settings shape changed by a later version never breaks a shop.
- `publicShopSchema.design` becomes a discriminated union on `id`, one member per design with its settings type, so
  Bento's components get typed settings without a cast.
- Rule: settings never hold a row's id. A reference needs a foreign key (like the spotlight), so it gets a column.

Bento's settings (added to the registry in 29c):

```ts
export const SHOP_PROMISE_ICONS = ['origin', 'delivery', 'payment', 'returns', 'quality', 'support'] as const;

export const bentoSettingsSchema = z.object({
  // The four cards above the footer. [] = the shop's own facts (zones, free delivery, payment,
  // tracking), so a new shop never shows empty cards
  promises: z
    .array(
      z.object({
        icon: z.enum(SHOP_PROMISE_ICONS),
        title: z.string().trim().min(1).max(40),
        line: z.string().trim().max(90),
      }),
    )
    .max(4)
    .default([]),
});
```

### 8.9 The ERP: editors by feature

`apps/app/src/lib/storefront-design.ts` (new): `useShopDesign()` reads `design` from the settings query the
Storefront pages already make, and `useDesignHas(feature)` returns `designHas(design, feature)`. Every new editor in
8.1–8.8 is wrapped in it. While the design is not known yet (loading), the hook answers `false`, so nothing flashes
in and out for a Classic shop.

### 8.10 29b migrations and tests

- `0099_storefront-design-data.sql` (generated) and `0100_storefront-design-data-rules.sql` (indexes, checks, RLS,
  grants). Both additive.
- Contract unit tests: each new default; tolerant enums; tile contrast; highlight must be a substring.
- API: grouped and ungrouped answers on the same data (ungrouped equals the 29a answer); the face rule; a filter that
  matches only one size; cursor paging over groups; spotlight with a draft listing; tiles never in `blocks`;
  `storefront.tenant-leak.int.spec.ts` covers the new table and the spotlight.
- ERP e2e (mock): a Classic shop shows none of the new editors.
- The Classic guard passes; the shop e2e suite passes unchanged.

---

## 9. Sub-step 29c: the Bento design in the shop

Add `'bento'` to `SHOP_DESIGN_IDS`, its registry entry, and every dispatcher's `switch` (the type check lists the
ones you missed):

```ts
  bento: {
    // Decision 1: Sunan Mart's for now; 'public' later lets every shop pick it
    availability: 'granted',
    features: [
      'variant_chips', 'alt_names', 'category_icons', 'extra_badges', 'tiles', 'spotlight',
      'collection_subtitles', 'online_channels', 'delivery_slots', 'language_switch', 'wishlist',
    ],
    settings: bentoSettingsSchema,
    limits: { tiles: 2 },
  },
```

The look is specified in CLAUDE.md → "Bento design". The reference is Option C on the design canvas, and the
version adapted to Omnivo's data is `https://claude.ai/artifact/2kwzxhmYAeLZcWnE6PXcpG`.

### 9.1 Tokens

`apps/shop/src/designs/bento/bento.css`, imported by Bento's `Layout.astro`:

```css
/* Step 29c: every Bento rule is inside this scope, so the file can load on a Classic page and
   change nothing there */
:root[data-design='bento'] {
  --canvas: #fbfcfa;
  --card: #ffffff;
  --soft: #f1f6f2;
  --rule: #e6eee8;
  --field: #e1eae3;
  --ink: #0f2419;
  --body: #3e5246;
  --muted: #566a5e;
  --sale: #b4430c;
  /* --brand and --accent still come from the tenant, on <html style> */
  font-family: 'Outfit Variable', 'Hind Siliguri', 'Segoe UI', system-ui, sans-serif;
}
```

Why it reuses Classic's variable names (`--canvas`, `--card`, `--rule`, `--muted`): the shop's Tailwind utilities
(`bg-canvas`, `border-rule`, `text-muted`) read these variables, so a Classic component that Bento reuses (the order
timeline, the tracking view, the empty state) takes Bento's colors with no change to its file. Names Classic does not
have (`--ink`, `--soft`, `--sale`, the tints) are added to `shop.css`'s `@theme inline` so Bento's components can use
utilities for them.

Fonts are self-hosted (`@fontsource-variable/outfit`, `@fontsource/hind-siliguri` weights 500 and 600,
`@fontsource/caveat` weight 700), imported in `bento.css` only. The shop's service and build already serve
`woff2`; check that the shop's CSP (if any) allows them, and that `pnpm --filter @omnivo/shop build` copies them.

### 9.2 Components

| Component | Reads | Notes |
| --- | --- | --- |
| `Layout.astro` | shop, locale, categories | `data-design="bento"`, header, footer, `CartBar`, `CartDrawer`, category drawer (Classic's, restyled by tokens) |
| `Header.astro` | shop, zones, languages | Logo, search, delivery area button (29d), language button (29d), saved-items button (29d), no account button (Pending work) |
| `CategoryRail.astro` | categories | Top categories as chips with icon and tint, alt name after the name, a menu for children |
| `BentoGrid.astro` | home.hero, home.spotlight, home.tiles, first collection | 4 × 2 grid: hero tile (2 × 2), spotlight (1 × 2), two tiles. Missing parts: no hero = spotlight and tiles widen; no tiles = the spotlight takes the row |
| `ProductCard.astro` | listing with options | Tinted image box (the top category's tint), ribbon, badges, wishlist heart, name, alt name, chips, price, Add or stepper |
| `Home.astro` | HomePageProps | Rail, bento grid, blocks (collections as rows with subtitle, picture banners), "Shop everything" grid with filter chips and Load More, promise strip |
| `ListPage.astro` | the list | Rail, title, filters (All, Offer, Organic, Seasonal, In stock, Sort), grid, Load More |
| `ProductPage.astro` | product, related | Gallery on the tint, name, alt name, chips as links to the siblings, price, Add or stepper, stock, SKU, hotline, description sections, related row |
| `CartBar.astro` | cart, checkout settings | Fixed bottom bar once the cart has a line: count, subtotal, free-delivery progress, Checkout |
| `CartDrawer.astro` | quote | Opened by the bar's basket button; Classic's logic (`src/lib/quote.ts`) with Bento markup |
| `Sheet.astro` | children | The white 28px-radius card of every flow page (checkout, verify, paid, order, track, text pages, 404) |
| `PromiseStrip.astro` | design settings, checkout settings | Four cards; with no settings, the shop's own facts |
| `checkout/BentoCheckoutForm.tsx` | the checkout island's hooks | Same hooks as Classic (`islands/checkout/hooks.ts`, `checkout.ts`, `api.ts`); only the markup differs |

The inline stepper on a card: `src/lib/cart.ts` gets `setQuantity(listingId, quantity)` (0 removes the line) next to
`addLine`. The card's script is one listener in Bento's layout (like Classic's add-to-cart listener in
`ShopLayout`), so no card carries its own script.

### 9.3 Pages a shopper sees in Bento

Option C draws only the home page and a checkout sheet. The other pages (list, product, cart drawer, verify, paid,
order, track, text pages, 404, no shop) are drawn in the same style. Draw them on the design canvas first and agree
on them before building them, as with "Storefront screens not in Figma".

### 9.4 What Bento keeps from Omnivo's rules, unlike Option C

- The checkout is a page (`/checkout`), not a modal on every page: a modal would load the checkout's React island on
  every page. It looks like Option C's sheet.
- Name, mobile number, address, the delivery area and the terms box stay required, and Cash on Delivery keeps the
  phone code. "We'll call to confirm" is not used: the code is what stops fake orders.
- Photos, not drawings: the photo sits on the category's tint with `mix-blend-mode: multiply`, as Classic does on
  `canvas`.
- HugeIcons Stroke Rounded for every icon. No emoji.
- Text contrast at least 4.5:1. Option C's struck-out price `#6B7C71` is 4.4:1, so it uses `--muted` (`#566A5E`).

### 9.5 29c tests

- A second Playwright project `bento` in `apps/shop/e2e/playwright.config.ts`: the same built server started with
  `SHOP_MOCK_DESIGN=bento` on port 4332. Bento's own tests in `apps/shop/e2e/bento/`: chips change the price and
  what is added; stepper; cart bar progress; filters by badge; the bento grid with and without hero, spotlight and
  tiles; checkout to phone code to confirmed; no sideways scroll at 390px.
- CI: one more step, `pnpm --filter @omnivo/shop test:e2e --project bento`.
- The Classic project and the Classic guard pass.

---

## 10. Sub-step 29d: checkout and shopper extras

Each item is a shop setting that is off by default, so a Classic shop's checkout is unchanged.

### 10.1 bKash, Nagad and card buttons (`online_channels`)

- `SHOP_ONLINE_CHANNELS = ['bkash', 'nagad', 'card'] as const` in `storefront.ts`.
- `storefront_settings.online_channels text[] NOT NULL DEFAULT '{}'`. Empty = today's one "Pay online" choice.
- `shopCheckoutSettingsSchema.onlineChannels: z.array(z.enum(SHOP_ONLINE_CHANNELS)).default([])`.
- `shopOrderRequestSchema.onlineChannel: z.enum(SHOP_ONLINE_CHANNELS).optional()`. The API refuses it with
  `paymentMethod: 'cod'`, and refuses a channel the shop does not offer.
- `storefront_payments.channel text NULL`. A retry (`/checkout/paid` → Try again) keeps the channel.
- `apps/api/src/payments/sslcommerz-gateway.ts`: the session request sends SSLCommerz's `multi_card_name` with the
  gateway code of the channel, so the payment page opens on bKash or Nagad. **Confirm the exact codes on the
  SSLCommerz sandbox before writing them down**; the fake gateway shows the channel on its test page.
- ERP Shop settings, Payment card: under "Pay online", a checkbox group "Show as separate buttons": bKash, Nagad,
  Card. Only with `online_channels`.
- Bento's checkout: Cash on Delivery, then one button per channel. With no channels, one "Pay online".

### 10.2 Delivery time slots (`delivery_slots`)

- `storefront_settings.delivery_slots jsonb NOT NULL DEFAULT '[]'` (at most 8) and
  `slot_days smallint NOT NULL DEFAULT 2` (today and tomorrow):

```ts
export const shopDeliverySlotSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  from: z.string().regex(/^([01]\d|2[0-3]):00$/), // whole hours, in the shop's time zone
  to: z.string().regex(/^([01]\d|2[0-3]):00$/),
  zoneIds: z.array(zoneIdSchema).min(1), // the zones it is offered for
  cutoffMinutes: z.number().int().min(0).max(720), // how long before `from` it closes
});
```

- The checkout settings answer lists the open choices for the next `slot_days` days, worked out by the API in the
  shop's time zone ("Today, 6 – 8 pm", "Tomorrow, 10 am – 12 pm"), so the shop does no time-zone math.
- `shopOrderRequestSchema.deliverySlot: z.object({ date: isoDate, slotId }).optional()`. Required when the chosen zone
  has slots. The API checks it again inside the order's transaction (a slot can close while the shopper types).
- `storefront_orders.delivery_slot_date date NULL`, `delivery_slot_label text NULL`. The label is copied, so a slot
  changed later does not change old orders.
- Shown on: the ERP's shop order page (Deliver to card), the Packed dialog's line, the parcel label, the courier CSV's
  Note, the Steadfast booking's `note`, the confirmation SMS, the order details and tracking pages.
- Couriers do not promise slots. The ERP's slot editor says so: slots are for zones the shop delivers itself.
- A slot may have a `capacity` (decision 3): `capacity: z.number().int().min(1).max(500).nullable()`, counted
  inside the order's transaction under an advisory lock per shop, date and slot; a full slot answers `shop_slot_full`.
- An online order whose payment arrives after its slot closed keeps the slot, shown in `warn` on the ERP order page.

### 10.3 Language switch (`language_switch`)

- `storefront_settings.second_language_on boolean NOT NULL DEFAULT false`. The other language is the one that is not
  `language`.
- The shop reads a cookie `omnivo_shop_lang` (set by the header's language button, `SameSite=Lax`, one year). The
  shop's words already exist in both languages (`@omnivo/i18n/shop`). Product and category names stay as typed;
  Bento shows `altName` beside them.
- Caching (decision 4): the shop server's answer cache holds API answers, which are the same in both languages, and
  the shop's HTML is cached nowhere, so a cookie is safe. If a Cloudflare Cache Rule is ever added for shop hosts, the
  language must move into the URL (`/bn/...`) first.

### 10.4 Wishlist on the device (`wishlist`)

- `apps/shop/src/lib/saved.ts`: listing ids in `localStorage` (`omnivo.shop.saved`, at most 50), the same style of
  hand-written guard as `cart.ts` (no Zod in the browser).
- `/saved`: a page whose script posts the ids to the shop's own `/api/listings/lookup`, which calls a new public read
  route `POST /public/v1/listings/lookup` (`{ ids: string[] }`, at most 50, read-only in `ShopDb.read`; published
  listings only, in the order asked, unknown ones left out so the script drops them).
- The heart has `aria-pressed` and the name ("Save Pure Cow Ghee").
- When the customer account (Pending work) is built, the device list is offered to the account at sign-in.

### 10.5 Delivery area button

The header's "Dhaka" button opens a small menu of the shop's zones. The choice is a cookie `omnivo_shop_zone`; the
checkout starts with it picked and the cart bar uses its charge. No API change.

### 10.6 29d tests

Contract unit tests for each schema and default; API integration tests (a channel with COD is refused; a closed slot
is refused inside the transaction; the label is copied; lookup leaves out drafts); the fake gateway receives the
channel; Bento e2e for each; Classic project unchanged.

---

## 11. Sub-step 29e: choosing a design

### 11.1 The Design card (ERP)

Shop appearance (`apps/app/src/routes/storefront-appearance.tsx`) gets a first card, "Design": the designs this shop
may use (public ones, plus granted ones) as selectable cards with a small picture of each, the current one marked,
and two actions: "Preview" (opens the shop in a new tab in that design) and "Use this design" (asks first: "Shoppers
see the Bento design within a minute. Your listings, categories and settings stay as they are.").

- `PUT /storefront/design` (`storefront.manage`, body `{ design, version }`): refuses an id not in
  `SHOP_DESIGN_IDS` (`storefront_design_unknown`) and a granted design without a grant
  (`storefront_design_not_granted`). It writes the column and `audit('storefront.design_changed', { from, to })`.
  Run `gating.spec.ts`: it is a settings change, not a route that starts work.
- The change shows within the shop's answer cache (30 seconds) plus the page's own cache.

### 11.2 Preview

- `POST /storefront/design/preview` (`storefront.manage`, `{ design }`) answers `{ url }`. The token is 128 random
  bits; only its hash is kept, in Redis, for 30 minutes, with the tenant and the design.
- The URL is the shop's `/?design-preview=<token>`. The shop's middleware posts the token to
  `POST /public/v1/design-preview` (a read route), and on success sets an httpOnly cookie for 30 minutes and
  redirects to the same page without the token (the token never stays in the address bar or a log).
- While the cookie is there, every shop request sends the token to the API in a header, the API answers with that
  design, the shop's answer cache is skipped, and the page is `Cache-Control: no-store` and `X-Robots-Tag: noindex`.
  A bar at the top says "Preview of Bento. Only you see this." with "Leave preview".
- An unlaunched shop can be previewed (browse only). Its checkout shows "This shop is not open yet", and the order
  routes still refuse it as today.

### 11.3 Granted designs

- New table `storefront_design_grants` (`tenant_id`, `design`, `granted_at`, `granted_by`), RLS by tenant, like
  `tenant_subscriptions`: `omnivo_app` `SELECT` only; `omnivo_platform` `SELECT, INSERT, DELETE`, through
  `PlatformDb`. A workspace can never grant itself a design.
- Until the console's Workspaces page (24d) exists: `staff design grant --workspace <slug> --design <id>`,
  `staff design revoke ...` and `staff design list --workspace <slug>` in the staff CLI. Each writes
  `platformAudit()`.
- Revoking a design a shop is using is refused ("Switch the shop to another design first"), so a shop never loses its
  look without its owner knowing.
- Later, if a design becomes a paid extra, it becomes a plan flag in `PLAN_FLAG_KEYS` instead, and the API checks it
  with `hasFeature()`. Not in this step.

### 11.4 29e tests

API: choosing each kind; refused unknown and not-granted; tenant-leak test for the grants table; preview token works
once per cookie, expires, and never opens another tenant's shop; staff CLI tests like `staff add`. ERP e2e: the card,
the question, the toast. Shop e2e: the preview bar and `no-store`.

---

## 12. Adding a design for another client

1. Draw it on the design canvas with the client. Mark each part as shared data (exists), a new shared feature, or a
   design setting.
2. A part that needs new data becomes a new shared feature (section 8 style): a column with a default, an ERP editor
   behind `designHas()`, a contract field with a default. Never a column named after a client or a design.
3. Add the id to `SHOP_DESIGN_IDS` and its registry entry (`availability: 'granted'` for a client's own design).
4. Make `apps/shop/src/designs/<id>/`: its CSS scoped to `[data-design='<id>']`, its `Layout.astro`, and only the
   pages that differ. Add its case to the dispatchers it draws.
5. Add its Playwright project and its tests. Run the Classic project and the Classic guard.
6. Add a section to CLAUDE.md with its tokens and components, like "Bento design".
7. Grant it to the client with the staff CLI, then the client chooses it after a preview.

A client never sends us HTML or CSS to paste into the shop. We build from their design.

## 13. Rollout

1. Each sub-step: PR to `dev` → CI → demo. Check on the demo: a Classic shop (the copied nirvorshop data) looks and
   works as before (home, category, product, cart, checkout with the phone code, tracking); then the new parts.
2. Merge to `main` only when the sub-step is done and the demo check passed. The migration runs on production during
   the deploy, with the old API still answering (all migrations here are additive).
3. After each production deploy: open nirvorshop's shop, add to cart, open the checkout (no order needed), open a
   tracking link. Look at the API's logs for `broke its contract`.
4. Sunan Mart: sign up, set the shop up, fill categories (icons, tints, second names), listings, tiles, spotlight and
   promises. After 29e: Preview, then Use this design (Bento), then Open the shop.

## 14. Decisions (2026-12-04)

1. **Bento is `granted`, to Sunan Mart only, for now.** Later it can become `public` by changing one word in the
   registry, with no migration. "The same layout in other colors" is already what every shop gets: `brand` and
   `accent` are per shop. If a later client wants more of Bento's colors changed (the page ground, the footer), those
   become Bento design settings with the contrast check, not a new design. A different layout is a new design
   (section 12).
2. **Each size keeps its own page** (today's addresses never change). With `variant_chips`, the product page adds
   `<link rel="canonical">` to the product's first published listing (lowest variant position), so search engines
   list one page per product. Classic adds nothing.
3. **Slots get an optional limit.** `capacity` on a slot (`null` = no limit) counts that date and slot's orders that
   are not cancelled or dropped, inside the order's transaction, under an advisory lock per shop, date and slot. A
   full slot leaves the choices; an order that loses the race gets `shop_slot_full` and picks another.
4. **The language is a cookie.** The shop's HTML pages send no `Cache-Control`, and there is no Cloudflare Cache Rule
   on shop hosts, so no shopper ever gets another's page. If a Cache Rule is ever added for shop hosts, the language
   must move into the address (`/bn/...`) first.
5. **Bento's other pages** (list, product, cart drawer, flow pages) are drawn on the design canvas and agreed before
   29c builds them.
6. **Sunan Mart has its own domain** (section 15). It stays in this repo and this shop app, with a granted design:
   a separate repo would copy the order flow, payments, couriers and the phone code, and every fix would have to be
   made twice. The ERP's Storefront screens work the same for every design.

## 15. Sub-step 29f: a shop on its own domain

Today a shop answers only at `<subdomain>.omnivosoft.com`. CLAUDE.md says a shop on a workspace's own domain needs
Cloudflare for SaaS. Sunan Mart needs it before it opens, so it joins this step as 29f (after 29e, or in parallel with
29c, since it touches other files).

- **Table** `storefront_domains`: `tenant_id`, `hostname` (lower case, unique across every workspace), `status`
  (`pending | active | failed`), Cloudflare's custom hostname id, the TXT record the owner must add, `checked_at`,
  `error`. RLS by tenant; `omnivo_app` all; `omnivo_public` SELECT of `hostname`, `tenant_id` and `status`, for the
  host lookup. One active domain per shop at first.
- **Adding it (ERP, Shop settings, a "Your own domain" card, `storefront.manage`):** the owner types
  `www.sunanshop.com`; the API asks Cloudflare for SaaS to make a custom hostname (in the worker, on a queue, never in
  the request); the card shows the two DNS records to add (a CNAME to our fallback origin and the TXT for the
  certificate) and "Waiting for the DNS records". A worker job asks Cloudflare every 5 minutes until the hostname and
  its certificate are active, then sets `active` and rings the bell.
- **The shop:** `storefront_tenant_for_subdomain()` gets a sibling that also matches an active custom hostname;
  `src/middleware.ts` and the API's `ShopHost` accept it. Once a domain is active, the subdomain answers `301` to the
  same path on the domain, so a shopper and a search engine see one address. The gateway's return URL, tracking
  links in SMS, and "View shop" in the ERP use the active domain.
- **Caddy and the tunnel:** a custom hostname reaches our tunnel through Cloudflare's fallback origin; Caddy gets a
  catch-all site for the shop (`http://` with any host, passed to `shop:4321`), after the exact hosts, so the app and
  the API keep their blocks.
- **The bare domain** (`sunanshop.com` without `www`): Cloudflare for SaaS needs a CNAME, which most registrars do
  not allow on the bare domain. Recommended: the shop lives on `www.`, and the owner sets a redirect from the bare
  domain at their registrar. The card says so.
- **Points to check before building:** the Cloudflare plan's cost per custom hostname, and the API token's
  permissions (`SSL and Certificates: Edit` on the zone).
- **Environment:** `CLOUDFLARE_ZONE_ID` (exists for the website's purge) and a new `CLOUDFLARE_SAAS_TOKEN`, both set or
  neither; without them the card says own domains are not available (development, CI, the demo unless set).

## 16. Picking up on another machine (handover, 2026-12-04)

This section is for whoever continues step 29 on another computer (the next work is planned on a Mac). It says where
the work stands, what to check first, how to set the machine up, and what went wrong while building 29a.

### 16.1 Where the work stands

| Sub-step | State |
| --- | --- |
| 29a foundation | Built and checked on Windows (section 7). Committed and pushed by the owner; check that it is on `dev` |
| 29b shared data | Not started. Can start at once: it needs no pictures |
| 29c Bento in the shop | Not started. First draw Bento's other pages on the design canvas and get them agreed (16.6) |
| 29d, 29e, 29f | Not started. 29f (own domain) must be done before Sunan Mart opens |

Files 29a added or changed, so you know what is new when you read the code:

- `packages/contracts/src/storefront-designs.ts` and `storefront-designs.spec.ts` (new): the registry.
- `packages/contracts/src/storefront.ts`: `publicShopSchema.design`, tolerant `badges`.
- `packages/contracts/src/storefront-admin.ts`: `storefrontSettingsSchema.design`.
- `packages/contracts/openapi.json`: regenerated.
- `packages/db/src/schema/storefront.ts`: the `design` column and its check.
- `packages/db/migrations/0098_storefront-design.sql`, `meta/0098_snapshot.json`, `meta/_journal.json`.
- `apps/api/src/storefront/public-storefront.service.ts`, `admin/settings.service.ts`, and two `.int.spec.ts` files.
- `apps/app/src/mocks/storefront-data.ts`, `storefront-seed.ts`: the mock shop's `design`.
- `apps/shop/src/designs/` (new): `types.ts`, `HomeBody.astro`, `ListBody.astro`, `ProductBody.astro`.
- `apps/shop/src/components/layout/ClassicLayout.astro`, `components/pages/ClassicHomeBody.astro`,
  `ClassicProductBody.astro` (new, moved markup).
- `apps/shop/src/layouts/ShopLayout.astro`, `pages/index.astro`, `pages/c/[slug].astro`, `pages/search.astro`,
  `pages/p/[slug].astro`: now draw through the dispatchers.
- `apps/shop/src/data/mock/shop.ts`, `mock-source.ts` (`withMockDesign`), `data/source.ts`, `astro.config.ts`
  (`SHOP_MOCK_DESIGN`).
- `apps/shop/e2e/classic-guard.guard.ts`, `e2e/playwright.guard.config.ts`, `package.json` (`test:guard`),
  `.gitignore` (the guard's pictures).

### 16.2 First, check that 29a reached the demo

After the push to `dev`, CI and then the demo deploy run by themselves. Nothing looks different anywhere: 29a only
lays the foundation. Check these:

1. **CI** (GitHub → Actions → the CI run for `dev`). The steps that test 29a: Format, Typecheck, Unit tests,
   **Integration tests** (two new checks that were not run on Windows because it had no Docker: the shop answer has
   `design: { id: 'classic' }`, and an unknown design in the DB answers Classic), E2E (storefront on its built
   server), and **OpenAPI spec up to date**. If the OpenAPI step fails, `openapi.json` was not committed.
2. **Deploy** (Actions → Deploy, target `demo`). `deploy.sh` runs the `migrate` image first; that is when 0098 runs
   on the demo's database.
3. **Database**, on the server in `/srv/omnivo-demo`: `docker compose logs migrate | tail` shows 0098 applied. With
   the stack's psql (the migrator URL is in `docs/vps-deploy.en.md`, the `MIGRATOR_DATABASE_URL` line), run
   `SELECT subdomain, design FROM storefront_settings;`. Every row says `classic`.
4. **API**, with the subdomain of a demo workspace whose shop is open:
   `curl -H "x-shop-host: <subdomain>.demo-shop.omnivosoft.com" https://demo-api.omnivosoft.com/public/v1/shop`.
   The answer ends with `"design":{"id":"classic"}`. A shop that is not open answers `404 storefront_not_found`, as
   before.
5. **ERP app** (`demo.omnivosoft.com`): Shop → Shop settings. In the browser's DevTools → Network, the answer of
   `GET /storefront/settings` has `"design":"classic"`. Nothing new on screen (the Design card is 29e).
6. **Shop** (`demo-shop.omnivosoft.com`, the mock shop): looks exactly as before. View Source shows
   `<html … data-design="classic">`. Click through home, a category, a product, the cart and the checkout page.

Production gets 29a only when `dev` is merged into `main`. Then 0098 runs on production's data (one column with a
default: instant, and the old API keeps working while it runs). After that deploy: open `nirvorshop.omnivosoft.com`
(home, a category, a product, add to cart, the checkout page without placing an order, a tracking link), and look
for `broke its contract` in the shop's logs. It must not be there.

### 16.3 Setting up the Mac

1. `git pull` on `dev`, then `pnpm install`.
2. Build the packages other packages read from `dist/`:
   `pnpm --filter @omnivo/contracts --filter @omnivo/i18n build`. The shop, the drizzle config and the OpenAPI
   script import `@omnivo/contracts` from `dist/`, so a stale `dist/` gives confusing errors.
3. Copy `.env.example` to `.env`, then `pnpm db:up` (Docker) and `pnpm db:migrate`. The Mac can run the
   integration tests that Windows could not: `pnpm --filter @omnivo/api test:integration` and `test:tenant-leak`.
4. Playwright's browser: `pnpm --filter @omnivo/shop exec playwright install chromium` once.
5. Line endings: the Mac checks files out as LF, so `pnpm format` must print no `warn` line. (On the Windows clone
   it printed 1,515, all from `core.autocrlf=true`; see CLAUDE.md rule 7.)

### 16.4 Take the Classic guard's pictures again on the Mac

The guard's pictures are per machine and gitignored, so the Mac has none. Take them **before writing any 29b code**,
on the commit with 29a (which was checked equal to the commit before step 29):

```bash
pnpm --filter @omnivo/shop test:guard --update-snapshots   # once, on the 29a commit
pnpm --filter @omnivo/shop test:guard                      # after each change: must pass 18 of 18
```

Run the second command at least twice before trusting a failure: the noise (up to 100 pixels inside a photo) is
already allowed for, but a page that loads slowly can still differ once. A real change fails every time.

### 16.5 Things that went wrong in 29a, and the fix

- **`drizzle-kit generate` wants `MIGRATOR_DATABASE_URL`** even though it never connects. With no `.env`:
  `MIGRATOR_DATABASE_URL=postgres://unused@localhost:5432/unused pnpm --filter @omnivo/db generate --name <name>`.
  Build `@omnivo/contracts` first: the schema imports it from `dist/`.
- **After any change to a response schema**, run `pnpm --filter @omnivo/contracts build` and then
  `pnpm --filter @omnivo/contracts gen:openapi`, and commit `openapi.json`. CI's "OpenAPI spec up to date" fails
  otherwise.
- **A transform in a response schema** turns that field into "anything" in `openapi.json` (the spec is made from the
  output side). Use `z.preprocess` when an answer must tolerate unknown values (7.3).
- **A new field on `StorefrontSettings` or `PublicShop`** breaks the type check of every object literal that makes
  one: the ERP mocks (`apps/app/src/mocks/storefront-*.ts`), the shop's mock (`data/mock/shop.ts`) and the contract
  test fixtures (`storefront.spec.ts` compares with `toEqual`). Give each the new field.
- **`apps/shop/e2e` uses `module: nodenext`**, so an import between e2e files needs `.js`
  (`import base from './playwright.config.js'`).
- **Prettier has no parser for `.sql`** and `.gitignore`; leave them out when formatting a file list by hand.
- **The shop's `.astro` files are not linted** by the repo's eslint config (a warning, not a new problem). Their type
  check is `pnpm --filter @omnivo/shop typecheck` (`astro check`).
- **A flaky shop e2e test**: "the code page says when a code expired and when no more codes can come" (phone,
  `shopping.e2e.ts:149`) depends on time and failed once, then passed six times in a row. It has nothing to do with
  step 29.

### 16.6 Before 29c: the pictures of Bento's other pages

Option C (`https://claude.ai/artifact/987ce282-079a-4bb1-8a5f-9256b1bbd3ca`, the board "C · Bento Market
storefront") draws only the home page and the checkout. The version adapted to Omnivo's data is on
`https://claude.ai/artifact/2kwzxhmYAeLZcWnE6PXcpG` (Home and Checkout, with a note of where each part's data comes
from). Before 29c, add boards for the pages Option C does not have, in the same style, and get them agreed:

- the list page (`/c/<slug>`, `/search`): rail, title, filter chips, grid, Load More, the three empty states;
- the product page: gallery on the tint, name and second name, size chips as links, price, Add or stepper, stock,
  hotline, description sections, related row;
- the cart drawer (opened from the cart bar's basket);
- the flow pages in Bento's sheet: phone code, back from the payment, order details, tracking link, `/track`, text
  pages, 404.

29b does not need them: it is data, contracts, API and ERP editors.

### 16.7 Where to start 29b

Section 8, in this order, one pull request each or one for all, as you prefer:

1. 8.8 design settings (the table, `SHOP_DESIGNS[id].settings`, the discriminated `publicShopSchema.design`): the
   others lean on the registry being complete.
2. 8.2 second name, 8.3 category icon and tint, 8.4 new badges, 8.7 collection subtitle: small columns.
3. 8.5 tiles and 8.6 spotlight and hero additions.
4. 8.1 variant chips (`group=product`): the biggest, with the most SQL.
5. 8.9 the ERP editors behind `designHas()`. While the shop's design is Classic, none of them may show: Classic's
   feature list is empty.

Run the Classic guard after each one.
