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

### 8.0 How 29b is built (plan of 2026-12-04, built 2026-12-06)

29b is too big for one pull request. It is built in eight parts, in this order. Each part passes the type check on
its own, and none of them changes how Classic looks.

**Built (2026-12-06):** every part below was built and checked in a copy of the repo on top of `492f9a5`, and its
code is shown part by part from 29b.1 on. The code in this guide is the checked code, copied by a script, not typed
again. Where the code differs from this plan, the part says so under "Different from the plan". Sections 8.1–8.10
after the parts are the design notes the parts were built from.

| Part | What | Why here |
| --- | --- | --- |
| 29b.0 | Take the Classic guard's pictures | They must show the code before any 29b change |
| 29b.1 | DB: the schema, `0101` (generated) and `0102` (rules, written by hand) | Everything else reads these columns |
| 29b.2 | Contracts: the new fields, each with a default (8.1–8.8) | The API, the ERP and the shop all import them |
| 29b.3 | Public API, the simple parts: second name, icon and tint, the badge filter, tiles, spotlight, subtitle, design settings | |
| 29b.4 | Public API: `group=product` (8.1), and `0103` (a grant for the chips) | The riskiest SQL, so it gets its own pull request |
| 29b.5a | ERP: the admin contracts and routes (tiles, spotlight, design settings), their API tests, and forms that send the saved 29b values back | The routes must exist before the editors |
| 29b.5b | ERP: the editors behind `useDesignHas()` (8.9), the mock API and the e2e tests | |
| 29b.6 | Shop: the `badge=` query, `group=product` when the design asks for it, the canonical link, the mock, and the `bento` Playwright project | The API answers all of it by now |

#### Decided (2026-12-06): `'bento'` joins the registry in 29b (way A)

The migrations are `0101` and `0102`: step 24d took `0099` and `0100` after this plan was written.

In 29b, Classic's `features` is `[]`, and `'bento'` joins `SHOP_DESIGN_IDS` only in 29c (section 9). So in 29b no
design uses any of the new features:

- every new ERP editor stays hidden (`useDesignHas()` always answers `false`);
- the shop never sends `group=product`;
- the ERP test "a Classic shop shows none of the new editors" passes, but no test shows that an editor works.

Two ways:

- **A (chosen):** add `'bento'` in 29b. It gets its registry entry (`availability: 'granted'`, its feature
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

**Done (2026-12-06):** 18 pictures taken on the Mac on `492f9a5`, before any 29b code. The guard was run again after
29b.1 and before and after 29b.6: 18 of 18 each time. One run in five failed 4 tests while the machine's load average
was 14–21 (timeouts); the next runs passed. Run a failure again before you trust it.

#### 29b.1: the DB

> Built and checked on 2026-12-06 in a copy of the repo on top of `492f9a5` (29a and 24d). Checked: `drizzle-kit
> generate` writes nothing more after 0101 (the schema and the migrations agree); `db:migrate` on an empty database,
> and on a database at 0100 that already had shops, a hero and a picture banner (the production case); 48 checks in
> SQL on that database (below); the type check of `db`, `api`, `app`, `shop` and `admin`; ESLint and Prettier on the
> changed files; the API's unit test for `bannerPictures`; four integration test files (the RLS coverage test, the
> appearance, the public shop and the shop's tenant-leak tests: 59 passed); and the Classic guard (18 of 18).

What changes: one schema file, two migrations, and three API files that read a banner's pictures (because a tile has
none, the pictures can now be NULL). No route, contract, screen or shop page changes in this part.

**Different from the plan above (8.0, written before the code):** the plan moved the banner checks into 0102 as
`NOT VALID` then `VALIDATE`. They stay in 0101, as drizzle writes them. Why: drizzle's migrator runs every pending
migration in one transaction. `NOT VALID` then `VALIDATE` in the same transaction holds the same lock and checks the
same rows as a plain `ADD CONSTRAINT`, so it would buy nothing (the plan already said "about habit, not time"). And a
check copied by hand into 0102 could differ from the schema's, which nothing would notice. So 0102 has only what
drizzle cannot write.

##### The schema

`packages/db/src/schema/storefront.ts`:

```diff
@@ -130,6 +130,12 @@ export const storefrontSettings = pgTable(
     // below is the lines' own)
     deliveryProductId: uuid('delivery_product_id'),
     deliveryVariantId: uuid('delivery_variant_id'),
+    // Step 29b (spotlight): the listing a design shows large on the home page. NULL = the design's
+    // own choice. Its FK, (tenant_id, spotlight_listing_id) with ON DELETE SET NULL of this one
+    // column, is in migration 0102: drizzle cannot write a column list after SET NULL
+    spotlightListingId: uuid('spotlight_listing_id'),
+    // The words above it ("Best seller"). NULL = the design's own word
+    spotlightEyebrow: text('spotlight_eyebrow'),
     launchedAt: timestamp('launched_at', { withTimezone: true }),
     createdAt: baseColumns().createdAt,
     updatedAt: baseColumns().updatedAt,
@@ -196,6 +202,11 @@ export const storefrontSettings = pgTable(
       'storefront_settings_delivery_check',
       sql`(${table.deliveryProductId} IS NULL) = (${table.deliveryVariantId} IS NULL)`,
     ),
+    // Step 29b: NULL passes (char_length(NULL) is NULL); '' is not a word, so the API saves NULL
+    check(
+      'storefront_settings_spotlight_eyebrow_check',
+      sql`char_length(${table.spotlightEyebrow}) BETWEEN 1 AND 30`,
+    ),
     foreignKey({
       name: 'storefront_settings_logo_fk',
       columns: [table.tenantId, table.logoImageId],
@@ -226,6 +237,13 @@ export const storefrontCategories = pgTable(
     // The order among siblings, smallest first; ties by name. Not unique: a reorder then writes
     // only the rows that moved
     position: smallint('position').notNull().default(0),
+    // Step 29b (alt_names): a second name under the name, for example in Bangla. NULL = none
+    altName: text('alt_name'),
+    // Step 29b (category_icons): keys of SHOP_CATEGORY_ICONS and SHOP_TINTS (contracts). No CHECK
+    // on the lists: the API refuses an unknown key on save and a read maps one to null, so a key
+    // added later needs no migration and a key removed later never makes an old row fail
+    icon: text('icon'),
+    tint: text('tint'),
   },
   (table) => [
     uniqueIndex('storefront_categories_slug_idx').on(table.tenantId, table.slug),
@@ -254,6 +272,12 @@ export const storefrontCategories = pgTable(
     // be opened, and a banner's "Links to: a category" could not tell the two apart. Its own check,
     // not one more AND in the one above, so the API can answer storefront_slug_reserved by name
     check('storefront_categories_slug_reserved_check', sql`${table.slug} <> 'all'`),
+    // Step 29b: 1 to 80 characters. '' is not a name (the contract's .min(1)), so "no second name"
+    // is NULL, which passes: char_length(NULL) is NULL, and a CHECK lets NULL through
+    check(
+      'storefront_categories_alt_name_check',
+      sql`char_length(${table.altName}) BETWEEN 1 AND 80`,
+    ),
   ],
 );
 
@@ -282,6 +306,8 @@ export const storefrontListings = pgTable(
     name: text('name').notNull(),
     // Words under the name ("150ml"); '' = none
     packSize: text('pack_size').notNull().default(''),
+    // Step 29b (alt_names): a second name under the name, as on a category. NULL = none
+    altName: text('alt_name'),
     // NULL = the variant's sale_price (decision 2)
     priceOverride: numeric('price_override', { precision: 19, scale: 4 }),
     // The sale as the tenant typed it (StorefrontSale): all NULL = no sale. listingPricing() turns
@@ -381,12 +407,18 @@ export const storefrontListings = pgTable(
       'storefront_listings_seo_check',
       sql`coalesce(char_length(${table.seoTitle}), 1) BETWEEN 1 AND 120 AND coalesce(char_length(${table.seoDescription}), 0) <= 300`,
     ),
+    // Step 29b: the same rule as the category's second name
+    check(
+      'storefront_listings_alt_name_check',
+      sql`char_length(${table.altName}) BETWEEN 1 AND 80`,
+    ),
   ],
 );
 
-// The home page's pictures: the one hero at the top (kind 'hero') and the picture-only banners
-// between the rows (kind 'image'). One table for both: they share the link and the two pictures,
-// and the hero's extra words are columns the checks below keep on the hero only.
+// The home page's pictures: the one hero at the top (kind 'hero'), the picture-only banners
+// between the rows (kind 'image') and, from step 29b, the small bento tiles some designs draw beside
+// the hero (kind 'tile'). One table for all three: they share the link, and the words and pictures
+// each kind has are columns the checks below keep on that kind only.
 export const storefrontBanners = pgTable(
   'storefront_banners',
   {
@@ -398,14 +430,16 @@ export const storefrontBanners = pgTable(
     tenantId: uuid('tenant_id')
       .notNull()
       .references(() => tenants.id),
-    kind: text('kind', { enum: ['hero', 'image'] }).notNull(),
+    // Drizzle's enum is only a TypeScript type here, not a DB enum: adding 'tile' changes no SQL
+    kind: text('kind', { enum: ['hero', 'image', 'tile'] }).notNull(),
     href: text('href').notNull(),
     // Desktop and phone draw a banner differently (CLAUDE.md → Hero banner), so each has its own
-    // picture. StorefrontImage objects
-    desktopImage: jsonb('desktop_image').$type<StorefrontImage>().notNull(),
-    phoneImage: jsonb('phone_image').$type<StorefrontImage>().notNull(),
-    // The hero's words and colours (heroBannerSchema); NULL on an image banner, whose words are
-    // part of its picture
+    // picture. StorefrontImage objects. Step 29b: NULL on a tile (it has one tile_image, or none);
+    // the images check below still requires both on a hero and an image banner
+    desktopImage: jsonb('desktop_image').$type<StorefrontImage>(),
+    phoneImage: jsonb('phone_image').$type<StorefrontImage>(),
+    // The hero's and the tile's words and colours (heroBannerSchema); NULL on an image banner,
+    // whose words are part of its picture
     headline: text('headline'),
     line: text('line'),
     eyebrow: text('eyebrow'),
@@ -414,6 +448,16 @@ export const storefrontBanners = pgTable(
     panelColor: text('panel_color'),
     buttonColor: text('button_color'),
     buttonTextColor: text('button_text_color'),
+    // Step 29b (tiles): the tile's words on its background_color. That they keep 4.5:1 is the
+    // API's check (contrastRatio), like the hero's colours
+    textColor: text('text_color'),
+    // Step 29b: a tile's picture, and the hero's square picture in a design that draws the hero as
+    // a tile (Bento). StorefrontImage; NULL = none
+    tileImage: jsonb('tile_image').$type<StorefrontImage>(),
+    // Step 29b (spotlight): a part of the hero's headline drawn in highlight_color. The API checks
+    // that it is a part of the headline, and that the colour keeps 3:1 on the panel
+    headlineHighlight: text('headline_highlight'),
+    highlightColor: text('highlight_color'),
   },
   (table) => [
     // The home blocks' FK
@@ -423,25 +467,44 @@ export const storefrontBanners = pgTable(
       .on(table.tenantId)
       .where(sql`${table.kind} = 'hero'`),
     check('storefront_banners_href_check', matches(table.href, LINK_PATTERN)),
+    // Step 29b: a tile has neither picture; a hero and an image banner have both, as objects. IS
+    // NOT NULL is needed: jsonb_typeof(NULL) is NULL, and a CHECK lets NULL through, so without it
+    // a hero with no picture would pass. Migration 0101 writes it as drizzle generates it
     check(
       'storefront_banners_images_check',
-      sql`jsonb_typeof(${table.desktopImage}) = 'object' AND jsonb_typeof(${table.phoneImage}) = 'object'`,
+      sql`(${table.kind} = 'tile' AND ${table.desktopImage} IS NULL AND ${table.phoneImage} IS NULL)
+        OR (${table.kind} <> 'tile' AND ${table.desktopImage} IS NOT NULL AND ${table.phoneImage} IS NOT NULL
+          AND jsonb_typeof(${table.desktopImage}) = 'object' AND jsonb_typeof(${table.phoneImage}) = 'object')`,
+    ),
+    check(
+      'storefront_banners_tile_image_check',
+      sql`${table.tileImage} IS NULL OR jsonb_typeof(${table.tileImage}) = 'object'`,
     ),
-    // Two exact cases. A hero has its headline, its button and all four colours (line and eyebrow
-    // are optional on it). An image banner has none of the hero's eight fields: a stray headline on
-    // one would never show, and step 26g's form would offer to edit words nobody sees. Not
-    // "(kind = 'hero') = (all six are there)": that lets an image banner keep a headline, since
-    // "not all six" is still true
+    // Three exact cases, one per kind: what the kind has and what it must not have. A stray value
+    // on the wrong kind would never show, and the ERP's form would offer to edit words nobody sees.
+    // A hero has its headline, its button and all four colours (line, eyebrow, the tile picture and
+    // the highlight are optional), never a tile's text colour, and the highlight and its colour
+    // come together: a highlight with no colour cannot be drawn. An image banner has none of the
+    // words. A tile has its headline and its two colours (eyebrow and tile_image are optional),
+    // none of the hero's button, panel or highlight. href is NOT NULL for every kind already.
+    // Step 29b renamed it from storefront_banners_hero_check: it covers three kinds now
     check(
-      'storefront_banners_hero_check',
-      sql`(${table.kind} = 'hero' AND num_nonnulls(${table.headline}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}) = 6)
-        OR (${table.kind} = 'image' AND num_nonnulls(${table.headline}, ${table.line}, ${table.eyebrow}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}) = 0)`,
+      'storefront_banners_kind_check',
+      sql`(${table.kind} = 'hero'
+            AND num_nonnulls(${table.headline}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}) = 6
+            AND ${table.textColor} IS NULL
+            AND (${table.headlineHighlight} IS NULL) = (${table.highlightColor} IS NULL))
+        OR (${table.kind} = 'image'
+            AND num_nonnulls(${table.headline}, ${table.line}, ${table.eyebrow}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}, ${table.textColor}, ${table.tileImage}, ${table.headlineHighlight}, ${table.highlightColor}) = 0)
+        OR (${table.kind} = 'tile'
+            AND num_nonnulls(${table.headline}, ${table.backgroundColor}, ${table.textColor}) = 3
+            AND num_nonnulls(${table.line}, ${table.buttonLabel}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}, ${table.headlineHighlight}, ${table.highlightColor}) = 0)`,
     ),
     check(
       'storefront_banners_colors_check',
-      // NULL passes (a regex on NULL is NULL, which a CHECK lets through): the hero check above says
+      // NULL passes (a regex on NULL is NULL, which a CHECK lets through): the kind check above says
       // which ones must be there
-      sql`${matches(table.backgroundColor, HEX_PATTERN)} AND ${matches(table.panelColor, HEX_PATTERN)} AND ${matches(table.buttonColor, HEX_PATTERN)} AND ${matches(table.buttonTextColor, HEX_PATTERN)}`,
+      sql`${matches(table.backgroundColor, HEX_PATTERN)} AND ${matches(table.panelColor, HEX_PATTERN)} AND ${matches(table.buttonColor, HEX_PATTERN)} AND ${matches(table.buttonTextColor, HEX_PATTERN)} AND ${matches(table.textColor, HEX_PATTERN)} AND ${matches(table.highlightColor, HEX_PATTERN)}`,
     ),
   ],
 );
@@ -459,10 +522,19 @@ export const storefrontCollections = pgTable(
       .notNull()
       .references(() => tenants.id),
     title: text('title').notNull(),
+    // Step 29b (collection_subtitles): a line under the title ("Most loved this week"). NULL = none
+    subtitle: text('subtitle'),
     // 'fire': the flame after "Hot & Trending Right Now"; NULL = no icon
     icon: text('icon', { enum: ['fire'] }),
   },
-  (table) => [uniqueIndex('storefront_collections_tenant_id_idx').on(table.tenantId, table.id)],
+  (table) => [
+    uniqueIndex('storefront_collections_tenant_id_idx').on(table.tenantId, table.id),
+    // Step 29b: NULL passes; '' is not a subtitle, so the API saves NULL
+    check(
+      'storefront_collections_subtitle_check',
+      sql`char_length(${table.subtitle}) BETWEEN 1 AND 60`,
+    ),
+  ],
 );
 
 // The listings of a collection, in their order. A save replaces all of a collection's rows (like
@@ -587,6 +659,44 @@ export const storefrontPages = pgTable(
   ],
 );
 
+// Step 29b (8.8): a design's own options for one shop (Bento's promise cards), as one JSON object
+// per shop and design. One row per pair, not a column on storefront_settings: a shop that tries
+// Bento and goes back to Classic keeps its Bento settings for the next time. Only options that make
+// sense for one design go here; shared data gets its own columns, and a reference to a row gets a
+// column with a foreign key, never an id inside this JSON.
+export const storefrontDesignSettings = pgTable(
+  'storefront_design_settings',
+  {
+    tenantId: uuid('tenant_id')
+      .notNull()
+      .references(() => tenants.id),
+    // A design id (SHOP_DESIGN_IDS). Like storefront_settings.design, only its shape is checked
+    design: text('design').notNull(),
+    // unknown, not a design's type: the row may hold a shape an older or a newer version wrote,
+    // and only the design's Zod schema (SHOP_DESIGNS[id].settings, with .catch) may say what it is
+    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
+    createdAt: baseColumns().createdAt,
+    updatedAt: baseColumns().updatedAt,
+    updatedBy: baseColumns().updatedBy,
+    // The save's version check, as on every row the ERP edits
+    version: baseColumns().version,
+  },
+  (table) => [
+    // No id column: the pair is the key, and the save writes by it (ON CONFLICT)
+    primaryKey({
+      name: 'storefront_design_settings_pkey',
+      columns: [table.tenantId, table.design],
+    }),
+    // The same pattern as storefront_settings_design_check, from the one constant, so the two can
+    // never differ
+    check('storefront_design_settings_design_check', matches(table.design, DESIGN_ID_PATTERN)),
+    check(
+      'storefront_design_settings_settings_check',
+      sql`jsonb_typeof(${table.settings}) = 'object'`,
+    ),
+  ],
+);
+
 // Step 26g: what the image job made of an uploaded photo. The photo itself is an attachment
 // (purpose storefront_image), uploaded and confirmed like any other; this row starts when the
 // upload is confirmed and the job is queued, in the same transaction. Before that there is no row,
```

Why each part is written this way:

- **Second names (`alt_name`) on categories and listings.** `BETWEEN 1 AND 80` and not `<= 80`: an empty string is
  not a name (the contract will say `.min(1)` in 29b.2), so "no second name" is always `NULL`. A `CHECK` lets `NULL`
  through, because `char_length(NULL)` is `NULL`, not false. Without the `1`, a row could hold `''`, and the shop
  would draw an empty line under the name.
- **`icon` and `tint` are plain `text`**, not `text(..., { enum })` and not checked against a list (decision 7). The
  lists live in the contracts (29b.2). A key added later then needs no migration, and a key removed later never
  makes an old row fail. The API refuses an unknown key on save, and a read maps one to `null`.
- **Banners: `kind` gets `'tile'`.** Drizzle's `enum` here is only a TypeScript type, so this changes no SQL.
- **`desktop_image` and `phone_image` lose `NOT NULL`.** A tile has neither. Their type becomes
  `StorefrontImage | null`, so the type check stops at every place that reads them. That is on purpose: those places
  are fixed below with `bannerPictures()`, never with `!`.
- **The images check** has two cases. A tile has no picture. Every other kind has both, and both are objects. The
  `IS NOT NULL` is needed: `jsonb_typeof(NULL)` is `NULL`, and a `CHECK` lets `NULL` through, so without it a hero
  with no picture would pass. This rule is what keeps the old API safe during the deploy: it reads the pictures of a
  hero and an image banner, and those still always exist.
- **The kind check** (renamed from `storefront_banners_hero_check`, because it now covers three kinds) lists, for
  each kind, what it must have and what it must not have. A stray value on the wrong kind would never show, and the
  ERP's form would offer to edit it. The hero keeps its six fields and may have the new tile picture and highlight,
  but never a tile's `text_color`. `headline_highlight` and `highlight_color` come together, because a highlight with
  no color cannot be drawn. A tile needs its headline and its two colors (`href` is `NOT NULL` for every kind
  already); its `eyebrow` and `tile_image` are optional, so they are in neither list. An image banner has none of
  the words, as before, and none of the new columns.
- **The colors check** gets `text_color` and `highlight_color`, with the same pattern as the other four. `NULL`
  passes; the kind check says which ones must be there.
- **What the DB does not check:** that a tile's words keep 4.5:1 on its background, that the highlight keeps 3:1 on
  the panel, and that the highlight is a part of the headline. Contrast is arithmetic SQL should not do (like the
  hero's colors since 26h), and the API gives a better error than a `strpos` check would (29b.3).
- **`subtitle` on collections**: `BETWEEN 1 AND 60`, for the same reason as the second names. The table had no
  checks yet, so it gets a checks function.
- **`spotlight_listing_id` and `spotlight_eyebrow` on the settings.** The column is plain `uuid` in the schema: its
  foreign key is in 0102, because it needs `ON DELETE SET NULL (spotlight_listing_id)`, and drizzle cannot write a
  column list after `SET NULL`. The comment on the column says where the key is, so nobody adds a second one.
- **The new table `storefront_design_settings`.** One row per shop and design, with the pair as the primary key and
  no `id`: a shop that tries Bento and goes back to Classic keeps its Bento settings, and the save writes by the pair.
  `settings` is `Record<string, unknown>`, not a design's type: a row may hold a shape that an older or newer version
  wrote, and only the design's Zod schema (with `.catch`) may say what it is. The design check uses the same
  `DESIGN_ID_PATTERN` constant as `storefront_settings_design_check` (29a), so the two patterns can never differ.
  `version` is for the save's version check, as on every row the ERP edits.

##### Migration 0101 (generated)

Run `pnpm --filter @omnivo/db generate --name=storefront-design-data` (with a `MIGRATOR_DATABASE_URL` in `.env`;
drizzle only reads it, it does not connect). Do not change the file:

```sql
CREATE TABLE "storefront_design_settings" (
	"tenant_id" uuid NOT NULL,
	"design" text NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "storefront_design_settings_pkey" PRIMARY KEY("tenant_id","design"),
	CONSTRAINT "storefront_design_settings_design_check" CHECK ("storefront_design_settings"."design" ~ '^[a-z][a-z0-9-]{1,30}$'),
	CONSTRAINT "storefront_design_settings_settings_check" CHECK (jsonb_typeof("storefront_design_settings"."settings") = 'object')
);
--> statement-breakpoint
ALTER TABLE "storefront_banners" DROP CONSTRAINT "storefront_banners_hero_check";--> statement-breakpoint
ALTER TABLE "storefront_banners" DROP CONSTRAINT "storefront_banners_images_check";--> statement-breakpoint
ALTER TABLE "storefront_banners" DROP CONSTRAINT "storefront_banners_colors_check";--> statement-breakpoint
ALTER TABLE "storefront_banners" ALTER COLUMN "desktop_image" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_banners" ALTER COLUMN "phone_image" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "text_color" text;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "tile_image" jsonb;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "headline_highlight" text;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD COLUMN "highlight_color" text;--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD COLUMN "alt_name" text;--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD COLUMN "tint" text;--> statement-breakpoint
ALTER TABLE "storefront_collections" ADD COLUMN "subtitle" text;--> statement-breakpoint
ALTER TABLE "storefront_listings" ADD COLUMN "alt_name" text;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "spotlight_listing_id" uuid;--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD COLUMN "spotlight_eyebrow" text;--> statement-breakpoint
ALTER TABLE "storefront_design_settings" ADD CONSTRAINT "storefront_design_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_tile_image_check" CHECK ("storefront_banners"."tile_image" IS NULL OR jsonb_typeof("storefront_banners"."tile_image") = 'object');--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_kind_check" CHECK (("storefront_banners"."kind" = 'hero'
            AND num_nonnulls("storefront_banners"."headline", "storefront_banners"."button_label", "storefront_banners"."background_color", "storefront_banners"."panel_color", "storefront_banners"."button_color", "storefront_banners"."button_text_color") = 6
            AND "storefront_banners"."text_color" IS NULL
            AND ("storefront_banners"."headline_highlight" IS NULL) = ("storefront_banners"."highlight_color" IS NULL))
        OR ("storefront_banners"."kind" = 'image'
            AND num_nonnulls("storefront_banners"."headline", "storefront_banners"."line", "storefront_banners"."eyebrow", "storefront_banners"."button_label", "storefront_banners"."background_color", "storefront_banners"."panel_color", "storefront_banners"."button_color", "storefront_banners"."button_text_color", "storefront_banners"."text_color", "storefront_banners"."tile_image", "storefront_banners"."headline_highlight", "storefront_banners"."highlight_color") = 0)
        OR ("storefront_banners"."kind" = 'tile'
            AND num_nonnulls("storefront_banners"."headline", "storefront_banners"."background_color", "storefront_banners"."text_color") = 3
            AND num_nonnulls("storefront_banners"."line", "storefront_banners"."button_label", "storefront_banners"."panel_color", "storefront_banners"."button_color", "storefront_banners"."button_text_color", "storefront_banners"."headline_highlight", "storefront_banners"."highlight_color") = 0));--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_images_check" CHECK (("storefront_banners"."kind" = 'tile' AND "storefront_banners"."desktop_image" IS NULL AND "storefront_banners"."phone_image" IS NULL)
        OR ("storefront_banners"."kind" <> 'tile' AND "storefront_banners"."desktop_image" IS NOT NULL AND "storefront_banners"."phone_image" IS NOT NULL
          AND jsonb_typeof("storefront_banners"."desktop_image") = 'object' AND jsonb_typeof("storefront_banners"."phone_image") = 'object'));--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_colors_check" CHECK ("storefront_banners"."background_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."panel_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."button_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."button_text_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."text_color" ~ '^#[0-9a-fA-F]{6}$' AND "storefront_banners"."highlight_color" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint
ALTER TABLE "storefront_categories" ADD CONSTRAINT "storefront_categories_alt_name_check" CHECK (char_length("storefront_categories"."alt_name") BETWEEN 1 AND 80);--> statement-breakpoint
ALTER TABLE "storefront_collections" ADD CONSTRAINT "storefront_collections_subtitle_check" CHECK (char_length("storefront_collections"."subtitle") BETWEEN 1 AND 60);--> statement-breakpoint
ALTER TABLE "storefront_listings" ADD CONSTRAINT "storefront_listings_alt_name_check" CHECK (char_length("storefront_listings"."alt_name") BETWEEN 1 AND 80);--> statement-breakpoint
ALTER TABLE "storefront_settings" ADD CONSTRAINT "storefront_settings_spotlight_eyebrow_check" CHECK (char_length("storefront_settings"."spotlight_eyebrow") BETWEEN 1 AND 30);
```

Read it before you go on. What to look for:

- It drops three checks and adds them again: `storefront_banners_hero_check` (it comes back as `_kind_check`),
  `storefront_banners_images_check` and `storefront_banners_colors_check`. The drops come before `DROP NOT NULL`, and
  the new checks come after the new columns, so every statement sees the columns it names. If a changed check has
  no `DROP`, drizzle did not see the change: check the check's name in the schema.
- Everything else is `CREATE TABLE`, `ADD COLUMN` (all nullable), `DROP NOT NULL` and `ADD CONSTRAINT` on the new
  columns. Nothing else is dropped, and no column is.
- The new checks also check the rows already there. On production that is a few banner rows per shop: the old hero
  and image banners pass, because they have both pictures and none of the new columns.

The `meta/0101_snapshot.json` and `_journal.json` changes are drizzle's own and are not shown.

##### Migration 0102 (the rules)

`pnpm --filter @omnivo/db generate --custom --name=storefront-design-data-rules` makes an empty file. Fill it:

```sql
-- Custom SQL migration file, put your code below! --
-- Step 29b: the rules for 0101's columns and table that drizzle cannot write: the spotlight's
-- foreign key, the search indexes on the second names, and the tenant rules and the shop's read
-- of the new storefront_design_settings table.

-- 1) The spotlight's listing (8.6), a listing of this workspace. ON DELETE SET NULL
--    (spotlight_listing_id): a deleted listing only clears the spotlight, and the design draws its
--    own choice. The column list matters: a plain SET NULL on a two-column key would also set
--    tenant_id to NULL, and the row would fail its NOT NULL (the list is Postgres 15+; the servers
--    run 17). Here and not in the schema file: drizzle cannot write a column list after SET NULL,
--    so drizzle's snapshot never knows this FK, and a later generate never drops it.
--    No index for it: on a listing's delete, Postgres finds the storefront_settings row by
--    tenant_id (its primary key; one row per workspace)
ALTER TABLE storefront_settings
  ADD CONSTRAINT storefront_settings_spotlight_fk
  FOREIGN KEY (tenant_id, spotlight_listing_id)
  REFERENCES storefront_listings (tenant_id, id)
  ON DELETE SET NULL (spotlight_listing_id);

-- 2) The shop's search also looks in the second names (8.2), like 0064's index on lower(name).
--    An index on NULL values costs nothing: a GIN index of lower(NULL) stores no key
CREATE INDEX storefront_listings_alt_name_trgm_idx
  ON storefront_listings USING gin (lower(alt_name) gin_trgm_ops);
CREATE INDEX storefront_categories_alt_name_trgm_idx
  ON storefront_categories USING gin (lower(alt_name) gin_trgm_ops);

-- 3) The design settings (8.8): the tenant rules every table has (ENABLE + FORCE RLS +
--    tenant_isolation, with NULLIF, as in 0064). No TO, so it holds for every role. omnivo_app gets
--    SELECT, INSERT, UPDATE and DELETE from the default privileges
--    (infra/docker/postgres/init/01-roles.sql), like every table the migrator makes
ALTER TABLE storefront_design_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_design_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON storefront_design_settings
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 4) The public shop reads its design's settings (the answer's design.settings), only while the
--    shop is launched, like every other storefront table (0064, part 5). The subquery reads
--    storefront_settings as omnivo_public, so its launched_at policy is part of it. omnivo_shop is
--    a member of omnivo_public with INHERIT TRUE (0071), so it needs nothing more. Step 29e's
--    preview opens a shop that is not launched: it must change this policy, or read another way
GRANT SELECT ON storefront_design_settings TO omnivo_public;
CREATE POLICY storefront_public_launched ON storefront_design_settings
  AS RESTRICTIVE FOR SELECT TO omnivo_public
  USING (EXISTS (
    SELECT 1 FROM storefront_settings s WHERE s.tenant_id = storefront_design_settings.tenant_id
  ));
```

Why each part is written this way:

- **The spotlight's foreign key** names both columns, so the spotlight can only be a listing of the same workspace,
  whatever the API checks first. `ON DELETE SET NULL (spotlight_listing_id)` clears only that column when the listing
  is deleted; a plain `SET NULL` would also set `tenant_id` to `NULL`, and the delete would fail on its `NOT NULL`.
  The delete works under `FORCE ROW LEVEL SECURITY` too: Postgres runs a foreign key's action without the row
  policies (checked below). Because the key is not in the schema file, drizzle's snapshot does not know it, and a
  later `generate` never drops it.
- **The trigram indexes** on `lower(alt_name)` match 0064's on `lower(name)`, so the search can look in both names
  the same way (29b.3). Note: the project's own finding is that these indexes are not used by queries under RLS
  (`LIKE` is not leakproof), like 0064's. They are added for the same shape as `name`'s, and cost almost nothing:
  a row with no second name adds no key.
- **The tenant rules** on the new table are the same three statements every tenant table has. The RLS coverage test
  (`rls-coverage.tenant-leak.int.spec.ts`) fails for any table with a `tenant_id` that misses them.
- **The shop's read.** `omnivo_public` gets `SELECT`, and a `RESTRICTIVE` policy limits it to a launched shop: the
  subquery reads `storefront_settings` as `omnivo_public`, so that table's own `launched_at` policy is part of it.
  `omnivo_shop` inherits all of it (0071). `omnivo_app` needs no grant: the default privileges give it every table
  the migrator makes. 29e's preview opens a shop that is not launched, so 29e must change this policy, or read the
  preview another way; the comment says so.

**Why it is safe on production:** every new column is nullable, and no tile row exists until the new API writes one
(29b.3). The old API does not select the new columns, and it still finds both pictures on every hero and image
banner. So the old code keeps working while the migration runs, and after it.

##### The API: a banner's pictures may be NULL

After the schema change, `pnpm --filter @omnivo/api typecheck` lists twelve errors in two files, each a banner
picture that may now be `NULL`. One helper narrows both pictures at once, in `apps/api/src/storefront/media.ts`
(where the other picture helpers are):

```diff
@@ -28,6 +28,18 @@ export function shopImageKey(id: string, size: StorefrontImageSize): string {
   return `storefront/${id}/${size}.webp`;
 }
 
+// Step 29b: a hero's or an image banner's two pictures, or null. The columns are NULL on a tile
+// (storefront_banners_images_check), so TypeScript sees StorefrontImage | null on every banner row;
+// this narrows both at once, with no `!`. A hero or an image banner always has both, so null there
+// means a row that broke the check, and each caller says what that does
+export function bannerPictures(row: {
+  desktopImage: StorefrontImage | null;
+  phoneImage: StorefrontImage | null;
+}): { desktopImage: StorefrontImage; phoneImage: StorefrontImage } | null {
+  const { desktopImage, phoneImage } = row;
+  return desktopImage === null || phoneImage === null ? null : { desktopImage, phoneImage };
+}
+
 // mediaUrl is the config's storefront.mediaUrl, with no "/" at its end
 export function shopImage(
   mediaUrl: string,
```

It takes only the two columns, not a whole row type, so both services can pass their rows. It returns the pair or
`null`, never one of the two, because no banner kind has one picture without the other.

`apps/api/src/storefront/public-storefront.service.ts`, the shop's home answer:

```diff
@@ -52,7 +52,7 @@ import {
   selectListings,
 } from './listing-sql.js';
 import { quotedCoupon } from './coupon-sql.js';
-import { shopImage, type StorefrontImageSize } from './media.js';
+import { bannerPictures, shopImage, type StorefrontImageSize } from './media.js';
 import { onlineReady } from './online-ready.js';
 import { quoteCart, type QuotedListing } from './quote.js';
 import { ShopDb, type ShopScope, storefrontNotFound } from './shop-db.js';
@@ -259,13 +259,17 @@ export class PublicStorefrontService {
         // Decision 21: the hero has its own place at the top. A hero put in the blocks as well
         // (the database cannot refuse it) is left out here, so it never shows twice
         if (banner?.kind !== 'image') return [];
+        // Step 29b: an image banner has both pictures (storefront_banners_images_check). A row
+        // that broke it is left out, like a hero missing its words: the page still draws
+        const pictures = bannerPictures(banner);
+        if (pictures === null) return [];
         return [
           {
             id: banner.id,
             kind: 'image',
             href: banner.href,
-            desktopImage: this.image(banner.desktopImage, 'wide'),
-            phoneImage: this.image(banner.phoneImage, 'large'),
+            desktopImage: this.image(pictures.desktopImage, 'wide'),
+            phoneImage: this.image(pictures.phoneImage, 'large'),
           },
         ];
       }
@@ -318,12 +322,15 @@ export class PublicStorefrontService {
     return result;
   }
 
-  // The hero's words and colours are there whenever kind is 'hero' (storefront_banners_hero_check);
-  // the checks below are what lets TypeScript know it. A row that breaks it shows no hero
+  // The hero's words, colours and pictures are there whenever kind is 'hero'
+  // (storefront_banners_kind_check and _images_check); the checks below are what lets TypeScript
+  // know it. A row that breaks them shows no hero
   private heroOf(banner: BannerRow): HeroBanner | null {
     const { headline, buttonLabel, backgroundColor, panelColor, buttonColor, buttonTextColor } =
       banner;
+    const pictures = bannerPictures(banner);
     if (
+      pictures === null ||
       headline === null ||
       buttonLabel === null ||
       backgroundColor === null ||
@@ -341,8 +348,8 @@ export class PublicStorefrontService {
       line: banner.line,
       eyebrow: banner.eyebrow,
       buttonLabel,
-      desktopImage: this.image(banner.desktopImage, 'wide'),
-      phoneImage: this.image(banner.phoneImage, 'large'),
+      desktopImage: this.image(pictures.desktopImage, 'wide'),
+      phoneImage: this.image(pictures.phoneImage, 'large'),
       colors: {
         background: backgroundColor,
         panel: panelColor,
```

- An image banner with no pictures is left out of the blocks, and a hero with no pictures gives no hero. This is the
  rule these two places already had for a hero missing its words: a broken row never breaks a shop's home page.
  Today such a row cannot exist (the images check); the narrowing is what lets TypeScript know it.

`apps/api/src/storefront/admin/appearance.service.ts`, the ERP's Shop appearance:

```diff
@@ -25,7 +25,7 @@ import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-contex
 import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
 import type { Config } from '../../config.js';
 import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
-import { shopImage } from '../media.js';
+import { bannerPictures, shopImage } from '../media.js';
 import { shopUrl } from '../shop-url.js';
 import { StorefrontCollectionsService } from './collections.service.js';
 import {
@@ -53,15 +53,16 @@ function imagesNotReady(fields: readonly string[]): AppError {
 }
 
 // The audit's view of a banner: its link and its pictures (the id and the alt text, so a new
-// picture and a corrected alt both show). The hero adds its words and colors
+// picture and a corrected alt both show). The hero adds its words and colors. Step 29b: the
+// pictures are NULL on a tile, and the audit then says null, as for any empty field
 function bannerSnapshot(row: BannerRow) {
   return {
     kind: row.kind,
     href: row.href,
-    desktopImage: row.desktopImage.id,
-    desktopAlt: row.desktopImage.alt,
-    phoneImage: row.phoneImage.id,
-    phoneAlt: row.phoneImage.alt,
+    desktopImage: row.desktopImage?.id ?? null,
+    desktopAlt: row.desktopImage?.alt ?? null,
+    phoneImage: row.phoneImage?.id ?? null,
+    phoneAlt: row.phoneImage?.alt ?? null,
     headline: row.headline,
     line: row.line,
     eyebrow: row.eyebrow,
@@ -382,7 +383,12 @@ export class StorefrontAppearanceService {
     input: { desktopImage: StorefrontImage; phoneImage: StorefrontImage },
     before: BannerRow | null,
   ): Promise<void> {
-    const saved = new Set(before === null ? [] : [before.desktopImage.id, before.phoneImage.id]);
+    // Step 29b: bannerPictures, because the columns may be NULL (a tile); this route edits heroes
+    // and image banners only, so `before` has both
+    const pictures = before === null ? null : bannerPictures(before);
+    const saved = new Set(
+      pictures === null ? [] : [pictures.desktopImage.id, pictures.phoneImage.id],
+    );
     const fields = [
       ['desktopImage', input.desktopImage.id],
       ['phoneImage', input.phoneImage.id],
@@ -434,18 +440,22 @@ export class StorefrontAppearanceService {
     return this.images.view(storefrontImageSchema.parse(value));
   }
 
+  // Step 29b: only for heroes and image banners, which have both pictures
+  // (storefront_banners_images_check). A row without them is a bug worth an error, like toHero's
   private toBanner(row: BannerRow): StorefrontBanner {
+    const pictures = bannerPictures(row);
+    if (pictures === null) throw new Error(`Banner ${row.id} is missing its pictures`);
     return {
       id: row.id,
       href: row.href,
-      desktopImage: this.picture(row.desktopImage),
-      phoneImage: this.picture(row.phoneImage),
+      desktopImage: this.picture(pictures.desktopImage),
+      phoneImage: this.picture(pictures.phoneImage),
       version: row.version,
       updatedAt: row.updatedAt.toISOString(),
     };
   }
 
-  // A hero row has its words and colors (storefront_banners_hero_check); the guard tells
+  // A hero row has its words and colors (storefront_banners_kind_check); the guard tells
   // TypeScript, and a row that broke it would be a bug worth an error, not a hero shown half
   private toHero(row: BannerRow): StorefrontHero {
     const { headline, buttonLabel, backgroundColor, panelColor, buttonColor, buttonTextColor } =
```

- `bannerSnapshot` (the audit's view) uses `?.` and `?? null`: for a tile (29b.3) the audit then says the pictures are
  empty, like any empty field, instead of failing.
- `checkImages` and `toBanner` run only for heroes and image banners. `checkImages` treats "no saved pictures" like a
  new banner (every picture is checked to be ready). `toBanner` throws, as `toHero` already did for a hero missing
  its words: the ERP page is where a broken row should be loud, not hidden.

The helper's unit test, in `apps/api/src/storefront/media.spec.ts`:

```diff
@@ -1,7 +1,7 @@
 import { shopImageSchema } from '@omnivo/contracts';
 import { describe, expect, it } from 'vitest';
 
-import { shopImage } from './media.js';
+import { bannerPictures, shopImage } from './media.js';
 
 const PHOTO = { id: '0b6f8f6e-6a3c-4a49-9d4e-2f1c7b9a5e10', alt: 'Neem face wash, 150ml tube' };
 
@@ -19,3 +19,21 @@ describe('shopImage', () => {
     }
   });
 });
+
+// Step 29b: a tile has no desktop or phone picture, so both columns may be NULL
+describe('bannerPictures', () => {
+  const PHONE = { id: '6f1d2c3b-4a59-4e6f-8a7b-9c0d1e2f3a4b', alt: 'Neem face wash, phone' };
+
+  it('gives both pictures of a hero or an image banner', () => {
+    expect(bannerPictures({ desktopImage: PHOTO, phoneImage: PHONE })).toEqual({
+      desktopImage: PHOTO,
+      phoneImage: PHONE,
+    });
+  });
+
+  it('is null when either one is missing, as on a tile', () => {
+    expect(bannerPictures({ desktopImage: null, phoneImage: null })).toBeNull();
+    expect(bannerPictures({ desktopImage: PHOTO, phoneImage: null })).toBeNull();
+    expect(bannerPictures({ desktopImage: null, phoneImage: PHONE })).toBeNull();
+  });
+});
```

##### The checks in SQL

Run on a copy of the database at 0100 with two launched shops, a hero and a picture banner, after `db:migrate`
added 0101 and 0102. Each line was expected to pass, or to be refused with the error code in brackets:

- The old hero and picture banner are still there, with their pictures.
- A tile with a headline, two colors and a link is saved; one with an eyebrow and a tile picture too.
- A tile is refused [23514] with pictures, without `text_color`, with a button label, with a `line`, with a color
  that is not `#rrggbb`, and with a tile picture that is not an object.
- A picture banner is refused [23514] with no pictures and with one picture; a hero is refused [23514] when a picture
  is set to `NULL` or to a JSON string.
- The hero takes a highlight with its color and a tile picture. It is refused [23514] with a `text_color`, with a
  highlight but no color, and with a color that is not `#rrggbb`.
- A picture banner is refused [23514] with a tile picture, a text color or a highlight; a banner of an unknown kind is
  refused [23514].
- Second names: a Bangla name of 80 letters is saved; `''` and 81 letters are refused [23514], on listings and on
  categories. An icon and a tint that are not in any list are saved (the API's rule, not the DB's).
- A subtitle of 61 letters or `''` is refused [23514]; an eyebrow of 31 letters or `''` is refused [23514].
- Design settings: a row starts as `{}` with version 1; a second row for the same shop and design is refused [23505],
  `Bento` (a capital) [23514], an array as the settings [23514], an unknown workspace [23503].
- The spotlight takes the shop's own listing; another workspace's listing is refused [23503].
- As `omnivo_app` in one workspace: it sees no row of the other workspace, and writing one is refused [42501].
  Deleting the spotlight's listing (under `FORCE ROW LEVEL SECURITY`) clears the spotlight and keeps the row's
  `tenant_id` and eyebrow.
- As `omnivo_public`: the launched shop's own settings row is read; writing is refused [42501]; once the shop is not
  launched, it reads nothing.

**Nothing is removed** in 29b.1 but the three banner checks, which come back in the same migration.

**Done when:** `pnpm db:migrate` runs on an empty database and on one with 0100; `pnpm --filter @omnivo/db generate`
says "No schema changes"; `pnpm typecheck` passes; `pnpm format` prints no `warn` line; the Classic guard passes.

#### 29b.2: the contracts

> Built and checked on 2026-12-06 on top of 29b.1. Checked: the type check of `contracts`, `api`, `shop`, `app` and
> `admin`; ESLint and Prettier on the changed files; the unit tests of `contracts` (841), `shop` (274), `api` (336),
> `i18n` (21) and the app's storefront tests (51); `pnpm test:openapi` after `pnpm gen:openapi`; three integration
> test files (the public shop, the storefront admin and the shop's tenant-leak tests: 65 passed); the shop's e2e
> suite (50 passed, 2 skipped, unchanged); and the Classic guard (18 of 18).

What changes: the contract fields of 8.1 to 8.8, each with a default; `'bento'` in the registry (way A); the four
dispatchers' `case 'bento':`; the keys for the two new badges. Every place that builds one of these answers (the API,
the shop's mock, a few tests) gets the empty value (`null`, `[]`, `false`), so **every answer stays what it was**.
29b.3 and 29b.4 put the real values in.

**Different from the plan above:**

- The ERP's input and view schemas (`storefront-admin.ts`, `storefront-appearance.ts`: the second name box, the tile
  dialog, the contrast and the "highlight is part of the headline" checks) are not in this part. They come in 29b.5,
  with the admin routes that use them. Why: a view schema with a new field makes the admin service send it, so the
  two belong in the same pull request.
- The home route's `group=product` query comes in 29b.4, where the API reads it. Added here, the controller would take
  a parameter it never uses, and lint refuses an unused parameter. The listing route's `group` is here: it is a field
  of `ShopListingQuery`, which the shop and the API both build, so adding it once saves touching those files twice.
  Until 29b.4 the API answers `group=product` as if it were not there; nothing sends it before 29b.6.
- The filter chip words are `shop.home.organic` and `shop.home.seasonal`, next to `shop.home.offer` (the chip row's
  other words). The plan said `shop.filters.*`, a group that does not exist.

##### The registry

`packages/contracts/src/storefront-designs.ts`:

```diff
@@ -8,7 +8,11 @@ import { z } from 'zod';
 // The designs this code can draw, in the order the ERP's Design card lists them. Adding one: its id
 // here, its entry in SHOP_DESIGNS, its folder in apps/shop/src/designs/ and its case in each
 // dispatcher there (the type check names every dispatcher that misses it).
-export const SHOP_DESIGN_IDS = ['classic'] as const;
+// Step 29b (way A): 'bento' is here before its own pages exist (29c). Until then every dispatcher in
+// apps/shop draws Classic's parts for it, so the ERP's editors and the grouped answer can be tested
+// on a Bento mock. No real shop can be Bento yet: no route writes storefront_settings.design
+// before 29e.
+export const SHOP_DESIGN_IDS = ['classic', 'bento'] as const;
 export type ShopDesignId = (typeof SHOP_DESIGN_IDS)[number];
 
 export const SHOP_DESIGN_DEFAULT: ShopDesignId = 'classic';
@@ -36,20 +40,134 @@ export const SHOP_DESIGN_FEATURES = [
 ] as const;
 export type ShopDesignFeature = (typeof SHOP_DESIGN_FEATURES)[number];
 
+// Step 29b (category_icons): what a category may show as its icon. Keys, not HugeIcons names: each
+// design maps a key to its own icon (Bento: apps/shop/src/designs/bento/category-icons.ts), and an
+// icon's name can change between HugeIcons versions while a key in the DB never does. 'all' is for
+// the "All products" chip. The DB does not check the list (decision 7): the API refuses an unknown
+// key when the ERP saves one, and a read turns a key this code does not know into null
+export const SHOP_CATEGORY_ICONS = [
+  'honey',
+  'oil',
+  'rice',
+  'spice',
+  'tea',
+  'nut',
+  'fruit',
+  'milk',
+  'bakery',
+  'meat',
+  'fish',
+  'baby',
+  'beauty',
+  'medicine',
+  'cleaning',
+  'phone',
+  'clothes',
+  'shoes',
+  'books',
+  'toys',
+  'gifts',
+  'leaf',
+  'jar',
+  'bottle',
+  'sack',
+  'all',
+] as const;
+export type ShopCategoryIcon = (typeof SHOP_CATEGORY_ICONS)[number];
+
+// Step 29b: the soft color behind a category's icon (and a card's photo, in Bento). Names only:
+// each design keeps the colors in its own tokens, so a design can change a shade without touching
+// any shop's data, and the DB never holds a color a tenant could not have picked
+export const SHOP_TINTS = [
+  'green',
+  'honey',
+  'amber',
+  'clay',
+  'olive',
+  'date',
+  'spice',
+  'mint',
+  'walnut',
+] as const;
+export type ShopTint = (typeof SHOP_TINTS)[number];
+
+// Step 29b (8.8): Bento's own options, the four promise cards above its footer. The icons are keys
+// for the same reason as the category icons
+export const SHOP_PROMISE_ICONS = [
+  'origin',
+  'delivery',
+  'payment',
+  'returns',
+  'quality',
+  'support',
+] as const;
+export type ShopPromiseIcon = (typeof SHOP_PROMISE_ICONS)[number];
+
+// Classic has no options of its own. An object (not "no schema"), so every design is read the same
+// way, and z.object strips any key a newer version may have written
+export const classicSettingsSchema = z.object({});
+
+export const bentoSettingsSchema = z.object({
+  // [] = Bento draws the shop's own facts (its zones, free delivery, payment, tracking), so a new
+  // shop never shows four empty cards
+  promises: z
+    .array(
+      z.object({
+        icon: z.enum(SHOP_PROMISE_ICONS),
+        title: z.string().trim().min(1).max(40),
+        line: z.string().trim().max(90),
+      }),
+    )
+    .max(4)
+    .default([]),
+});
+
 export interface ShopDesignDef {
   // public: any shop may pick it. granted: only a shop the Omnivo team granted it to (29e)
   availability: 'public' | 'granted';
   features: readonly ShopDesignFeature[];
-  // The most of each block the design draws (29b's tiles)
+  // Step 29b: the design's own options. A Zod schema, not a TypeScript type: the API checks what
+  // the ERP saves with it, and the public answer reads a stored value through it with .catch, so a
+  // shape an older or a newer version wrote never breaks a shop
+  settings: z.ZodType<Record<string, unknown>>;
+  // The most of each block the design draws: a shop may keep 4 tiles (8.5), and a design draws
+  // only its first `tiles` of them
   limits: { tiles: number };
 }
 
 // `satisfies` fails the type check when an id has no entry; `as const` keeps each entry's literal
-// types. Each design's own settings schema joins its entry in step 29b.
+// types, so SHOP_DESIGNS.bento.settings stays Bento's own schema and not the wide ZodType above.
 export const SHOP_DESIGNS = {
-  classic: { availability: 'public', features: [], limits: { tiles: 0 } },
+  classic: {
+    availability: 'public',
+    features: [],
+    settings: classicSettingsSchema,
+    limits: { tiles: 0 },
+  },
+  bento: {
+    // Decision 1: Sunan Mart's for now; 'public' later lets every shop pick it, with no migration
+    availability: 'granted',
+    features: [
+      'variant_chips',
+      'alt_names',
+      'category_icons',
+      'extra_badges',
+      'tiles',
+      'spotlight',
+      'collection_subtitles',
+      'online_channels',
+      'delivery_slots',
+      'language_switch',
+      'wishlist',
+    ],
+    settings: bentoSettingsSchema,
+    limits: { tiles: 2 },
+  },
 } as const satisfies Record<ShopDesignId, ShopDesignDef>;
 
+export type ClassicSettings = z.infer<typeof classicSettingsSchema>;
+export type BentoSettings = z.infer<typeof bentoSettingsSchema>;
+
 export function isShopDesignId(value: string): value is ShopDesignId {
   return (SHOP_DESIGN_IDS as readonly string[]).includes(value);
 }
@@ -67,11 +185,35 @@ export function designHas(design: ShopDesignId, feature: ShopDesignFeature): boo
   return features.includes(feature);
 }
 
-// The design part of the public shop answer. An answer without it (an older API) is Classic, and
-// an id this shop app does not know (a newer API) is Classic too. Without these two, one unknown
+// Step 29b: the design part of the public shop answer, one member per design with its own settings
+// type, so a design's components get typed settings without a cast (`shop.design.id === 'bento'`
+// narrows `settings` to BentoSettings). Each member reads its settings with .catch: a settings
+// object this version cannot read (an older shape, or a newer one) is the design's defaults, never
+// a failed answer.
+const designAnswerSchema = z.discriminatedUnion('id', [
+  z.object({
+    id: z.literal('classic'),
+    settings: classicSettingsSchema.catch(() => classicSettingsSchema.parse({})),
+  }),
+  z.object({
+    id: z.literal('bento'),
+    settings: bentoSettingsSchema.catch(() => bentoSettingsSchema.parse({})),
+  }),
+]);
+
+const CLASSIC_ANSWER = { id: 'classic', settings: {} } as const;
+
+// An answer without a design (an API from before 29a) is Classic, and so is an id this shop app does
+// not know (a newer API): .catch takes both, because both fail the union. Without it, one unknown
 // value would fail the shop's parse of the answer (shop-api.ts → readAnswer) for every shopper.
-export const shopDesignSchema = z
-  .object({ id: z.enum(SHOP_DESIGN_IDS).catch(SHOP_DESIGN_DEFAULT) })
-  .default({ id: SHOP_DESIGN_DEFAULT });
+// 29a's answer, { id } with no settings, still reads: the member's settings catch the missing value.
+export const shopDesignSchema = designAnswerSchema.catch(CLASSIC_ANSWER);
 
 export type ShopDesign = z.infer<typeof shopDesignSchema>;
+
+// The design part as the API and the mock build it: the design, and whatever its settings row holds
+// (or {} when the shop has none). The same parse as the shop's, so the API never sends settings
+// that the shop would read differently
+export function shopDesignOf(id: ShopDesignId, settings: unknown): ShopDesign {
+  return shopDesignSchema.parse({ id, settings });
+}
```

Why it is written this way:

- **`'bento'` joins `SHOP_DESIGN_IDS` now** (way A, 8.0). `ShopDesignId` becomes `'classic' | 'bento'`, so the type
  check names every `switch` that has no `case 'bento':` (the four dispatchers below). It is safe: no route writes
  `storefront_settings.design` before 29e, so no real shop can become Bento.
- **Icons, tints and promise icons are keys** (`'honey'`), never HugeIcons names or colors. An icon's name can change
  between HugeIcons versions, and a shade belongs to a design's tokens. A key in the DB never changes.
- **`settings` is a Zod schema** on each entry, typed `z.ZodType<Record<string, unknown>>` in `ShopDesignDef`. The
  API checks what the ERP saves with it (29b.5), and the public answer reads a stored value through it. `as const
  satisfies` keeps `SHOP_DESIGNS.bento.settings` as Bento's own schema, not the wide type.
- **`classicSettingsSchema` is `z.object({})`**, not "no schema": every design is read the same way, and a Zod object
  drops keys it does not know, so a key a newer version wrote never reaches the page.
- **The design part of the answer is a discriminated union on `id`.** `shop.design.id === 'bento'` then narrows
  `settings` to `BentoSettings`, so Bento's components (29c) need no cast.
- **Each member reads its settings with `.catch(() => schema.parse({}))`.** Settings saved by an older version (or a
  newer one) that this code cannot read become the design's defaults. The design itself is kept: a broken promise card
  must not turn a Bento shop into a Classic one. A function, not a value, so each failed parse gets its own object.
- **The whole union has `.catch(CLASSIC_ANSWER)`.** It takes the two cases 29a's `.default` and `.catch` took: no
  design at all (an API from before 29a) and an id this shop app does not know (a newer API). Both fail the union, so
  one `.catch` covers both. 29a's answer, `{ id: 'classic' }` with no settings, still reads: the member's settings
  catch the missing value.
- **`shopDesignOf(id, settings)`** is how the API and the mock build the design part. It runs the same parse as the
  shop, so the API can never send settings the shop would read another way.

##### The public answer

`packages/contracts/src/storefront.ts`:

```diff
@@ -6,7 +6,7 @@ import { isMoneyAmount } from './money.js';
 import { pageOf } from './pagination.js';
 import { LANGUAGE_CODES } from './preferences.js';
 import { isTimeZone } from './settings.js';
-import { shopDesignSchema } from './storefront-designs.js';
+import { SHOP_CATEGORY_ICONS, SHOP_TINTS, shopDesignSchema } from './storefront-designs.js';
 
 // Step 26a: what the public shop reads. Today the shop's mock data has this shape; from step 26b on,
 // the public API (/public/v1) sends exactly this, so the pages never change when the data goes live.
@@ -81,23 +81,68 @@ export const shopCategorySchema = z.object({
   name: z.string().min(1),
   // null for a top category; the filter row shows the top ones and opens their children
   parentId: z.string().min(1).nullable(),
+  // Step 29b (alt_names): a second name under the name, for example in Bangla. Every new field
+  // here has a default, so an answer from an API without it (a deploy in progress) still reads
+  altName: z.string().min(1).nullable().default(null),
+  // Step 29b (category_icons): keys, drawn by each design in its own way. A key this shop app does
+  // not know (a newer API) is null, never a failed answer: .catch, like the badges below. null =
+  // the design's own choice (Bento picks a tint by the category's position)
+  icon: z.enum(SHOP_CATEGORY_ICONS).nullable().catch(null).default(null),
+  tint: z.enum(SHOP_TINTS).nullable().catch(null).default(null),
 });
 
-export const SHOP_BADGES = ['most_picked', 'new', 'buy_one_get_one'] as const;
+// Step 29b (extra_badges): 'organic' and 'seasonal' joined. A shop app from before 29b drops them
+// (29a's tolerant parse below), and the ERP offers them only to a design that draws them
+export const SHOP_BADGES = [
+  'most_picked',
+  'new',
+  'buy_one_get_one',
+  'organic',
+  'seasonal',
+] as const;
 
 function isShopBadge(value: unknown): boolean {
   return typeof value === 'string' && (SHOP_BADGES as readonly string[]).includes(value);
 }
 
+// Step 29b: the badges only a design with `extra_badges` draws. The ERP's listing editor offers
+// them only to such a shop, so a Classic shop's staff never tick a badge their shop never shows
+const SHOP_EXTRA_BADGES: readonly string[] = ['organic', 'seasonal'];
+
+export function isExtraBadge(badge: (typeof SHOP_BADGES)[number]): boolean {
+  return SHOP_EXTRA_BADGES.includes(badge);
+}
+
 export const shopDiscountSchema = z.discriminatedUnion('kind', [
   z.object({ kind: z.literal('amount'), value: shopMoneySchema }),
   z.object({ kind: z.literal('percent'), value: z.number().int().min(1).max(99) }),
 ]);
 
+// Step 29b (variant_chips): one size of a product on a grouped card. It is a listing (its own id,
+// page and price), so the cart, the quote and the order never learn about groups: picking a chip
+// only changes which listing id "Add" sends
+export const shopListingOptionSchema = z.object({
+  listingId: z.string().min(1),
+  slug: z.string().min(1),
+  // The listing's pack size, else its variant's option values ("Red / XL"); never empty, because
+  // an empty chip cannot be read or clicked
+  label: z.string().min(1),
+  price: shopMoneySchema,
+  compareAtPrice: shopMoneySchema.nullable(),
+  discount: shopDiscountSchema.nullable(),
+  inStock: z.boolean(),
+});
+
+// Step 29b: a card shows at most this many sizes. More would not fit on a card's two chip rows,
+// and a product with more variants than that is not sold by size
+export const SHOP_LISTING_OPTIONS_MAX = 8;
+
 export const shopListingSchema = z.object({
   id: z.string().min(1),
   slug: z.string().min(1),
   name: z.string().min(1),
+  // Step 29b (alt_names): the second name under the name. null = none
+  altName: z.string().min(1).nullable().default(null),
   // The pack size printed under the name ("500ml", "90(±)10gm"): words for people, not a quantity
   packSize: z.string(),
   images: z.array(shopImageSchema).min(1),
@@ -115,6 +160,10 @@ export const shopListingSchema = z.object({
   ),
   inStock: z.boolean(),
   categoryId: z.string().min(1),
+  // Step 29b (variant_chips): the product's published listings in its variants' order, this one
+  // included. [] when the product has one listing, or the request did not ask for groups
+  // (group=product), so a Classic shop's answer stays what it was
+  options: z.array(shopListingOptionSchema).max(SHOP_LISTING_OPTIONS_MAX).default([]),
 });
 
 // The big banner at the top of the home page. Desktop and phone draw it differently (CLAUDE.md →
@@ -135,6 +184,13 @@ export const heroBannerSchema = z.object({
     button: hexColorSchema,
     buttonText: hexColorSchema,
   }),
+  // Step 29b (spotlight): a part of the headline drawn in highlightColor ("Pure honey, straight
+  // from the hive"). The two come together or not at all (a DB check), and the API checks that the
+  // part is in the headline. Classic ignores both, and tileImage
+  headlineHighlight: z.string().min(1).nullable().default(null),
+  highlightColor: hexColorSchema.nullable().default(null),
+  // The hero's square picture, for a design that draws the hero as a tile (Bento). null = none
+  tileImage: shopImageSchema.nullable().default(null),
 });
 
 // A banner that is only a picture ("Mega Sale"): its words are part of the image
@@ -146,9 +202,32 @@ export const imageBannerSchema = z.object({
   phoneImage: shopImageSchema,
 });
 
+// Step 29b (tiles): a small bento block beside the hero ("Honey week"): words on a color, an
+// optional picture and a link. Never one of the home blocks below, so Classic's block list cannot
+// change. The text color keeps 4.5:1 on the background (the API checks it with contrastRatio when
+// the ERP saves the tile)
+export const shopTileSchema = z.object({
+  id: z.string().min(1),
+  kind: z.literal('tile'),
+  href: linkSchema,
+  eyebrow: z.string().min(1).nullable(),
+  headline: z.string().min(1),
+  colors: z.object({
+    background: hexColorSchema,
+    text: hexColorSchema,
+  }),
+  image: shopImageSchema.nullable(),
+});
+
+// Step 29b: a shop keeps at most this many tiles; a design draws only its own limit of them
+// (SHOP_DESIGNS[id].limits.tiles, Bento 2), so a later design can draw more with no migration
+export const SHOP_TILES_MAX = 4;
+
 export const shopCollectionSchema = z.object({
   id: z.string().min(1),
   title: z.string().min(1),
+  // Step 29b (collection_subtitles): a line under the title ("Most loved this week"). null = none
+  subtitle: z.string().min(1).nullable().default(null),
   // 'fire': the flame icon after the title, in place of the 🔥 the design used
   icon: z.enum(['fire']).nullable(),
   listings: z.array(shopListingSchema).min(1),
@@ -167,6 +246,20 @@ export const shopHomeSchema = z.object({
       z.object({ kind: z.literal('collection'), collection: shopCollectionSchema }),
     ]),
   ),
+  // Step 29b (tiles): in the tenant's order. [] for a shop with none, and in every answer of an API
+  // from before 29b
+  tiles: z.array(shopTileSchema).max(SHOP_TILES_MAX).default([]),
+  // Step 29b (spotlight): the one listing a design shows large, with the words above it. null when
+  // the tenant picked none, or picked a listing that is a draft or out of the shop now: the design
+  // then draws its own fallback (Bento: the first listing of the first collection)
+  spotlight: z
+    .object({
+      // null = the design's own word ("Best seller")
+      eyebrow: z.string().min(1).max(30).nullable(),
+      listing: shopListingSchema,
+    })
+    .nullable()
+    .default(null),
 });
 
 export type ShopImage = z.infer<typeof shopImageSchema>;
@@ -176,6 +269,8 @@ export type ShopCategory = z.infer<typeof shopCategorySchema>;
 export type ShopBadge = (typeof SHOP_BADGES)[number];
 export type ShopDiscount = z.infer<typeof shopDiscountSchema>;
 export type ShopListing = z.infer<typeof shopListingSchema>;
+export type ShopListingOption = z.infer<typeof shopListingOptionSchema>;
+export type ShopTile = z.infer<typeof shopTileSchema>;
 export type HeroBanner = z.infer<typeof heroBannerSchema>;
 export type ImageBanner = z.infer<typeof imageBannerSchema>;
 export type ShopCollection = z.infer<typeof shopCollectionSchema>;
@@ -813,6 +908,12 @@ export const shopListingQuerySchema = z
     inStock: z.boolean(),
     // Only listings on sale: with a discount ribbon or a struck-out price (the "Offer" chip)
     offer: z.boolean(),
+    // Step 29b (extra_badges): only listings with this badge (a design's "Organic" chip). null: any
+    badge: z.enum(SHOP_BADGES).nullable(),
+    // Step 29b (variant_chips): one card per product, with its sizes in `options`. Not from the
+    // address: the page sets it when the shop's design draws chips, so a Classic shop never asks.
+    // Part of the query because a grouped page and an ungrouped one have different cursors
+    group: z.boolean(),
     // Where the previous answer stopped (pagination.ts: opaque, only the source reads it). null:
     // the first page
     cursor: z.string().min(1).max(512).nullable(),
@@ -1036,6 +1137,13 @@ export const publicListingParamsSchema = z
     maxPrice: shopPriceFilterSchema.optional(),
     inStock: z.literal('1').optional(),
     offer: z.literal('1').optional(),
+    // Step 29b. An unknown badge is a 400 here, unlike in the shop's address: only the shop's server
+    // calls this route, and it sends only the badges it read with SHOP_BADGES
+    badge: z.enum(SHOP_BADGES).optional(),
+    // 'product', not '1': it says what the cards are grouped by, so a later grouping (a pack,
+    // "Sell a pack in the shop") can be another value. Taken from 29b.2 on; the API groups from
+    // 29b.4, and until then answers as without it (nothing sends it before 29b.6)
+    group: z.literal('product').optional(),
     cursor: z.string().min(1).max(512).optional(),
   })
   // The same rule as shopListingQuerySchema, so a wrong pair is a 400 at the door, not a ZodError
@@ -1063,6 +1171,8 @@ export function listingQueryFromParams(
     maxPrice: params.maxPrice ?? null,
     inStock: params.inStock === '1',
     offer: params.offer === '1',
+    badge: params.badge ?? null,
+    group: params.group === 'product',
     cursor: params.cursor ?? null,
   };
 }
@@ -1078,6 +1188,8 @@ export function listingParamsFromQuery(query: ShopListingQuery): PublicListingPa
   if (query.maxPrice !== null) params.maxPrice = query.maxPrice;
   if (query.inStock) params.inStock = '1';
   if (query.offer) params.offer = '1';
+  if (query.badge !== null) params.badge = query.badge;
+  if (query.group) params.group = 'product';
   if (query.cursor !== null) params.cursor = query.cursor;
   return params;
 }
```

Why it is written this way:

- **Every new answer field has a default** (`.default(null)`, `.default([])`). During a deploy the shop and the API
  are not updated at the same moment. A new shop reading an old API's answer then gets the empty value, never a
  failed parse. The output type still has the field (`altName: string | null`), so the pages never handle `undefined`.
- **`icon` and `tint` use `.catch(null)` before `.default(null)`.** A key added in a later version (a newer API) is
  `null` here, like 29a's badges: one unknown value must never fail the answer for every shopper on the server.
- **`.min(1)` on the second name, the subtitle, the eyebrow and the highlight**: the same rule as the DB's
  `BETWEEN 1 AND …` checks. "None" is always `null`, never `''`, so a page never draws an empty line.
- **`shopListingOptionSchema` is a listing** (its own id, slug, price, sale and stock), not a "size" object. Picking a
  chip only changes which listing id "Add" sends, so the cart, the quote, the order and the couriers never learn about
  groups. `label` is `.min(1)`: an empty chip cannot be read or clicked.
- **`options` is at most 8** (`SHOP_LISTING_OPTIONS_MAX`), and `[]` unless the request asked for groups. The product
  page extends the card's schema, so it gets `options` too (8.1: the page always has them, from 29b.4).
- **`SHOP_BADGES` gets `'organic'` and `'seasonal'`.** A shop app from before 29b drops them (29a's tolerant parse),
  so the order of deploys does not matter. `isExtraBadge()` lets the ERP keep them out of a Classic shop's editor.
- **The tile is its own schema and never one of `blocks`.** Classic draws `blocks` in a loop; a tile there would show
  up in a Classic shop. `colors.text` keeps 4.5:1 on `colors.background`, but that is checked when the ERP saves a tile
  (29b.5), not on every read: the answer is the API's own writing.
- **`tiles` is at most 4** (`SHOP_TILES_MAX`). A design draws its own limit of them (`SHOP_DESIGNS[id].limits.tiles`,
  Bento 2), so a later design can draw more with no migration.
- **`spotlight` is `null`** when the tenant picked no listing, or picked one that is a draft or out of the shop now.
  The design then draws its fallback, so a shop never shows a broken spotlight.
- **The query's `badge` is `z.enum(SHOP_BADGES)`** in both shapes. On the API's querystring an unknown badge is a 400:
  only the shop's server calls that route, and it sends only badges it read with `SHOP_BADGES`. The shop's own address
  stays lenient (29b.6 drops an unknown one, like an unknown sort).
- **`group` is `z.boolean()` in `ShopListingQuery` and `'product'` on the querystring.** It is in the query object
  because a grouped page and an ungrouped one have different cursors. It is not read from the shop's address: the
  page sets it from the design. `'product'`, not `'1'`, says what the cards are grouped by, so a later grouping (packs,
  from "Sell a pack in the shop") can be another value.
- `listingQueryFromParams` and `listingParamsFromQuery` add the two fields. The second writes a value only when it is
  set, so the first page of `/c/all` is still the plain address: one cache entry for every shopper.

Then regenerate the OpenAPI file, which CI compares with the contracts (`pnpm test:openapi`):

```sh
pnpm --filter @omnivo/contracts gen:openapi
```

##### Contract tests

`packages/contracts/src/storefront-designs.spec.ts`:

```diff
@@ -1,6 +1,16 @@
 import { describe, expect, it } from 'vitest';
 
-import { publicShopSchema, shopListingSchema } from './storefront.js';
+import {
+  heroBannerSchema,
+  publicListingParamsSchema,
+  publicShopSchema,
+  shopCategorySchema,
+  shopCollectionSchema,
+  shopHomeSchema,
+  shopListingSchema,
+  shopProductSchema,
+  shopTileSchema,
+} from './storefront.js';
 import {
   designHas,
   SHOP_DESIGN_DEFAULT,
@@ -9,6 +19,7 @@ import {
   SHOP_DESIGN_IDS,
   SHOP_DESIGNS,
   shopDesignIdOf,
+  shopDesignOf,
 } from './storefront-designs.js';
 import { storefrontSettingsSchema } from './storefront-admin.js';
 
@@ -65,7 +76,7 @@ describe('design registry', () => {
 describe('the design in the public shop answer', () => {
   // An older API sends no design: the shop draws Classic instead of failing
   it('reads a missing design as Classic', () => {
-    expect(publicShopSchema.parse(SHOP).design).toEqual({ id: 'classic' });
+    expect(publicShopSchema.parse(SHOP).design).toEqual({ id: 'classic', settings: {} });
   });
 
   // A newer API knows a design this shop app does not: Classic, never a failed answer for every
@@ -73,19 +84,22 @@ describe('the design in the public shop answer', () => {
   it('reads an unknown design as Classic', () => {
     expect(publicShopSchema.parse({ ...SHOP, design: { id: 'aurora' } }).design).toEqual({
       id: 'classic',
+      settings: {},
     });
   });
 
+  // 29a's API sends { id } with no settings
   it('keeps a design it knows', () => {
     expect(publicShopSchema.parse({ ...SHOP, design: { id: 'classic' } }).design).toEqual({
       id: 'classic',
+      settings: {},
     });
   });
 });
 
 describe('badges a shop does not know yet', () => {
   it('drops them and keeps the rest in their order', () => {
-    const card = shopListingSchema.parse({ ...CARD, badges: ['organic', 'new', 'most_picked'] });
+    const card = shopListingSchema.parse({ ...CARD, badges: ['halal', 'new', 'most_picked'] });
     expect(card.badges).toEqual(['new', 'most_picked']);
   });
 
@@ -124,3 +138,204 @@ describe('the design in the ERP settings answer', () => {
     );
   });
 });
+
+// ---------------------------------------------------------------------------------------------
+// Step 29b: the shared data (docs/step-29-storefront-designs.en.md, section 8)
+
+describe('Bento in the registry', () => {
+  it('is granted, uses every feature and draws two tiles', () => {
+    expect(SHOP_DESIGN_IDS).toContain('bento');
+    expect(SHOP_DESIGNS.bento.availability).toBe('granted');
+    for (const feature of SHOP_DESIGN_FEATURES) expect(designHas('bento', feature)).toBe(true);
+    expect(SHOP_DESIGNS.bento.limits.tiles).toBe(2);
+  });
+});
+
+describe("Bento's settings in the public answer", () => {
+  const PROMISE = { icon: 'delivery', title: 'Same-day delivery', line: 'Inside Sylhet city' };
+
+  it('keeps settings it can read', () => {
+    const design = publicShopSchema.parse({
+      ...SHOP,
+      design: { id: 'bento', settings: { promises: [PROMISE] } },
+    }).design;
+    expect(design).toEqual({ id: 'bento', settings: { promises: [PROMISE] } });
+    // The union narrows: Bento's settings are typed with no cast
+    if (design.id === 'bento') expect(design.settings.promises[0]?.title).toBe('Same-day delivery');
+  });
+
+  // A shape an older or a newer version wrote: the defaults, never a failed answer
+  it("reads settings it cannot read as Bento's defaults, and keeps Bento", () => {
+    const broken = { promises: [{ ...PROMISE, icon: 'rocket' }] };
+    expect(
+      publicShopSchema.parse({ ...SHOP, design: { id: 'bento', settings: broken } }).design,
+    ).toEqual({ id: 'bento', settings: { promises: [] } });
+    expect(publicShopSchema.parse({ ...SHOP, design: { id: 'bento' } }).design).toEqual({
+      id: 'bento',
+      settings: { promises: [] },
+    });
+  });
+
+  it('builds the same answer on the server (shopDesignOf)', () => {
+    expect(shopDesignOf('bento', {})).toEqual({ id: 'bento', settings: { promises: [] } });
+    expect(shopDesignOf('classic', { promises: [PROMISE] })).toEqual({
+      id: 'classic',
+      settings: {},
+    });
+  });
+});
+
+describe('the new fields read from an API without them', () => {
+  const CATEGORY = { id: 'cat-honey', slug: 'honey', name: 'Honey', parentId: null };
+
+  it('gives a category no second name, icon or tint', () => {
+    expect(shopCategorySchema.parse(CATEGORY)).toEqual({
+      ...CATEGORY,
+      altName: null,
+      icon: null,
+      tint: null,
+    });
+  });
+
+  it('gives a card no second name and no sizes', () => {
+    expect(shopListingSchema.parse(CARD)).toMatchObject({ altName: null, options: [] });
+  });
+
+  it('gives the hero no highlight and no square picture', () => {
+    const hero = heroBannerSchema.parse({
+      id: 'ban-hero',
+      kind: 'hero',
+      href: '/c/all?offer=1',
+      headline: 'Pure honey from the Sundarbans',
+      line: null,
+      eyebrow: null,
+      buttonLabel: 'Shop now',
+      desktopImage: { url: '/mock/hero.webp', alt: 'Honey jars' },
+      phoneImage: { url: '/mock/hero-phone.webp', alt: 'Honey jars' },
+      colors: { background: '#eee0d8', panel: '#8b471f', button: '#ffffff', buttonText: '#8b471f' },
+    });
+    expect(hero).toMatchObject({ headlineHighlight: null, highlightColor: null, tileImage: null });
+  });
+
+  it('gives a collection no subtitle, and the home page no tiles and no spotlight', () => {
+    const collection = { id: 'col-1', title: 'Hot & trending', icon: 'fire', listings: [CARD] };
+    expect(shopCollectionSchema.parse(collection).subtitle).toBeNull();
+    const home = shopHomeSchema.parse({
+      hero: null,
+      featured: [],
+      hasMoreFeatured: false,
+      blocks: [],
+    });
+    expect(home).toMatchObject({ tiles: [], spotlight: null });
+  });
+});
+
+describe('values a shop app does not know yet', () => {
+  it('reads an unknown icon or tint as none, not a failed answer', () => {
+    const category = shopCategorySchema.parse({
+      id: 'cat-honey',
+      slug: 'honey',
+      name: 'Honey',
+      parentId: null,
+      icon: 'beehive',
+      tint: 'teal',
+    });
+    expect(category).toMatchObject({ icon: null, tint: null });
+  });
+
+  it('keeps a known icon and tint', () => {
+    const category = shopCategorySchema.parse({
+      id: 'cat-honey',
+      slug: 'honey',
+      name: 'Honey',
+      parentId: null,
+      icon: 'honey',
+      tint: 'amber',
+    });
+    expect(category).toMatchObject({ icon: 'honey', tint: 'amber' });
+  });
+
+  it('keeps the two new badges', () => {
+    const card = shopListingSchema.parse({ ...CARD, badges: ['organic', 'seasonal'] });
+    expect(card.badges).toEqual(['organic', 'seasonal']);
+  });
+});
+
+describe('sizes on a card', () => {
+  const OPTION = {
+    listingId: 'lst-honey-500',
+    slug: 'sundarban-honey-500g',
+    label: '500 g',
+    price: '340',
+    compareAtPrice: null,
+    discount: null,
+    inStock: true,
+  };
+
+  it('takes up to eight, and no empty label', () => {
+    const many = Array.from({ length: 9 }, (_, index) => ({
+      ...OPTION,
+      listingId: `l-${String(index)}`,
+    }));
+    expect(shopListingSchema.safeParse({ ...CARD, options: many.slice(0, 8) }).success).toBe(true);
+    expect(shopListingSchema.safeParse({ ...CARD, options: many }).success).toBe(false);
+    const empty = [{ ...OPTION, label: '' }];
+    expect(shopListingSchema.safeParse({ ...CARD, options: empty }).success).toBe(false);
+  });
+
+  // The product page extends the card, so it has them too
+  it('is on the product page as well', () => {
+    const product = shopProductSchema.parse({
+      ...CARD,
+      sku: 'NFW-150',
+      unitName: 'Piece',
+      descriptionHtml: '',
+      seo: { title: 'Neem face wash', description: '' },
+      options: [OPTION],
+    });
+    expect(product.options).toEqual([OPTION]);
+  });
+});
+
+describe('a tile', () => {
+  const TILE = {
+    id: 'ban-tile',
+    kind: 'tile',
+    href: '/c/honey',
+    eyebrow: 'Honey week',
+    headline: 'Raw honey, 10% off',
+    colors: { background: '#f4e4bc', text: '#3b2a0b' },
+    image: null,
+  };
+
+  it('reads', () => {
+    expect(shopTileSchema.parse(TILE)).toEqual(TILE);
+  });
+
+  // The link comes from the tenant and ends up in an <a href>
+  it('refuses a link that is not a path or https', () => {
+    const href = 'javascript:alert(1)';
+    expect(shopTileSchema.safeParse({ ...TILE, href }).success).toBe(false);
+  });
+
+  it('caps the home page at four, and the spotlight word at 30', () => {
+    const base = { hero: null, featured: [], hasMoreFeatured: false, blocks: [] };
+    const tiles = Array.from({ length: 5 }, (_, index) => ({ ...TILE, id: `t-${String(index)}` }));
+    expect(shopHomeSchema.safeParse({ ...base, tiles: tiles.slice(0, 4) }).success).toBe(true);
+    expect(shopHomeSchema.safeParse({ ...base, tiles }).success).toBe(false);
+    const spotlight = { eyebrow: 'x'.repeat(31), listing: CARD };
+    expect(shopHomeSchema.safeParse({ ...base, spotlight }).success).toBe(false);
+  });
+});
+
+describe('the badge and group queries', () => {
+  it('takes a badge it knows, and refuses one it does not', () => {
+    expect(publicListingParamsSchema.parse({ badge: 'organic' }).badge).toBe('organic');
+    expect(publicListingParamsSchema.safeParse({ badge: 'halal' }).success).toBe(false);
+  });
+
+  it("groups only by 'product'", () => {
+    expect(publicListingParamsSchema.parse({ group: 'product' }).group).toBe('product');
+    expect(publicListingParamsSchema.safeParse({ group: '1' }).success).toBe(false);
+  });
+});
```

- 29a's test of "a badge this shop does not know" used `'organic'`, which is a known badge now; it uses `'halal'`.
- The design tests now expect `settings: {}`: the answer always has its settings.
- The new tests check each default (an answer from an API without the field), the tolerant icon and tint, Bento's
  entry, Bento's settings (kept, broken, missing), the limits (8 sizes, 4 tiles, a 30-letter eyebrow), that a tile's
  link cannot be `javascript:`, and the two query fields. `String(index)` in the template literals: ESLint's
  `restrict-template-expressions` refuses a number there.

`packages/contracts/src/storefront.spec.ts`, where older tests compare a whole answer or a whole query, so they get
the new fields:

```diff
@@ -54,6 +54,7 @@ const NEEM_PRODUCT = {
   id: NEEM,
   slug: 'himalaya-purifying-neem-face-wash-150ml',
   name: 'Himalaya Purifying Neem Face Wash 150ml',
+  altName: null,
   packSize: '150ml',
   images: [{ url: '/mock/products/neem.png', alt: 'Himalaya Purifying Neem Face Wash 150ml' }],
   price: '229',
@@ -63,6 +64,7 @@ const NEEM_PRODUCT = {
   badges: ['most_picked'],
   inStock: true,
   categoryId: 'cat-cosmetics',
+  options: [],
   sku: 'MD2346',
   unitName: 'Piece',
   descriptionHtml: '<section><h2>Key Benefits</h2><ul><li>Controls excess oil</li></ul></section>',
@@ -80,7 +82,7 @@ describe('public shop', () => {
     address: 'Zindabazar, Sylhet 3100',
     social: { facebook: null, instagram: null, x: null, linkedin: null },
     pages: ['terms', 'contact'],
-    design: { id: 'classic' },
+    design: { id: 'classic', settings: {} },
   };
 
   it('takes the workspace time zone', () => {
@@ -475,6 +477,8 @@ describe('listing query', () => {
     maxPrice: '500',
     inStock: true,
     offer: false,
+    badge: null,
+    group: false,
     cursor: null,
   };
 
@@ -688,6 +692,8 @@ describe('public API', () => {
     maxPrice: null,
     inStock: false,
     offer: false,
+    badge: null,
+    group: false,
     cursor: null,
   } as const;
 
@@ -704,10 +710,12 @@ describe('public API', () => {
       maxPrice: '500',
       inStock: true,
       offer: true,
+      badge: 'organic',
+      group: true,
       cursor: 'eyJwIjoiMjI5In0',
     } as const;
     const params = publicListingParamsSchema.parse(listingParamsFromQuery(query));
-    expect(params).toMatchObject({ inStock: '1', offer: '1' });
+    expect(params).toMatchObject({ inStock: '1', offer: '1', badge: 'organic', group: 'product' });
     expect(listingQueryFromParams(params)).toEqual(query);
   });
 
```

##### The words

The shop's words, `packages/i18n/src/locales/shop/en.ts` and `bn.ts`:

```diff
@@ -26,6 +26,9 @@ export const shopEn = {
     categoryFilters: 'Filter the products',
     all: 'All',
     offer: 'Offer',
+    // Step 29b (extra_badges): chips of a design that filters by the two new badges (badge=)
+    organic: 'Organic',
+    seasonal: 'Seasonal',
     allFilter: 'All Filter',
     sortBy: 'Sort By',
     featured: 'Featured Products',
@@ -46,6 +49,10 @@ export const shopEn = {
       most_picked: 'Most Picked',
       new: 'NEW',
       buy_one_get_one: 'Buy 1 Get 1',
+      // Step 29b: Classic's badge draws any badge by its key, so every badge needs one. Classic
+      // never gets these two: the ERP offers them only to a design with `extra_badges`
+      organic: 'Organic',
+      seasonal: 'Seasonal',
     },
   },
   // The product page (/p/<slug>)
```

```diff
@@ -24,6 +24,8 @@ export const shopBn: ShopMessages = {
     categoryFilters: 'পণ্য বাছাই করুন',
     all: 'সব',
     offer: 'অফার',
+    organic: 'অর্গানিক',
+    seasonal: 'মৌসুমি',
     allFilter: 'সব ফিল্টার',
     sortBy: 'সাজান',
     featured: 'বাছাই করা পণ্য',
@@ -42,6 +44,8 @@ export const shopBn: ShopMessages = {
       most_picked: 'সবচেয়ে জনপ্রিয়',
       new: 'নতুন',
       buy_one_get_one: '১টি কিনলে ১টি ফ্রি',
+      organic: 'অর্গানিক',
+      seasonal: 'মৌসুমি',
     },
   },
   product: {
```

Classic's badge (`ListingMarks.astro`) draws any badge with ``t(`shop.card.badge.${badge}`)``. With the two new
values in `SHOP_BADGES`, the type check fails until both keys exist, even though Classic never gets them. No Classic
markup changes.

The ERP's words, `packages/i18n/src/locales/en.ts` and `bn.ts` (the listing editor labels each badge the same way):

```diff
@@ -5346,7 +5346,14 @@ export const en = {
     viewShop: 'View shop',
     needsConnection: 'The shop’s menu works on the server. Connect to the internet to use it.',
     statuses: { published: 'In the shop', draft: 'Draft' },
-    badges: { most_picked: 'Most Picked', new: 'New', buy_one_get_one: 'Buy 1 Get 1' },
+    badges: {
+      most_picked: 'Most Picked',
+      new: 'New',
+      buy_one_get_one: 'Buy 1 Get 1',
+      // Step 29b: offered only to a design with `extra_badges` (29b.5)
+      organic: 'Organic',
+      seasonal: 'Seasonal',
+    },
     // Step 27d (decision 9): "Pay online" in place of Figma's "Mobile Banking", because
     // SSLCommerz's page takes cards and internet banking too. The checkbox in Shop settings
     // says what the shopper is offered
```

```diff
@@ -4975,7 +4975,13 @@ export const bn: Messages = {
     viewShop: 'শপ দেখুন',
     needsConnection: 'শপের মেনু সার্ভারে চলে। ব্যবহার করতে ইন্টারনেটে যুক্ত হন।',
     statuses: { published: 'শপে আছে', draft: 'ড্রাফট' },
-    badges: { most_picked: 'সবচেয়ে জনপ্রিয়', new: 'নতুন', buy_one_get_one: '১টি কিনলে ১টি ফ্রি' },
+    badges: {
+      most_picked: 'সবচেয়ে জনপ্রিয়',
+      new: 'নতুন',
+      buy_one_get_one: '১টি কিনলে ১টি ফ্রি',
+      organic: 'অর্গানিক',
+      seasonal: 'মৌসুমি',
+    },
     payments: { cod: 'ক্যাশ অন ডেলিভারি', online: 'অনলাইনে পেমেন্ট' },
     orderPayments: { cod: 'ক্যাশ অন ডেলিভারি', online: 'অনলাইনে পেমেন্ট হয়েছে' },
     moveUp: 'উপরে সরান',
```

##### The ERP: keep the new badges out for now

`apps/app/src/routes/storefront-listing.tsx`:

```diff
@@ -14,6 +14,7 @@ import { HugeiconsIcon } from '@hugeicons/react';
 import { zodResolver } from '@hookform/resolvers/zod';
 import {
   contractErrorMap,
+  isExtraBadge,
   routes,
   sectionsSummary,
   SHOP_BADGES,
@@ -453,7 +454,9 @@ function ListingEditor({ listing }: { listing: StorefrontListing }) {
                 render={({ field }) => (
                   <CheckboxGroup
                     legend={t('storefront.listing.badges')}
-                    options={SHOP_BADGES.map((badge) => ({
+                    // Step 29b: the extra badges wait for 29b.5, which offers them to a design
+                    // with `extra_badges` (useDesignHas). Until then no design here draws them
+                    options={SHOP_BADGES.filter((badge) => !isExtraBadge(badge)).map((badge) => ({
                       value: badge,
                       label: t(`storefront.badges.${badge}`),
                     }))}
```

Without this line the listing editor would offer Organic and Seasonal to every shop at once, because it lists
`SHOP_BADGES`. 29b.5 replaces the filter with `useDesignHas('extra_badges')`.

##### The shop: Bento draws Classic for now

The four dispatchers get the same `case`. `apps/shop/src/layouts/ShopLayout.astro`:

```diff
@@ -16,6 +16,11 @@ function layoutFor(id: ShopDesignId) {
   switch (id) {
     case 'classic':
       return ClassicLayout;
+    // Step 29b (way A): Bento is in the registry before its own frame exists, so the ERP and
+    // the grouped answer can be tested on a Bento mock. Until 29c it draws Classic's. A case of its
+    // own, not one more label on Classic's: 29c then changes only this line
+    case 'bento':
+      return ClassicLayout;
     default: {
       const missing: never = id;
       return missing;
```

`apps/shop/src/designs/HomeBody.astro`, `ListBody.astro` and `ProductBody.astro`:

```diff
@@ -13,6 +13,11 @@ function bodyFor(id: ShopDesignId) {
   switch (id) {
     case 'classic':
       return ClassicHomeBody;
+    // Step 29b (way A): Bento is in the registry before its own home page exists, so the ERP and
+    // the grouped answer can be tested on a Bento mock. Until 29c it draws Classic's. A case of its
+    // own, not one more label on Classic's: 29c then changes only this line
+    case 'bento':
+      return ClassicHomeBody;
     default: {
       const missing: never = id;
       return missing;
```

```diff
@@ -13,6 +13,11 @@ function bodyFor(id: ShopDesignId) {
   switch (id) {
     case 'classic':
       return ListingView;
+    // Step 29b (way A): Bento is in the registry before its own list exists, so the ERP and
+    // the grouped answer can be tested on a Bento mock. Until 29c it draws Classic's. A case of its
+    // own, not one more label on Classic's: 29c then changes only this line
+    case 'bento':
+      return ListingView;
     default: {
       const missing: never = id;
       return missing;
```

```diff
@@ -12,6 +12,11 @@ function bodyFor(id: ShopDesignId) {
   switch (id) {
     case 'classic':
       return ClassicProductBody;
+    // Step 29b (way A): Bento is in the registry before its own product page exists, so the ERP and
+    // the grouped answer can be tested on a Bento mock. Until 29c it draws Classic's. A case of its
+    // own, not one more label on Classic's: 29c then changes only this line
+    case 'bento':
+      return ClassicProductBody;
     default: {
       const missing: never = id;
       return missing;
```

A `case` of its own, not one more label above Classic's (`case 'classic': case 'bento':`): 29c then changes only the
`bento` line, and the diff shows exactly what Bento took over. Classic's frame still writes `data-design="classic"`,
so a Bento mock draws Classic exactly, with none of Bento's CSS (which 29c scopes to `[data-design='bento']`).

##### The shop: empty values

The address never carries a badge or a group yet. `apps/shop/src/lib/listing-query.ts`:

```diff
@@ -39,6 +39,10 @@ export function readListingQuery(
     // has one way to write it
     inStock: params.get('stock') === '1',
     offer: params.get('offer') === '1',
+    // Step 29b: no design reads a badge from the address yet (29b.6 does), and grouping is the
+    // design's choice, never the address's
+    badge: null,
+    group: false,
     cursor: readCursor(params.get('cursor')),
   };
 }
```

The mock. `apps/shop/src/data/mock/shop.ts` builds the design with `shopDesignOf`, the API's way. The category rows
stay as they were, and the three new fields are added once in a `map`, so the rows' diff stays empty:

```diff
@@ -1,4 +1,9 @@
-import { type PublicShop, SHOP_TEXT_PAGES, type ShopCategory } from '@omnivo/contracts';
+import {
+  type PublicShop,
+  SHOP_TEXT_PAGES,
+  type ShopCategory,
+  shopDesignOf,
+} from '@omnivo/contracts';
 
 // Step 26a: a made-up shop with the words and colors of the Figma design. Its name is the tenant's
 // shop name; the Figma file shows "Omnivo" there, so the mock uses it too.
@@ -19,11 +24,12 @@ export const mockShop = {
   // Step 26h: the mock has written all four (pages.ts; tracking.spec.ts checks each is there)
   pages: [...SHOP_TEXT_PAGES],
   // Step 29a: the mock's design. The server's SHOP_MOCK_DESIGN may pick another (data/source.ts),
-  // so the e2e tests can run one server per design
-  design: { id: 'classic' },
+  // so the e2e tests can run one server per design. Step 29b: with its settings, built the way the
+  // API builds them
+  design: shopDesignOf('classic', {}),
 } satisfies PublicShop;
 
-export const mockCategories = [
+const categoryRows = [
   { id: 'cat-food', slug: 'food', name: 'Food', parentId: null },
   { id: 'cat-cosmetics', slug: 'cosmetics', name: 'Cosmetics', parentId: null },
   { id: 'cat-beverages', slug: 'beverages', name: 'Beverages', parentId: null },
@@ -34,4 +40,13 @@ export const mockCategories = [
   // and the category drawer has a top category with more than one child
   { id: 'cat-skin-care', slug: 'skin-care', name: 'Skin care', parentId: 'cat-cosmetics' },
   { id: 'cat-hair-care', slug: 'hair-care', name: 'Hair care', parentId: 'cat-cosmetics' },
-] satisfies ShopCategory[];
+] satisfies Omit<ShopCategory, 'altName' | 'icon' | 'tint'>[];
+
+// Step 29b: the mock's categories have no second name, icon or tint; 29b.6 gives Bento's mock its
+// own. Added in one place, so the rows above stay as they were
+export const mockCategories: ShopCategory[] = categoryRows.map((category) => ({
+  ...category,
+  altName: null,
+  icon: null,
+  tint: null,
+}));
```

`apps/shop/src/data/mock/listings.ts` (every mock card comes from `listing()`, so one place covers them all),
`home.ts` and `mock-source.ts` (`SHOP_MOCK_DESIGN=bento` gets Bento's default settings, as the API sends a shop with
no settings row):

```diff
@@ -26,6 +26,8 @@ export function listing(product: MockProduct): ShopListing {
     id: `lst-${product.slug}`,
     slug: product.slug,
     name: product.name,
+    // Step 29b: the mock's cards have no second name and no sizes; 29b.6 gives Bento's mock its own
+    altName: null,
     packSize: product.packSize,
     images: [{ url: `/mock/products/${product.photo ?? product.slug}.png`, alt: product.name }],
     price: product.price,
@@ -35,6 +37,7 @@ export function listing(product: MockProduct): ShopListing {
     badges: product.badges ?? [],
     inStock: product.inStock ?? true,
     categoryId: product.categoryId,
+    options: [],
   };
 }
 
```

```diff
@@ -15,6 +15,10 @@ export const mockHome = {
     desktopImage: { url: '/mock/banners/hero-desktop.png', alt: 'Make-up and skin care products' },
     phoneImage: { url: '/mock/banners/hero-phone.jpg', alt: 'Make-up and skin care products' },
     colors: { background: '#eee0d8', panel: '#54260a', button: '#e7d1b2', buttonText: '#8b471f' },
+    // Step 29b: what only a design with `spotlight` draws; the mock's Classic hero has none
+    headlineHighlight: null,
+    highlightColor: null,
+    tileImage: null,
   },
   featured: featuredListings,
   hasMoreFeatured: true,
@@ -31,6 +35,7 @@ export const mockHome = {
       collection: {
         id: 'col-himalaya',
         title: 'Refresh with Himalaya',
+        subtitle: null,
         icon: null,
         listings: himalayaListings,
       },
@@ -40,6 +45,7 @@ export const mockHome = {
       collection: {
         id: 'col-trending',
         title: 'Hot & Trending Right Now',
+        subtitle: null,
         icon: 'fire',
         listings: trendingListings,
       },
@@ -49,9 +55,13 @@ export const mockHome = {
       collection: {
         id: 'col-diabetic',
         title: 'Diabetic Corner',
+        subtitle: null,
         icon: null,
         listings: diabeticListings,
       },
     },
   ],
+  // Step 29b: no tiles and no spotlight, as the API answers a shop that has set none
+  tiles: [],
+  spotlight: null,
 } satisfies ShopHome;
```

```diff
@@ -3,6 +3,7 @@ import {
   SHOP_TRACK_TRIES,
   SHOP_TRACK_WINDOW_MINUTES,
   shopDesignIdOf,
+  shopDesignOf,
 } from '@omnivo/contracts';
 
 import type { ShopSource } from '../types';
@@ -146,6 +147,7 @@ export function withMockDesign(source: ShopSource, design: string | undefined):
   const id = shopDesignIdOf(design);
   return {
     ...source,
-    shop: async () => ({ ...(await source.shop()), design: { id } }),
+    // Step 29b: the design's default settings, as the API sends a shop with no settings row
+    shop: async () => ({ ...(await source.shop()), design: shopDesignOf(id, {}) }),
   };
 }
```

The "Related Products" row is a collection the product page builds itself, so it needs the subtitle too.
`apps/shop/src/components/pages/ClassicProductBody.astro`:

```diff
@@ -34,6 +34,7 @@ const { t } = locale;
     collection={{
       id: 'related',
       title: t('shop.product.related'),
+      subtitle: null,
       icon: null,
       listings: related,
     }}
```

The shop's tests that build a whole query or category:

```diff
@@ -21,6 +21,8 @@ const PLAIN: ShopListingQuery = {
   maxPrice: null,
   inStock: false,
   offer: false,
+  badge: null,
+  group: false,
   cursor: null,
 };
 
@@ -38,6 +40,8 @@ describe('readListingQuery', () => {
       maxPrice: '500',
       inStock: true,
       offer: true,
+      badge: null,
+      group: false,
       cursor: 'abc',
     });
   });
```

```diff
@@ -4,7 +4,7 @@ import { describe, expect, it } from 'vitest';
 import { categoryPath, categoryTree, type CategoryNode } from './category-tree';
 
 function category(id: string, parentId: string | null = null): ShopCategory {
-  return { id, slug: id, name: id, parentId };
+  return { id, slug: id, name: id, parentId, altName: null, icon: null, tint: null };
 }
 
 // The tree as nested ids, so a failure shows its shape at a glance
```

```diff
@@ -21,6 +21,8 @@ const ALL: ShopListingQuery = {
   maxPrice: null,
   inStock: false,
   offer: false,
+  badge: null,
+  group: false,
   cursor: null,
 };
 
```

```diff
@@ -216,6 +216,8 @@ describe('the API source', () => {
       maxPrice: null,
       inStock: false,
       offer: false,
+      badge: null,
+      group: false,
       cursor: null,
     });
     expect(first?.items).toHaveLength(20);
@@ -227,6 +229,8 @@ describe('the API source', () => {
       maxPrice: null,
       inStock: true,
       offer: false,
+      badge: null,
+      group: false,
       cursor: null,
     });
     expect(api.paths()).toEqual([
@@ -246,6 +250,8 @@ describe('the API source', () => {
       maxPrice: null,
       inStock: false,
       offer: false,
+      badge: null,
+      group: false,
       cursor: 'not-a-cursor',
     });
     expect(page).toBeNull();
```

##### The API: empty values

`apps/api/src/storefront/listing-sql.ts` (every card, the product page and the quote come from `listingWith`):

```diff
@@ -177,12 +177,16 @@ export function listingWith(row: ListingRow, shop: ShopScope, images: ShopImage[
     id: row.id,
     slug: row.slug,
     name: row.name,
+    // Step 29b: read from 29b.3 on (the second name) and 29b.4 (the sizes). Until then every
+    // answer is the one from before 29b
+    altName: null,
     packSize: row.pack_size,
     images,
     ...listingPricing(row.regular, saleOf(row), shop.now),
     badges: row.badges,
     inStock: row.in_stock,
     categoryId: row.category_id,
+    options: [],
   };
 }
 
```

`apps/api/src/storefront/public-storefront.service.ts`:

```diff
@@ -8,6 +8,7 @@ import {
   SHOP_TEXT_PAGES,
   shopDeliveryZoneSchema,
   shopDesignIdOf,
+  shopDesignOf,
   type PublicListingParams,
   type PublicShop,
   type ShopCartQuote,
@@ -121,8 +122,10 @@ export class PublicStorefrontService {
         // In the footer's order (SHOP_TEXT_PAGES), not the table's: rows come back in any order
         pages: SHOP_TEXT_PAGES.filter((slug) => slugs.has(slug)),
         // Step 29a: an id this code does not know (written by a newer version, then rolled back) is
-        // Classic here, so it never reaches the shop. The shop's own parse is the second net
-        design: { id: shopDesignIdOf(settings.design) },
+        // Classic here, so it never reaches the shop. The shop's own parse is the second net.
+        // Step 29b: with the design's settings; their row is read from 29b.3 on, so until then
+        // every design gets its defaults
+        design: shopDesignOf(shopDesignIdOf(settings.design), {}),
       };
     });
   }
@@ -167,6 +170,9 @@ export class PublicStorefrontService {
         featured: featured.items,
         hasMoreFeatured: featured.nextCursor !== null,
         blocks: await this.blocks(tx, shop, banners),
+        // Step 29b: read from 29b.3 on. Until then no shop has any (no route writes them)
+        tiles: [],
+        spotlight: null,
       };
     });
   }
@@ -316,7 +322,14 @@ export class PublicStorefrontService {
         })
         .slice(0, COLLECTION_MAX);
       if (listings.length > 0) {
-        result.set(head.id, { id: head.id, title: head.title, icon: head.icon, listings });
+        // Step 29b: the subtitle is read from 29b.3 on
+        result.set(head.id, {
+          id: head.id,
+          title: head.title,
+          subtitle: null,
+          icon: head.icon,
+          listings,
+        });
       }
     }
     return result;
@@ -356,6 +369,10 @@ export class PublicStorefrontService {
         button: buttonColor,
         buttonText: buttonTextColor,
       },
+      // Step 29b: read from 29b.3 on
+      headlineHighlight: null,
+      highlightColor: null,
+      tileImage: null,
     };
   }
 
@@ -369,7 +386,7 @@ export class PublicStorefrontService {
 
 // Every category of the shop, in the tenant's order: siblings by position, then by name
 async function categoriesOf(tx: Transaction, shop: ShopScope): Promise<ShopCategory[]> {
-  return tx
+  const rows = await tx
     .select({
       id: storefrontCategories.id,
       slug: storefrontCategories.slug,
@@ -383,6 +400,8 @@ async function categoriesOf(tx: Transaction, shop: ShopScope): Promise<ShopCateg
       asc(sql`lower(${storefrontCategories.name})`),
       asc(storefrontCategories.id),
     );
+  // Step 29b: the second name, icon and tint are read from 29b.3 on
+  return rows.map((row) => ({ ...row, altName: null, icon: null, tint: null }));
 }
 
 // The cart's listings as the quote needs them, by id. Step 27a: shared with placing an order
```

- `shopDesignOf(…, {})`: every design gets its default settings until 29b.3 reads the settings row.
- `categoriesOf` keeps its `select` and adds the three fields after it. 29b.3 selects the real columns there and maps
  an unknown icon or tint to `null`.

The API's unit tests that build a card or a category:

```diff
@@ -4,7 +4,8 @@ import { describe, expect, it } from 'vitest';
 import { categoriesMatching, searchWords, subtreeIds } from './categories.js';
 
 function category(id: string, name: string, parentId: string | null = null): ShopCategory {
-  return { id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, parentId };
+  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
+  return { id, slug, name, parentId, altName: null, icon: null, tint: null };
 }
 
 const TREE = [
```

```diff
@@ -20,6 +20,7 @@ function quoted(id: string, name: string, price: string, free = '10.0000'): Quot
     id,
     slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
     name,
+    altName: null,
     packSize: '',
     images: [image],
     price,
@@ -29,6 +30,7 @@ function quoted(id: string, name: string, price: string, free = '10.0000'): Quot
     badges: [],
     inStock: Number(free) > 0,
     categoryId: '7c1e5d1a-1d1f-4f4e-9b65-3a0f7f1c2a10',
+    options: [],
   };
   return { listing, image, free };
 }
```

**Nothing is removed** in 29b.2.

**Done when:** `pnpm typecheck` passes (build `contracts`, `db` and `i18n` first: the apps read their `dist/`);
`pnpm test` passes; `pnpm test:openapi` passes; `pnpm format` prints no `warn` line; the shop's e2e suite and the
Classic guard pass unchanged.

#### 29b.3: the public API, the simple parts

> Built and checked on 2026-12-06 on top of 29b.2. Checked: the type check of `api`; ESLint and Prettier on the
> changed files; the API's unit tests (337); the public shop's integration tests and the shop's tenant-leak tests (35
> passed, 8 of them new); the order, appearance and storefront admin integration tests (104 passed, unchanged); and two
> breaks on purpose (no badge filter, no "highlight is in the headline" check), each caught by its test. Not run: the
> shop's e2e suite and the Classic guard, because no file of `apps/shop` changed and both run on the shop's mock, not
> on this API.

What changes: the public API now reads the 29b.1 columns and sends them in the 29b.2 fields. The second names (cards,
the product page, categories) and the search in them; the category icon and tint; the `badge=` filter; the tiles; the
spotlight; the collection subtitle; the hero's highlight and square picture; the design's settings. A Classic shop's
answers are the same as before: every new column is NULL there (no route writes them before 29b.5), so every new
field is its empty value, and the new filter runs only when `badge=` is sent (nothing sends it before 29b.6).

No new grant is needed. 0064 gave `omnivo_public` `SELECT` on the whole storefront tables, not on a column list
(the column lists are only on the ERP's tables), so the columns 0101 added are readable at once. The new table got its
grant and its policy in 0102.

**Different from the plan above:**

- The tiles have no position column, so their order is the order they were added (oldest first, then the id). The
  plan says "in the tenant's order" but never said where that order is kept. If the ERP's Tiles card (29b.5) needs to
  move a tile up and down, it needs a `position` column then (an additive migration); today's order would be its
  starting value.
- A small fix in 29b.1's code: a comment in the schema still said 0102 writes the banner images check. It is in 0101
  (see 29b.1's "Different from the plan"). The 29b.1 code above already shows the fixed comment.

##### The cards: the second name and the badge

`apps/api/src/storefront/listing-sql.ts`:

```diff
@@ -38,7 +38,8 @@ import type { ShopScope } from './shop-db.js';
 function shownListings(shop: ShopScope): SQL {
   const now = sql`${shop.now.toISOString()}::timestamptz`;
   return sql`
-    SELECT l.id, l.slug, l.name, l.pack_size, l.category_id, l.badges, l.images, l.published_at,
+    SELECT l.id, l.slug, l.name, l.alt_name, l.pack_size, l.category_id, l.badges, l.images,
+           l.published_at,
            l.description_sections, l.seo_title, l.seo_description,
            l.sale_kind, l.sale_value, l.sale_starts_at, l.sale_ends_at,
            l.product_id, l.variant_id,
@@ -96,7 +97,8 @@ export function isoText(column: SQL): SQL {
 
 // The columns every read selects from the subquery, as text where Postgres would send its own types
 const LISTING_COLUMNS = sql`
-  shown.id::text, shown.slug, shown.name, shown.pack_size, shown.category_id::text, shown.badges,
+  shown.id::text, shown.slug, shown.name, shown.alt_name, shown.pack_size, shown.category_id::text,
+  shown.badges,
   shown.images, shown.sku, shown.unit_name, shown.description_sections, shown.seo_title,
   shown.seo_description, shown.regular::text, shown.sale_kind, shown.sale_value::text,
   ${isoText(sql`shown.sale_starts_at`)} AS sale_starts_at,
@@ -112,6 +114,8 @@ const listingRowSchema = z.object({
   id: z.uuid(),
   slug: z.string(),
   name: z.string(),
+  // Step 29b (alt_names): NULL = none. Never '' (storefront_listings_alt_name_check: 1 to 80)
+  alt_name: z.string().min(1).nullable(),
   pack_size: z.string(),
   category_id: z.uuid(),
   badges: z.array(z.enum(SHOP_BADGES)),
@@ -177,15 +181,16 @@ export function listingWith(row: ListingRow, shop: ShopScope, images: ShopImage[
     id: row.id,
     slug: row.slug,
     name: row.name,
-    // Step 29b: read from 29b.3 on (the second name) and 29b.4 (the sizes). Until then every
-    // answer is the one from before 29b
-    altName: null,
+    // Step 29b: every card sends it; only a design with alt_names draws it, and the ERP offers the
+    // box only to such a shop, so a Classic shop's column stays NULL
+    altName: row.alt_name,
     packSize: row.pack_size,
     images,
     ...listingPricing(row.regular, saleOf(row), shop.now),
     badges: row.badges,
     inStock: row.in_stock,
     categoryId: row.category_id,
+    // Step 29b: the sizes come in 29b.4, and only for a request with group=product
     options: [],
   };
 }
@@ -249,6 +254,8 @@ export function idIn(column: SQL, ids: readonly string[]): SQL {
 // - a category and every category under it; an unknown slug finds nothing
 // - every search word in the name, the SKU or the category trail
 // - the price the shopper pays, in stock, on sale
+// Step 29b adds the second names to the search and a badge. The mock learns both in 29b.6, with
+// the shop's badge= query; until then no mock listing has a second name, and nothing sends a badge
 export async function listingPage(
   tx: Transaction,
   shop: ShopScope,
@@ -266,8 +273,11 @@ export async function listingPage(
   for (const word of searchWords(query.q)) {
     const pattern = containsPattern(word);
     // lower(name) LIKE: the trigram index of 0064. A SKU is looked for anywhere in it, like the
-    // ERP's product search
+    // ERP's product search. Step 29b: the second name too ("মধু" finds the honey), written as
+    // lower(alt_name) to match 0102's index. No coalesce: a NULL second name makes its LIKE NULL,
+    // and NULL OR true is true, NULL OR false is not true, so the other fields decide alone
     conditions.push(sql`(lower(shown.name) LIKE ${pattern}
+      OR lower(shown.alt_name) LIKE ${pattern}
       OR lower(coalesce(shown.sku, '')) LIKE ${pattern}
       OR ${idIn(sql`shown.category_id`, categoriesMatching(word, categories))})`);
   }
@@ -276,6 +286,10 @@ export async function listingPage(
   if (query.inStock) conditions.push(sql`shown.in_stock`);
   // On sale: a ribbon or a struck-out price, which listingPricing gives exactly when on_sale
   if (query.offer) conditions.push(sql`shown.on_sale`);
+  // Step 29b (extra_badges): a design's "Organic" chip. The value comes parsed (z.enum(SHOP_BADGES))
+  // and goes in as a parameter; ::text because Postgres cannot tell the type of a parameter on the
+  // left of = ANY by itself
+  if (query.badge !== null) conditions.push(sql`${query.badge}::text = ANY(shown.badges)`);
   if (after !== null) {
     const [key, id] = after;
     conditions.push(
```

- `l.alt_name` joins the `shown` subquery and `LISTING_COLUMNS`, so every read that starts from them (the cards, the
  product page, the related cards, the collections, the quote, placing an order) has it, from one place.
- `alt_name: z.string().min(1).nullable()`: the database never holds `''` (its check is 1 to 80 characters), and the
  contract's `altName` is `min(1)`. If a hand-made fix wrote `''`, the parse fails here, in the API, and not in the
  shop's parse for every shopper.
- The search: `lower(shown.alt_name) LIKE …` with no `coalesce`. A NULL second name makes its `LIKE` NULL, and in the
  `OR` that is only true when another field matches, so a listing with no second name is found exactly as before. It
  is written the same way as 0102's index (`lower(alt_name)`), so the index fits the day the planner can use it (under
  RLS it cannot yet: `LIKE` is not leakproof, the same as 0064's index on `name`).
- The badge: `${query.badge}::text = ANY(shown.badges)`. The value comes parsed (`z.enum(SHOP_BADGES)`) and goes in as
  a parameter, never as SQL text. `::text` is needed because Postgres cannot work out the type of a parameter on the
  left of `= ANY` by itself.
- The comment above `listingPage` says the mock does not have the two new filters yet. The shop's mock (`browse.ts`)
  learns them in 29b.6, with the shop's `badge=` query. Until then the two give the same pages: no mock listing has a
  second name, and nothing sends a badge.

`apps/api/src/storefront/categories.ts` (the categories a search word finds):

```diff
@@ -44,7 +44,7 @@ export function searchWords(q: string | null): string[] {
 
 // The categories a word finds: those whose name, or the name of a category above them, has the
 // word in it. A search for "beverages" then finds the teas under "Beverages > Tea". `seen` stops a
-// loop in the data
+// loop in the data. Step 29b: the second name counts like the name ("পানীয়" finds the teas too)
 export function categoriesMatching(word: string, categories: readonly ShopCategory[]): string[] {
   const byId = new Map(categories.map((category) => [category.id, category]));
   return categories
@@ -53,6 +53,7 @@ export function categoriesMatching(word: string, categories: readonly ShopCatego
       let current: ShopCategory | undefined = category;
       while (current !== undefined && !seen.has(current.id)) {
         if (fold(current.name).includes(word)) return true;
+        if (current.altName !== null && fold(current.altName).includes(word)) return true;
         seen.add(current.id);
         current = current.parentId === null ? undefined : byId.get(current.parentId);
       }
```

A category's second name finds it and every category under it, like its name: "পানীয়" finds the teas under
"Beverages". The word and the name go through the same `fold()`, so a Bangla letter typed in its other form still
matches.

##### The shop, the home page and the categories

`apps/api/src/storefront/public-storefront.service.ts`:

```diff
@@ -6,6 +6,8 @@ import {
   sectionsSummary,
   SHOP_GALLERY_MAX,
   SHOP_TEXT_PAGES,
+  SHOP_TILES_MAX,
+  shopCategorySchema,
   shopDeliveryZoneSchema,
   shopDesignIdOf,
   shopDesignOf,
@@ -19,11 +21,13 @@ import {
   type HeroBanner,
   type ShopHome,
   type ShopHomeBlock,
+  type ShopImage,
   type ShopListingPage,
   type ShopPaymentMethod,
   type ShopProductPage,
   type ShopTextPage,
   type ShopTextPageSlug,
+  type ShopTile,
   type StorefrontImage,
   storefrontImageSchema,
 } from '@omnivo/contracts';
@@ -32,6 +36,7 @@ import {
   storefrontCategories,
   storefrontCollectionItems,
   storefrontCollections,
+  storefrontDesignSettings,
   storefrontHomeBlocks,
   storefrontPages,
   storefrontSettings,
@@ -100,6 +105,20 @@ export class PublicStorefrontService {
         .from(storefrontPages)
         .where(eq(storefrontPages.tenantId, shop.tenantId));
       const slugs = new Set(written.map((page) => page.slug));
+      // Step 29a: an id this code does not know (written by a newer version, then rolled back) is
+      // Classic here, so it never reaches the shop. The shop's own parse is the second net
+      const designId = shopDesignIdOf(settings.design);
+      // Step 29b: the options of the design the shop draws now. A shop keeps a row per design it
+      // has set up, so going back to Classic and later to Bento finds its Bento settings again
+      const [designRow] = await tx
+        .select({ settings: storefrontDesignSettings.settings })
+        .from(storefrontDesignSettings)
+        .where(
+          and(
+            eq(storefrontDesignSettings.tenantId, shop.tenantId),
+            eq(storefrontDesignSettings.design, designId),
+          ),
+        );
       return {
         name: settings.name,
         // The logo's alt text is the shop's name: it is what the logo says
@@ -121,11 +140,10 @@ export class PublicStorefrontService {
         },
         // In the footer's order (SHOP_TEXT_PAGES), not the table's: rows come back in any order
         pages: SHOP_TEXT_PAGES.filter((slug) => slugs.has(slug)),
-        // Step 29a: an id this code does not know (written by a newer version, then rolled back) is
-        // Classic here, so it never reaches the shop. The shop's own parse is the second net.
-        // Step 29b: with the design's settings; their row is read from 29b.3 on, so until then
-        // every design gets its defaults
-        design: shopDesignOf(shopDesignIdOf(settings.design), {}),
+        // No row (a shop that never saved them, every Classic shop) is the design's defaults.
+        // shopDesignOf parses the row with the design's schema and its .catch, so a shape an older
+        // or a newer version wrote is the defaults too, never a failed answer for every page
+        design: shopDesignOf(designId, designRow?.settings ?? {}),
       };
     });
   }
@@ -151,7 +169,10 @@ export class PublicStorefrontService {
       const banners = await tx
         .select()
         .from(storefrontBanners)
-        .where(eq(storefrontBanners.tenantId, shop.tenantId));
+        .where(eq(storefrontBanners.tenantId, shop.tenantId))
+        // Step 29b: a tile has no place in the home blocks, so the order it was added in is its
+        // order (oldest first). The id breaks a tie, so the answer never changes between two calls
+        .orderBy(asc(storefrontBanners.createdAt), asc(storefrontBanners.id));
       const hero = banners.find((banner) => banner.kind === 'hero');
 
       // Decision 18: the grid is the first page of /c/all, so "Load More" under it continues
@@ -170,9 +191,16 @@ export class PublicStorefrontService {
         featured: featured.items,
         hasMoreFeatured: featured.nextCursor !== null,
         blocks: await this.blocks(tx, shop, banners),
-        // Step 29b: read from 29b.3 on. Until then no shop has any (no route writes them)
-        tiles: [],
-        spotlight: null,
+        // Step 29b: never in `blocks` above (which takes only image banners), so Classic's list is
+        // the same with or without tiles. A broken row is left out before the cap, so it never
+        // takes the place of a good tile
+        tiles: banners
+          .flatMap((banner) => {
+            const tile = banner.kind === 'tile' ? this.tileOf(banner) : null;
+            return tile === null ? [] : [tile];
+          })
+          .slice(0, SHOP_TILES_MAX),
+        spotlight: await this.spotlight(tx, shop),
       };
     });
   }
@@ -245,6 +273,32 @@ export class PublicStorefrontService {
     });
   }
 
+  // Step 29b (spotlight): the listing the tenant picked, if the shop shows it now. It is read
+  // through `shown` like every card, so a draft, an archived product or a listing with no price is
+  // null (the design draws its own fallback), and so is another workspace's listing (the FK refuses
+  // it anyway). Out of stock still shows: the listing is in the shop, and its card says so
+  private async spotlight(tx: Transaction, shop: ShopScope): Promise<ShopHome['spotlight']> {
+    const [settings] = await tx
+      .select({
+        listingId: storefrontSettings.spotlightListingId,
+        eyebrow: storefrontSettings.spotlightEyebrow,
+      })
+      .from(storefrontSettings)
+      .where(eq(storefrontSettings.tenantId, shop.tenantId));
+    // The row is there (ShopDb found the shop by it); `?.` is only for TypeScript
+    const listingId = settings?.listingId ?? null;
+    if (listingId === null) return null;
+    const [row] = await selectListings(tx, shop, sql`WHERE shown.id = ${listingId}::uuid`);
+    if (row === undefined) return null;
+    // Only the first photo, but large: the spotlight is drawn big (Bento: a tile two rows high),
+    // and a 480px card photo would look soft there. One photo keeps the home answer light
+    const [first] = row.images;
+    return {
+      eyebrow: settings?.eyebrow ?? null,
+      listing: listingWith(row, shop, first === undefined ? [] : [this.image(first, 'large')]),
+    };
+  }
+
   // The banners and collections under the grid, in the tenant's order (shopHomeSchema.blocks)
   private async blocks(
     tx: Transaction,
@@ -322,11 +376,11 @@ export class PublicStorefrontService {
         })
         .slice(0, COLLECTION_MAX);
       if (listings.length > 0) {
-        // Step 29b: the subtitle is read from 29b.3 on
+        // Step 29b: the subtitle goes to every design; only one with collection_subtitles draws it
         result.set(head.id, {
           id: head.id,
           title: head.title,
-          subtitle: null,
+          subtitle: head.subtitle,
           icon: head.icon,
           listings,
         });
@@ -369,10 +423,37 @@ export class PublicStorefrontService {
         button: buttonColor,
         buttonText: buttonTextColor,
       },
-      // Step 29b: read from 29b.3 on
-      headlineHighlight: null,
-      highlightColor: null,
-      tileImage: null,
+      // Step 29b (spotlight). The two come together (storefront_banners_kind_check), and the API
+      // checks on save that the highlight is a part of the headline. A headline changed by hand in
+      // the database could lose that part, so it is checked again here: a design that looks for
+      // the part and does not find it would draw nothing special, but sending neither is clearer
+      ...(banner.headlineHighlight !== null &&
+      banner.highlightColor !== null &&
+      headline.includes(banner.headlineHighlight)
+        ? { headlineHighlight: banner.headlineHighlight, highlightColor: banner.highlightColor }
+        : { headlineHighlight: null, highlightColor: null }),
+      // Large: a design that draws the hero as a tile draws it two columns wide (Bento: about
+      // 650px), so it needs the 1200px file for a sharp screen
+      tileImage: this.optionalImage(banner.tileImage, 'large'),
+    };
+  }
+
+  // Step 29b (tiles): a tile's headline and its two colours are there whenever kind is 'tile'
+  // (storefront_banners_kind_check); the checks below are what lets TypeScript know it. A row that
+  // breaks them is left out, like a hero missing its words
+  private tileOf(banner: BannerRow): ShopTile | null {
+    const { headline, backgroundColor, textColor } = banner;
+    if (headline === null || backgroundColor === null || textColor === null) return null;
+    return {
+      id: banner.id,
+      kind: 'tile',
+      href: banner.href,
+      eyebrow: banner.eyebrow,
+      headline,
+      colors: { background: backgroundColor, text: textColor },
+      // Small (480px): a tile is one column of the bento grid (about 315px), and its picture only
+      // part of it
+      image: this.optionalImage(banner.tileImage, 'small'),
     };
   }
 
@@ -382,6 +463,18 @@ export class PublicStorefrontService {
   private image(value: StorefrontImage, size: StorefrontImageSize) {
     return shopImage(this.mediaUrl, storefrontImageSchema.parse(value), size);
   }
+
+  // Step 29b: a picture the answer may leave out (a tile's, the hero's square one). A broken one is
+  // left out (null) instead of failing the whole home page: null is already a picture "not set",
+  // and the design draws without it. A required picture keeps image()'s parse, which fails
+  private optionalImage(
+    value: StorefrontImage | null,
+    size: StorefrontImageSize,
+  ): ShopImage | null {
+    if (value === null) return null;
+    const parsed = storefrontImageSchema.safeParse(value);
+    return parsed.success ? shopImage(this.mediaUrl, parsed.data, size) : null;
+  }
 }
 
 // Every category of the shop, in the tenant's order: siblings by position, then by name
@@ -392,6 +485,9 @@ async function categoriesOf(tx: Transaction, shop: ShopScope): Promise<ShopCateg
       slug: storefrontCategories.slug,
       name: storefrontCategories.name,
       parentId: storefrontCategories.parentId,
+      altName: storefrontCategories.altName,
+      icon: storefrontCategories.icon,
+      tint: storefrontCategories.tint,
     })
     .from(storefrontCategories)
     .where(eq(storefrontCategories.tenantId, shop.tenantId))
@@ -400,8 +496,14 @@ async function categoriesOf(tx: Transaction, shop: ShopScope): Promise<ShopCateg
       asc(sql`lower(${storefrontCategories.name})`),
       asc(storefrontCategories.id),
     );
-  // Step 29b: the second name, icon and tint are read from 29b.3 on
-  return rows.map((row) => ({ ...row, altName: null, icon: null, tint: null }));
+  // Step 29b: the icon and the tint are keys with no DB check (decision 7), so a key this code does
+  // not know (written by a newer version, then rolled back) is null here, with the contract's own
+  // .catch: one rule for the API and the shop. Their parse also narrows text to the key types
+  return rows.map((row) => ({
+    ...row,
+    icon: shopCategorySchema.shape.icon.parse(row.icon),
+    tint: shopCategorySchema.shape.tint.parse(row.tint),
+  }));
 }
 
 // The cart's listings as the quote needs them, by id. Step 27a: shared with placing an order
```

- **The design's settings** (`shop()`): the row of the design the shop draws now, by `(tenant_id, design)`. No row
  (every Classic shop, and a shop that never saved settings) is `{}`, which `shopDesignOf` turns into the design's
  defaults. A shape it cannot read (written by an older or a newer version) is the defaults too, through the schema's
  `.catch`, so one bad row never fails the `/shop` answer that every page needs. A shop keeps one row per design, so a
  shop that goes back to Classic and later to Bento finds its Bento settings again.
- **The tiles** (`home()`): the banners are now read in a fixed order (`created_at`, then `id`), the tiles' only order.
  The hero is found by its kind, so the order changes nothing for it, and the blocks keep their own order from
  `storefront_home_blocks`. A tile is never a block: `blocks()` still takes only `kind === 'image'`, so Classic's list
  cannot change. A broken tile is left out **before** the cap of four (`SHOP_TILES_MAX`), so a broken row never takes
  a good tile's place. The cap matters: the contract allows at most four, and an answer with five would fail the
  shop's parse.
- **`tileOf`**: the same pattern as `heroOf`. The kind check in the database promises the headline and both colours on
  a tile; the `null` checks are what lets TypeScript know it, and a row that broke the check is left out (no tile), not
  a 500.
- **The spotlight** (`spotlight()`): the tenant's listing is read through `selectListings`, like every card, so every
  rule of "the shop shows it" holds at once: a draft, an archived product, a listing with no price gives `null`, and the
  design draws its own fallback. Out of stock still shows: the listing is in the shop, and its card says it is out of
  stock. It sends one photo, but `large`: the spotlight is drawn big (Bento: a tile two rows high), where the card's
  480px photo would look soft. Another workspace's listing can never be the spotlight: the foreign key is on
  `(tenant_id, spotlight_listing_id)`, and `shown` has only this workspace's listings anyway.
- **The collection subtitle**: sent to every design; only one with `collection_subtitles` draws it.
- **The hero** (`heroOf`): the highlight is sent only when both columns are there **and** the headline still contains
  it. The ERP checks that on save (29b.5), but a headline changed by hand in the database could lose the part; then
  neither is sent, which a design reads as "no highlight". The square picture is `large`: Bento draws the hero two
  columns wide (about 650px).
- **`optionalImage`**: a picture the answer may leave out (a tile's, the hero's square one). A broken one becomes `null`
  ("not set"), because the design can draw without it. The required pictures keep `image()`, whose parse fails: a hero
  without its picture cannot be drawn at all.
- **The categories** (`categoriesOf`): the three columns are selected. The icon and the tint are keys with no check in
  the database (decision 7), so a key this code does not know becomes `null` through the contract's own field
  (`shopCategorySchema.shape.icon`, with its `.catch(null)`). One rule for the API and the shop, and the parse also
  narrows the column's `string` to the key type, with no cast.

##### Tests

The category search, a unit test:

```diff
@@ -42,6 +42,18 @@ describe('search words', () => {
     expect(categoriesMatching('toys', TREE)).toEqual([]);
   });
 
+  // Step 29b: a second name finds the category and everything under it, like its name
+  it('finds the categories under a matching second name', () => {
+    const tree = [
+      { ...category('h1', 'Honey'), altName: 'মধু' },
+      category('h2', 'Sundarban honey', 'h1'),
+      category('h3', 'Oil'),
+    ];
+    expect(categoriesMatching('মধু', tree).sort()).toEqual(['h1', 'h2']);
+    // A category with no second name is still found by its name alone
+    expect(categoriesMatching('oil', tree)).toEqual(['h3']);
+  });
+
   it('matches a Bangla word typed in its other form', () => {
     // য় as one code point (U+09DF) in the name, as য + ় (U+09AF U+09BC) in the search
     const tree = [category('d1', 'মিষ্টি দইয়')];
```

The public shop's integration tests: one new `describe` at the end, after the paging test, so the tests above it see
the same data as before (the tiles, the subtitle and the highlight are added only here):

```diff
@@ -746,3 +746,183 @@ describe('paging', () => {
     expect(mixed.statusCode).toBe(400);
   });
 });
+
+// Step 29b: the shared data some designs draw (guide section 8). A Classic shop gets every field
+// too, empty unless the tenant filled it, and the tests above show its answers did not change
+describe('shared data for the designs', () => {
+  it('sends the second names, icons and tints, and searches the second names', async () => {
+    const honey = await addCategory(sql, tenantId, { slug: 'honey', name: 'Honey' });
+    const oils = await addCategory(sql, tenantId, { slug: 'oils', name: 'Oils' });
+    await sql`
+      UPDATE storefront_categories SET alt_name = 'মধু', icon = 'honey', tint = 'amber'
+       WHERE id = ${honey}`;
+    // Keys a newer version might write: no DB check refuses them (decision 7), the read drops them
+    await sql`UPDATE storefront_categories SET icon = 'rocket', tint = 'neon' WHERE id = ${oils}`;
+    await addListing(sql, tenantId, {
+      product: await product('Sundarban Honey', '650'),
+      categoryId: honey,
+      slug: 'sundarban-honey',
+    });
+    const oil = await addListing(sql, tenantId, {
+      product: await product('Mustard Oil', '320'),
+      categoryId: oils,
+      slug: 'mustard-oil',
+    });
+    await sql`UPDATE storefront_listings SET alt_name = 'সরিষার তেল' WHERE id = ${oil}`;
+
+    const tree = z.array(shopCategorySchema).parse((await get('/public/v1/categories')).json());
+    expect(tree.find((category) => category.slug === 'honey')).toMatchObject({
+      altName: 'মধু',
+      icon: 'honey',
+      tint: 'amber',
+    });
+    expect(tree.find((category) => category.slug === 'oils')).toMatchObject({
+      altName: null,
+      icon: null,
+      tint: null,
+    });
+    // The listing's own second name, on its card
+    expect(await page('q=সরিষার')).toMatchObject([{ slug: 'mustard-oil', altName: 'সরিষার তেল' }]);
+    // The category's second name finds the listings in it, like its name does
+    expect((await page('q=মধু')).map((card) => card.slug)).toEqual(['sundarban-honey']);
+    // A listing with no second name says so; it is never ''
+    expect((await page('q=sundarban'))[0]?.altName).toBeNull();
+  });
+
+  it('filters by a badge, and refuses a badge it does not know', async () => {
+    const organic = await addCategory(sql, tenantId, { slug: 'organic-test', name: 'Badge test' });
+    const rice = await addListing(sql, tenantId, {
+      product: await product('Kalijira Rice', '180'),
+      categoryId: organic,
+      slug: 'kalijira-rice',
+    });
+    await addListing(sql, tenantId, {
+      product: await product('Miniket Rice', '95'),
+      categoryId: organic,
+      slug: 'miniket-rice',
+    });
+    await sql`UPDATE storefront_listings SET badges = '{organic,new}' WHERE id = ${rice}`;
+    expect((await page('category=organic-test&badge=organic')).map((card) => card.slug)).toEqual([
+      'kalijira-rice',
+    ]);
+    expect(await page('category=organic-test&badge=seasonal')).toEqual([]);
+    // Only the shop's server calls this route, and it sends only the badges it knows
+    expect((await get('/public/v1/listings?badge=halal')).statusCode).toBe(400);
+  });
+
+  it('answers the tiles in the order they were added, at most four, never in the blocks', async () => {
+    const titles = ['Honey week', 'Organic staples', 'Ramadan basket', 'Winter oils', 'Fifth'];
+    for (const [index, headline] of titles.entries()) {
+      await sql`
+        INSERT INTO storefront_banners (id, tenant_id, kind, href, headline, eyebrow,
+          background_color, text_color, tile_image, created_at)
+        VALUES (gen_random_uuid(), ${tenantId}, 'tile', '/c/honey', ${headline},
+          ${index === 0 ? 'This week' : null}, '#0b3b24', '#ffffff',
+          ${index === 0 ? sql.json(photo(8)) : null}, now() - make_interval(mins => ${10 - index}))`;
+    }
+    const home = shopHomeSchema.parse((await get('/public/v1/home')).json());
+    expect(home.tiles.map((tile) => tile.headline)).toEqual(titles.slice(0, 4));
+    expect(home.tiles[0]).toMatchObject({
+      kind: 'tile',
+      href: '/c/honey',
+      eyebrow: 'This week',
+      colors: { background: '#0b3b24', text: '#ffffff' },
+    });
+    expect(home.tiles[0]?.image?.url).toMatch(/\/small\.webp$/);
+    expect(home.tiles[1]?.image).toBeNull();
+    // The blocks are the image banner and the row, as before the tiles
+    expect(home.blocks.map((block) => block.kind)).toEqual(['image', 'collection']);
+  });
+
+  it('answers the spotlight only while the shop shows its listing', async () => {
+    const spotlight = async () =>
+      shopHomeSchema.parse((await get('/public/v1/home')).json()).spotlight;
+    expect(await spotlight()).toBeNull();
+    try {
+      await sql`
+        UPDATE storefront_settings
+           SET spotlight_listing_id = ${listings.tea}, spotlight_eyebrow = 'Best seller'
+         WHERE tenant_id = ${tenantId}`;
+      const shown = await spotlight();
+      expect(shown).toMatchObject({ eyebrow: 'Best seller', listing: { slug: 'green-tea' } });
+      // One photo, large: the spotlight is drawn big
+      expect(shown?.listing.images.map((image) => image.url)).toEqual([
+        expect.stringMatching(/\/large\.webp$/),
+      ]);
+      // The soap's product is archived: the listing left the shop, so no spotlight
+      await sql`
+        UPDATE storefront_settings SET spotlight_listing_id = ${listings.old}, spotlight_eyebrow = NULL
+         WHERE tenant_id = ${tenantId}`;
+      expect(await spotlight()).toBeNull();
+      // Milk Powder is out of stock, but in the shop: it shows, with the design's own eyebrow
+      await sql`
+        UPDATE storefront_settings SET spotlight_listing_id = ${listings.milk}
+         WHERE tenant_id = ${tenantId}`;
+      expect(await spotlight()).toMatchObject({
+        eyebrow: null,
+        listing: { slug: 'milk-powder', inStock: false },
+      });
+    } finally {
+      await sql`
+        UPDATE storefront_settings SET spotlight_listing_id = NULL, spotlight_eyebrow = NULL
+         WHERE tenant_id = ${tenantId}`;
+    }
+  });
+
+  it('sends the collection subtitle, and the hero highlight and square picture', async () => {
+    await sql`
+      UPDATE storefront_collections SET subtitle = 'Most loved this week'
+       WHERE tenant_id = ${tenantId} AND title = 'Hot & Trending'`;
+    // The hero of "answers the hero once" above
+    await sql`
+      UPDATE storefront_banners
+         SET headline_highlight = 'Sylhet', highlight_color = '#b4430c', tile_image = ${sql.json(photo(9))}
+       WHERE tenant_id = ${tenantId} AND kind = 'hero'`;
+    let home = shopHomeSchema.parse((await get('/public/v1/home')).json());
+    const row = home.blocks.find((block) => block.kind === 'collection');
+    expect(row?.kind === 'collection' && row.collection.subtitle).toBe('Most loved this week');
+    expect(home.hero).toMatchObject({
+      headline: 'Fresh from Sylhet',
+      headlineHighlight: 'Sylhet',
+      highlightColor: '#b4430c',
+    });
+    expect(home.hero?.tileImage?.url).toMatch(/\/large\.webp$/);
+
+    // A headline changed by hand that lost the part: neither is sent, the picture still is
+    try {
+      await sql`
+        UPDATE storefront_banners SET headline = 'Fresh from the hills'
+         WHERE tenant_id = ${tenantId} AND kind = 'hero'`;
+      home = shopHomeSchema.parse((await get('/public/v1/home')).json());
+      expect(home.hero).toMatchObject({ headlineHighlight: null, highlightColor: null });
+      expect(home.hero?.tileImage).not.toBeNull();
+    } finally {
+      await sql`
+        UPDATE storefront_banners SET headline = 'Fresh from Sylhet'
+         WHERE tenant_id = ${tenantId} AND kind = 'hero'`;
+    }
+  });
+
+  it('answers the settings of the design the shop draws, and defaults for a shape it cannot read', async () => {
+    const design = async () => publicShopSchema.parse((await get('/public/v1/shop')).json()).design;
+    const promises = [{ icon: 'origin', title: 'From Sundarban', line: 'Honey from the forest' }];
+    // A Classic shop has no settings of its own
+    expect(await design()).toEqual({ id: 'classic', settings: {} });
+    await sql`
+      INSERT INTO storefront_design_settings (tenant_id, design, settings)
+      VALUES (${tenantId}, 'bento', ${sql.json({ promises })})`;
+    // Bento's row is kept for later, and a Classic shop still answers Classic's
+    expect(await design()).toEqual({ id: 'classic', settings: {} });
+    try {
+      await sql`UPDATE storefront_settings SET design = 'bento' WHERE tenant_id = ${tenantId}`;
+      expect(await design()).toEqual({ id: 'bento', settings: { promises } });
+      // A shape an older or a newer version wrote: Bento's defaults, never a failed answer
+      await sql`
+        UPDATE storefront_design_settings SET settings = '{"promises": "four"}'
+         WHERE tenant_id = ${tenantId} AND design = 'bento'`;
+      expect(await design()).toEqual({ id: 'bento', settings: { promises: [] } });
+    } finally {
+      await sql`UPDATE storefront_settings SET design = 'classic' WHERE tenant_id = ${tenantId}`;
+    }
+  });
+});
```

- The unknown icon and tint (`rocket`, `neon`) are written straight into the database, as a newer version could. The
  answer has `null`, not a failed parse.
- The tiles test inserts five, each a minute apart (`created_at`), and gets the first four in that order, the picture
  as `small`, and the same two blocks as before.
- The spotlight test walks the three cases on one setting: a shown listing, a listing that left the shop (the archived
  soap) and an out-of-stock one. `finally` clears it, so a failure does not leave a spotlight for the next test.
- The hero test changes the headline by hand to one without the highlight, and puts it back in `finally`.
- The design settings test checks that Bento's row is ignored while the shop draws Classic, read once it draws Bento,
  and replaced by Bento's defaults when its shape is wrong.

The shop's tenant-leak tests:

```diff
@@ -383,3 +383,56 @@ describe('the omnivo_public role', () => {
     ).toEqual(['Nirvor Green Tea', 'Nirvor Office Paper']);
   });
 });
+
+// Step 29b: the design settings are a new table the public role reads, and the spotlight points at
+// a listing by id. Neither may ever show one shop another's
+describe('the design data', () => {
+  const promises = [{ icon: 'delivery', title: 'Acme delivers', line: 'Next day in Dhaka' }];
+
+  // As the superuser becomes the role, without the API: the walls alone
+  async function settingsRowsSeen(tenant: string): Promise<number | undefined> {
+    const rows = await sql.begin(async (tx) => {
+      await tx`SET LOCAL ROLE omnivo_public`;
+      await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
+      return tx`SELECT count(*)::int AS n FROM storefront_design_settings`;
+    });
+    return z.array(z.object({ n: z.number() })).parse(rows)[0]?.n;
+  }
+
+  it('answers each shop its own design settings, and none while it is closed', async () => {
+    await sql`
+      INSERT INTO storefront_design_settings (tenant_id, design, settings)
+      VALUES (${acmeId}, 'bento', ${sql.json({ promises })})`;
+    try {
+      await sql`UPDATE storefront_settings SET design = 'bento'`;
+      const [mine, theirs] = await Promise.all(
+        [NIRVOR, ACME].map(async (host) =>
+          publicShopSchema.parse((await get(host, '/public/v1/shop')).json()),
+        ),
+      );
+      // Nirvor saved no Bento settings: the defaults, never Acme's cards
+      expect(mine?.design).toEqual({ id: 'bento', settings: { promises: [] } });
+      expect(theirs?.design).toEqual({ id: 'bento', settings: { promises } });
+      expect(await settingsRowsSeen(nirvorId)).toBe(0);
+      expect(await settingsRowsSeen(acmeId)).toBe(1);
+      await sql`UPDATE storefront_settings SET launched_at = NULL WHERE tenant_id = ${acmeId}`;
+      // A bug that set Acme's workspace still reads nothing while Acme's shop is closed
+      expect(await settingsRowsSeen(acmeId)).toBe(0);
+    } finally {
+      await sql`UPDATE storefront_settings SET launched_at = now() WHERE tenant_id = ${acmeId}`;
+      await sql`UPDATE storefront_settings SET design = 'classic'`;
+      await sql`DELETE FROM storefront_design_settings WHERE tenant_id = ${acmeId}`;
+    }
+  });
+
+  it('never points a spotlight at the other shop listing', async () => {
+    // The key is (tenant_id, spotlight_listing_id): Acme's listing is not a listing of Nirvor's
+    const error = await sql`
+      UPDATE storefront_settings SET spotlight_listing_id = ${acmeTeaId}
+       WHERE tenant_id = ${nirvorId}`.catch((caught: unknown) => caught);
+    // 23503 = foreign_key_violation
+    expect(pgCodeOf(error)).toBe('23503');
+    const home = shopHomeSchema.parse((await get(NIRVOR, '/public/v1/home')).json());
+    expect(home.spotlight).toBeNull();
+  });
+});
```

- Both shops draw Bento, and only Acme saved settings: Nirvor gets the defaults, never Acme's cards. Then the walls
  without the API: the public role with Nirvor's workspace sees no settings row, with Acme's it sees Acme's one, and
  while Acme's shop is closed it sees none (0102's policy).
- The spotlight: pointing Nirvor's spotlight at Acme's listing fails in the database (`23503`, the foreign key on the
  two columns), so the bug cannot even be written.

**Nothing is removed** in 29b.3.

**Done when:** `pnpm typecheck` passes; `pnpm test` passes; the public shop's and the shop's tenant-leak integration
tests pass (`npx vitest run src/storefront/public-storefront.int.spec.ts
src/storefront/storefront.tenant-leak.int.spec.ts` in `apps/api`); `pnpm format` prints no `warn` line.

#### 29b.4: the public API, `group=product`

> Built and checked on 2026-12-06 on top of 29b.3. Checked: the type check of `api`, `contracts`, `shop`, `app` and
> `admin`; ESLint and Prettier on the changed files; the contracts' unit tests (841) and the API's (337);
> `pnpm test:openapi`; the public shop's integration tests and the shop's tenant-leak tests (40 passed, 5 of them new);
> the order, payment, coupon, appearance and storefront admin integration tests (201 passed, unchanged: they all read
> through `shown`, which now has two more columns); and two breaks on purpose (the in-stock rule taken out of the
> face's order, and the cursor moved inside the ranking), each caught by its test. Not run: the shop's e2e suite and
> the Classic guard, because no file of `apps/shop` changed and both run on the shop's mock.

What changes: the list routes (`/public/v1/listings`, and `/public/v1/home` for its grid) answer one card per product
when they get `group=product`, each card with its sizes in `options`. A grouped home page also groups its collections
and its spotlight, and the product page always has its sizes. Without `group=product` every answer is the one from
before 29b.4, with `options: []`, and costs the same: no ranking and no second query. Nothing sends `group=product`
before 29b.6, so no shop's page changes.

How it works, in two queries per page:

1. **The faces.** The filters run on every listing first. Then `row_number() OVER (PARTITION BY product_id …)` ranks
   what is left within each product (in stock first, then on sale, then the lowest variant position), and only rank 1
   stays. The sort, the cursor and the limit run on those faces. So a filter picks among a product's sizes, a sort
   sorts by what the card shows, and a page of 20 is 20 products.
2. **The siblings.** One query for every listing of the page's products (`product_id IN (…)`), in variant order. Each
   card's `options` are its product's listings from it. A sibling that does not match the filter is still a chip:
   a shopper who filtered to ৳500 and sees the 500 g honey can still pick 1 kg.

**Different from the plan above:**

- **A new migration, `0103`.** The plan said "nothing new in the DB", but `omnivo_public` could not read the two
  columns a chip needs: 0064 granted it only a column list on `product_variants` (`id`, `tenant_id`, `product_id`,
  `sku`, `sale_price`, `archived_at`). The face and the chips need `position` (the variants' order), and a chip
  without a pack size needs `option_values` ("Red / XL"). 0103 grants those two. It is its own migration and not a
  line added to 0102, because each part of 29b is its own pull request: 0102 may already have run on the demo and on
  production when 29b.4 merges, and a migration that already ran is never run again.
- **The chip's label has a third step.** The plan says "the pack size, else its variant's option values". A label
  must never be empty (the contract's `min(1)`), and both can be empty: `pack_size` defaults to `''`, and a simple
  product has no option values. So the last step is the listing's name. In practice a product with two listings has
  variants, so its option values are there.
- **A grouped page has its own cursor.** It ends with `'product'`; each kind of page refuses the other kind's cursor
  (`400 invalid_cursor`).
- **The spotlight is grouped too**, on a grouped home page. The plan did not name it; it is a card like the others,
  and a design with chips would otherwise draw one card without them.

##### Migration 0103

```sql
-- Custom SQL migration file, put your code below! --
-- Step 29b.4 (variant_chips): a grouped card lists the product's sizes as chips. The public API
-- puts them in the variants' own order (position), picks the card's face by it, and names a chip
-- by its variant's option values ("Red / XL") when the listing has no pack size. 0064 gave
-- omnivo_public only the columns a card needed then; these two are added here.
--
-- Neither tells a shopper anything the shop does not show: the order is the order the chips are
-- drawn in, and the option values are the chip's words. The other columns stay closed (the
-- timestamps; the barcodes are in their own table, which is closed whole). A column grant adds to
-- 0064's list; it never replaces it. omnivo_shop inherits it (0071)
GRANT SELECT (position, option_values) ON product_variants TO omnivo_public;
```

- `GRANT SELECT (position, option_values)` adds two columns to 0064's list; a column grant never takes the earlier
  columns away.
- Why it is safe: neither column tells a shopper more than the shop shows. The position is the order the chips are
  drawn in, and the option values are the chip's words. The columns that stay closed are the timestamps; the barcodes
  are a table of their own (`product_barcodes`), which `omnivo_public` cannot read at all. The tenant-leak test below
  checks both.
- `omnivo_shop` (the order routes' role) is a member of `omnivo_public` with `INHERIT TRUE` (0071), so it can read
  them too. It needs to: placing an order reads `shown` (below), which now selects the two columns.
- It is additive and runs with the old code: the old API never selects these columns, and a grant changes nothing it
  does.

The `meta/0103_snapshot.json` and `_journal.json` changes are drizzle's own (`drizzle-kit generate --custom --name
storefront-variant-chips` in `packages/db`) and are not shown.

##### The contract: the home page's query

`packages/contracts/src/storefront.ts`:

```diff
@@ -1158,6 +1158,15 @@ export const publicListingParamsSchema = z
 
 export type PublicListingParams = z.input<typeof publicListingParamsSchema>;
 
+// Step 29b.4: the home page's querystring. Only the grouping: the grid is always the first page of
+// /c/all (decision 18), and a collection's cards are the tenant's. A design with variant_chips
+// sends group=product, so the grid's cards and the collections' come grouped like its other pages
+export const publicHomeParamsSchema = z.object({
+  group: publicListingParamsSchema.shape.group,
+});
+
+export type PublicHomeParams = z.input<typeof publicHomeParamsSchema>;
+
 // The API's side: the querystring (parsed) as the clean query the listing search takes. A search
 // of only spaces is no search, as on the shop's pages
 export function listingQueryFromParams(
@@ -1251,6 +1260,7 @@ export const publicStorefrontRoutes = {
       "The shop's home page: hero banner, featured listings, banners and collections (no login)",
     auth: 'public',
     status: 200,
+    query: publicHomeParamsSchema,
     response: shopHomeSchema,
   }),
   listings: defineRoute({
```

- `publicHomeParamsSchema` has only `group`. The grid is always the first page of `/c/all` (decision 18), so it takes
  no filter or sort, and a collection is the tenant's choice.
- `group` is the listings route's own field (`publicListingParamsSchema.shape.group`), not a copy, so the two routes
  can never take different values. An unknown value (`group=pack`) is a 400 on both. That is on purpose: a grouping
  this API does not know must not come back as the plain answer, which the shop would then draw as if it were grouped.
- The home route now has `query`. The shop's API source calls it with no query until 29b.6, which is still valid:
  `group` is optional.

Then regenerate the OpenAPI file, as in 29b.2:

```sh
pnpm --filter @omnivo/contracts gen:openapi
```

##### The faces, the siblings and the chips

`apps/api/src/storefront/listing-sql.ts`:

```diff
@@ -2,6 +2,7 @@ import {
   isMoneyAmount,
   listingPricing,
   SHOP_BADGES,
+  SHOP_LISTING_OPTIONS_MAX,
   SHOP_PAGE_SIZE,
   SHOP_SORTS,
   STOREFRONT_SALE_KINDS,
@@ -10,6 +11,7 @@ import {
   type ShopCategory,
   type ShopImage,
   type ShopListing,
+  type ShopListingOption,
   type ShopListingPage,
   type ShopListingQuery,
   type ShopSort,
@@ -43,7 +45,8 @@ function shownListings(shop: ShopScope): SQL {
            l.description_sections, l.seo_title, l.seo_description,
            l.sale_kind, l.sale_value, l.sale_starts_at, l.sale_ends_at,
            l.product_id, l.variant_id,
-           v.sku, u.name AS unit_name, r.regular, s.on_sale,
+           v.sku, v.position AS variant_position, v.option_values,
+           u.name AS unit_name, r.regular, s.on_sale,
            CASE WHEN s.on_sale THEN r.regular - o.off ELSE r.regular END AS price,
            f.free, f.free > 0 AS in_stock
       FROM storefront_listings l
@@ -153,9 +156,11 @@ export async function selectListings(
   return z.array(listingRowSchema).parse(await tx.execute(listingsSql(shop, sql``, rest)));
 }
 
-// `extra` adds columns to the select list (the page's sort key)
-function listingsSql(shop: ShopScope, extra: SQL, rest: SQL): SQL {
-  return sql`SELECT ${LISTING_COLUMNS}${extra} FROM (${shownListings(shop)}) shown ${rest}`;
+// `extra` adds columns to the select list (the page's sort key). `from` is what `shown` is: the
+// shown listings, or (step 29b.4) one face per product of them (facesOf). Both have the same
+// columns, so LISTING_COLUMNS and every ORDER BY read either one
+function listingsSql(shop: ShopScope, extra: SQL, rest: SQL, from: SQL = shownListings(shop)): SQL {
+  return sql`SELECT ${LISTING_COLUMNS}${extra} FROM (${from}) shown ${rest}`;
 }
 
 function saleOf(row: ListingRow): StorefrontSale | null {
@@ -190,11 +195,143 @@ export function listingWith(row: ListingRow, shop: ShopScope, images: ShopImage[
     badges: row.badges,
     inStock: row.in_stock,
     categoryId: row.category_id,
-    // Step 29b: the sizes come in 29b.4, and only for a request with group=product
+    // Step 29b: none here. The reads that group (a page with group=product, a grouped collection,
+    // the product page) put the sizes in with optionsFor, so every other read stays as it was
     options: [],
   };
 }
 
+// ---------------------------------------------------------------------------------------------
+// Step 29b.4 (variant_chips): a product's sizes. A size is a sibling listing (same product_id),
+// read through `shown` like every card, so a draft size, an archived variant or one with no price
+// is never a chip
+
+// The columns a chip needs on top of a card's: its place among the variants, and the words that
+// name it when the listing has no pack size
+const optionRowSchema = listingRowSchema.extend({
+  variant_position: z.number().int(),
+  option_values: z.array(z.string()),
+});
+
+type OptionRow = z.infer<typeof optionRowSchema>;
+
+// Every shown listing of these products, in each product's variant order. One query for a whole
+// page (or a home page's rows), never one per card. The id breaks a tie: two variants can share a
+// position after an edit in the ERP, and the chips must never swap places between two calls
+export async function siblingsOf(
+  tx: Transaction,
+  shop: ShopScope,
+  productIds: readonly string[],
+): Promise<Map<string, OptionRow[]>> {
+  const rows = z.array(optionRowSchema).parse(
+    await tx.execute(
+      listingsSql(
+        shop,
+        sql`, shown.variant_position, shown.option_values`,
+        sql`WHERE ${idIn(sql`shown.product_id`, [...new Set(productIds)])}
+            ORDER BY shown.product_id, shown.variant_position, shown.id`,
+      ),
+    ),
+  );
+  const byProduct = new Map<string, OptionRow[]>();
+  for (const row of rows) {
+    const list = byProduct.get(row.product_id);
+    if (list === undefined) byProduct.set(row.product_id, [row]);
+    else list.push(row);
+  }
+  return byProduct;
+}
+
+// A card's chips: its product's shown listings, this one included, in the variants' order.
+// [] for a product with one listing: one chip is no choice, and the design draws the pack size
+// as it always did. At most SHOP_LISTING_OPTIONS_MAX, and the card's own listing is always one of
+// them (a chip row without the size the card shows would be wrong), so with more sizes than that
+// the last ones in the order give way
+export function optionsFor(
+  card: ListingRow,
+  siblings: readonly OptionRow[] | undefined,
+  shop: ShopScope,
+): ShopListingOption[] {
+  if (siblings === undefined || siblings.length < 2) return [];
+  const others = siblings
+    .filter((row) => row.id !== card.id)
+    .slice(0, SHOP_LISTING_OPTIONS_MAX - 1)
+    .map((row) => row.id);
+  const kept = new Set([card.id, ...others]);
+  // filter, not a sort: it keeps the order the query gave
+  return siblings.filter((row) => kept.has(row.id)).map((row) => optionOf(row, shop));
+}
+
+function optionOf(row: OptionRow, shop: ShopScope): ShopListingOption {
+  // The same price rules as the card (listingPricing), so a chip and the card it turns into
+  // never show two prices
+  const { price, compareAtPrice, discount } = listingPricing(row.regular, saleOf(row), shop.now);
+  return {
+    listingId: row.id,
+    slug: row.slug,
+    label: chipLabel(row),
+    price,
+    compareAtPrice,
+    discount,
+    inStock: row.in_stock,
+  };
+}
+
+// The chip's words: the pack size the tenant typed ("500 g"), else the variant's option values
+// ("Red / XL"), else the listing's name. The contract wants a label that is never empty: the
+// pack size defaults to '' (0063), and a simple product has no option values. Empty values are
+// left out, so a variant with a blank second option is "Red", not "Red / "
+function chipLabel(row: OptionRow): string {
+  const pack = row.pack_size.trim();
+  if (pack !== '') return pack;
+  const values = row.option_values
+    .map((value) => value.trim())
+    .filter((value) => value !== '')
+    .join(' / ');
+  return values !== '' ? values : row.name;
+}
+
+// Cards with their chips, for a list of rows that already holds one row per product
+export async function cardsWithOptions(
+  tx: Transaction,
+  shop: ShopScope,
+  rows: readonly ListingRow[],
+  cardOf: (row: ListingRow) => ShopListing,
+): Promise<ShopListing[]> {
+  const siblings = await siblingsOf(
+    tx,
+    shop,
+    rows.map((row) => row.product_id),
+  );
+  return rows.map((row) => ({
+    ...cardOf(row),
+    options: optionsFor(row, siblings.get(row.product_id), shop),
+  }));
+}
+
+// One face per product among the listings that pass the filters: in stock before out of stock,
+// then on sale before not, then the lowest variant position, then the id (two variants can share a
+// position). The filters run first (inside), so a price filter of ৳100 to ৳500 on a honey sold at
+// ৳650 (1 kg) and ৳340 (500 g) picks the 500 g listing, and a product with no matching size has no
+// row at all. The sort, the cursor and the limit run after (outside, on the faces), so "Price: low
+// to high" sorts by the price the card shows, and a page of 20 is 20 products.
+// `SELECT shown.*`: the same columns as shownListings plus face_rank, so the caller's `shown`
+// reads it like the plain subquery
+function facesOf(shop: ShopScope, filters: SQL): SQL {
+  return sql`
+    SELECT ranked.* FROM (
+      SELECT shown.*,
+             row_number() OVER (
+               PARTITION BY shown.product_id
+               ORDER BY shown.in_stock DESC, shown.on_sale DESC, shown.variant_position ASC,
+                        shown.id ASC
+             ) AS face_rank
+        FROM (${shownListings(shop)}) shown
+       WHERE ${filters}
+    ) ranked
+    WHERE ranked.face_rank = 1`;
+}
+
 // ---------------------------------------------------------------------------------------------
 // The category and search pages
 
@@ -218,8 +355,15 @@ function sortKeyText(sort: ShopSort): SQL {
 }
 
 // A cursor is [sort, key, id]. The sort is in it, so a cursor from "Price: low to high" sent with
-// "Newest" is refused instead of landing in the middle of another order
-const cursorSchema = z.tuple([z.enum(SHOP_SORTS), z.string().max(300), z.uuid()]);
+// "Newest" is refused instead of landing in the middle of another order. Step 29b.4: a grouped
+// page's cursor ends with 'product'. Its key and id are a face's, and a face is not a row of the
+// plain list (the plain list has the product's other sizes before and after it), so each kind of
+// cursor is refused by the other kind of page. The plain cursor keeps its three items: a shop's
+// cached "Load More" link from before 29b.4 still works
+const cursorSchema = z.union([
+  z.tuple([z.enum(SHOP_SORTS), z.string().max(300), z.uuid()]),
+  z.tuple([z.enum(SHOP_SORTS), z.string().max(300), z.uuid(), z.literal('product')]),
+]);
 
 const pageRowSchema = z.object({ sort_key: z.string() });
 
@@ -227,11 +371,15 @@ function invalidCursor(): AppError {
   return new AppError(400, 'invalid_cursor', 'The cursor is not valid for this list.');
 }
 
-function readCursor(cursor: string | null, sort: ShopSort): [string, string] | null {
+function readCursor(
+  cursor: string | null,
+  sort: ShopSort,
+  group: boolean,
+): [string, string] | null {
   const decoded = decodeCursor(cursor ?? undefined, cursorSchema);
   if (decoded === undefined) return null;
   const [cursorSort, key, id] = decoded;
-  if (cursorSort !== sort) throw invalidCursor();
+  if (cursorSort !== sort || (decoded.length === 4) !== group) throw invalidCursor();
   // The key goes into SQL with a cast: a bad one would be Postgres's cast error, a 500
   const valid =
     sort === 'newest' ? isoSchema.safeParse(key).success : sort === 'name' || isMoneyAmount(key);
@@ -264,7 +412,7 @@ export async function listingPage(
   mediaUrl: string,
 ): Promise<ShopListingPage> {
   const order = ORDERS[query.sort];
-  const after = readCursor(query.cursor, query.sort);
+  const after = readCursor(query.cursor, query.sort, query.group);
   const conditions: SQL[] = [sql`true`];
 
   if (query.category !== null) {
@@ -290,33 +438,51 @@ export async function listingPage(
   // and goes in as a parameter; ::text because Postgres cannot tell the type of a parameter on the
   // left of = ANY by itself
   if (query.badge !== null) conditions.push(sql`${query.badge}::text = ANY(shown.badges)`);
-  if (after !== null) {
-    const [key, id] = after;
-    conditions.push(
-      sql`(${order.key}, shown.id) ${order.desc ? sql`<` : sql`>`} (${key}::${order.cast}, ${id}::uuid)`,
-    );
-  }
+  // Step 29b.4: the cursor compares with what the page is sorted by. On a grouped page that is the
+  // faces, so it goes outside facesOf with the ORDER BY, never in with the filters: inside, it
+  // would drop the earlier sizes of a product and make a later size its face on the next page
+  const cursorCondition =
+    after === null
+      ? sql`true`
+      : sql`(${order.key}, shown.id) ${order.desc ? sql`<` : sql`>`} (${after[0]}::${order.cast}, ${after[1]}::uuid)`;
+  const filters = sql.join(conditions, sql` AND `);
 
   const direction = order.desc ? sql`DESC` : sql`ASC`;
+  const orderAndLimit = sql`ORDER BY ${order.key} ${direction}, shown.id ${direction}
+            LIMIT ${SHOP_PAGE_SIZE + 1}`;
+  const sortKey = sql`, ${sortKeyText(query.sort)} AS sort_key`;
   // One more than a page: if it comes, there is a next page (toPage in pagination/cursor.ts)
-  const rows = z.array(listingRowSchema.extend(pageRowSchema.shape)).parse(
-    await tx.execute(
-      listingsSql(
-        shop,
-        sql`, ${sortKeyText(query.sort)} AS sort_key`,
-        sql`WHERE ${sql.join(conditions, sql` AND `)}
-            ORDER BY ${order.key} ${direction}, shown.id ${direction}
-            LIMIT ${SHOP_PAGE_SIZE + 1}`,
+  const rows = z
+    .array(listingRowSchema.extend(pageRowSchema.shape))
+    .parse(
+      await tx.execute(
+        query.group
+          ? listingsSql(
+              shop,
+              sortKey,
+              sql`WHERE ${cursorCondition} ${orderAndLimit}`,
+              facesOf(shop, filters),
+            )
+          : listingsSql(
+              shop,
+              sortKey,
+              sql`WHERE ${filters} AND ${cursorCondition} ${orderAndLimit}`,
+            ),
       ),
-    ),
-  );
+    );
   const items = rows.slice(0, SHOP_PAGE_SIZE);
   const last = items.at(-1);
+  const cardOf = (row: ListingRow) => listingOf(row, shop, mediaUrl);
   return {
-    items: items.map((row) => listingOf(row, shop, mediaUrl)),
+    // Not grouped: no chips, and no second query, so a Classic shop's page costs what it did
+    items: query.group ? await cardsWithOptions(tx, shop, items, cardOf) : items.map(cardOf),
     nextCursor:
       rows.length > SHOP_PAGE_SIZE && last !== undefined
-        ? encodeCursor([query.sort, last.sort_key, last.id])
+        ? encodeCursor(
+            query.group
+              ? [query.sort, last.sort_key, last.id, 'product']
+              : [query.sort, last.sort_key, last.id],
+          )
         : null,
   };
 }
```

- **`shownListings`** selects `v.position AS variant_position` and `v.option_values`. It is the one subquery every
  public read starts from, so the face and the chips use exactly the same rules as every card (a draft, an archived
  variant or one with no price is never a chip). `LISTING_COLUMNS` does **not** get them: the cards' row schema stays
  the same, so every answer that does not group is unchanged. Only the queries that need them name them.
- **`listingsSql(…, from)`**: `from` is what `shown` is. By default the shown listings, as before; for a grouped page,
  the faces. Both have the same columns, so `LISTING_COLUMNS`, the sort keys in `ORDERS` and the cursor's comparison
  read either one with no change.
- **`facesOf`**: the filters go **inside**, before the ranking; the ranking keeps one row per product.
  - The order of the ranking is the face rule: `in_stock DESC` (a card that can be bought), then `on_sale DESC` (a
    card with a ribbon), then `variant_position ASC` (the first size, as the ERP lists them), then `id ASC`. The id is
    there because two variants can have the same position after an edit; without it, Postgres may pick either one, and
    the face could change between two calls (and the cursor would skip or repeat a card).
  - `SELECT shown.*` inside: the same columns as `shownListings`, plus `face_rank`. The outer query reads it as
    `shown`, so it does not need to know it is reading faces.
- **The cursor goes outside** `facesOf`, with the `ORDER BY`. Inside, it would remove the earlier sizes of a product
  before the ranking, so a later size would become the product's face on the next page, and the product would show
  twice. The paging test catches exactly that (the second break on purpose).
- **The ungrouped query** is built from the same pieces (`filters`, `cursorCondition`, `orderAndLimit`), but in one
  `WHERE` as before. Without a cursor its condition is `true`, which changes nothing.
- **The cursor's two shapes** (`cursorSchema`, a union): a plain page's cursor keeps its three items, so a cached "Load
  More" link from before 29b.4 still works. A grouped one ends with `'product'`. `readCursor` refuses a cursor whose
  shape does not fit the page (`(decoded.length === 4) !== group`): a face's key and id are not a place in the plain
  list, where the product's other sizes are before and after it, and the opposite is just as wrong.
- **`siblingsOf`**: one query for a whole page's products (`idIn` on `product_id`, with the ids deduplicated), never
  one per card. Ordered by `product_id`, then `variant_position`, then `id`, so the loop builds each product's list in
  the chips' order. Its row schema (`optionRowSchema`) is the card's plus the two columns. `variant_position` is a
  `smallint`, which postgres.js returns as a number; `option_values` is a `text[]`, which it returns as an array.
- **`optionsFor`**:
  - Fewer than two listings: `[]`. One chip is no choice, and the design draws the pack size as it always did. The
    contract says the same ("`[]` when the product has one listing").
  - At most `SHOP_LISTING_OPTIONS_MAX` (8), and the card's own listing is always one of them: a chip row that does not
    have the size the card shows would look broken. So it keeps the card's listing and the first seven others, and
    with more sizes than that the last ones give way. `filter` (not a sort) keeps the query's order.
  - `siblings === undefined` cannot happen for a shown card (the card is its own sibling in the same transaction), but
    the type allows it, and `[]` is the safe answer.
- **`optionOf`** prices a chip with `listingPricing`, the same function as the card, so a chip and the card it becomes
  when picked never show two different prices.
- **`chipLabel`**: the pack size (trimmed), else the option values without the empty ones, joined with ` / `, else the
  name (see "Different from the plan").
- **`cardsWithOptions`**: the cards of a page that already has one row per product, with their chips, in one sibling
  query. `listingPage` uses it only when grouped; a plain page maps the rows as before, with no second query.

##### The home page, the collections and the product page

`apps/api/src/storefront/public-storefront.controller.ts` passes the query on:

```diff
@@ -29,8 +29,11 @@ export class PublicStorefrontController {
 
   @Endpoint(routes.publicStorefront.home)
   @Header('Cache-Control', 'no-store')
-  home(@ShopHost() host: string | undefined): Promise<RouteResponse<Routes['home']>> {
-    return this.storefront.home(host);
+  home(
+    { query }: RouteInput<Routes['home']>,
+    @ShopHost() host: string | undefined,
+  ): Promise<RouteResponse<Routes['home']>> {
+    return this.storefront.home(host, query);
   }
 
   @Endpoint(routes.publicStorefront.listings)
```

`apps/api/src/storefront/public-storefront.service.ts`:

```diff
@@ -11,6 +11,7 @@ import {
   shopDeliveryZoneSchema,
   shopDesignIdOf,
   shopDesignOf,
+  type PublicHomeParams,
   type PublicListingParams,
   type PublicShop,
   type ShopCartQuote,
@@ -22,6 +23,7 @@ import {
   type ShopHome,
   type ShopHomeBlock,
   type ShopImage,
+  type ShopListing,
   type ShopListingPage,
   type ShopPaymentMethod,
   type ShopProductPage,
@@ -55,7 +57,9 @@ import {
   listingPage,
   type ListingRow,
   listingWith,
+  optionsFor,
   selectListings,
+  siblingsOf,
 } from './listing-sql.js';
 import { quotedCoupon } from './coupon-sql.js';
 import { bannerPictures, shopImage, type StorefrontImageSize } from './media.js';
@@ -164,7 +168,10 @@ export class PublicStorefrontService {
     );
   }
 
-  home(host: string | undefined): Promise<ShopHome> {
+  // Step 29b.4: `params.group` ('product') groups the grid, the collections and the spotlight, for
+  // a design with variant_chips. Without it the answer is the one from before 29b.4
+  home(host: string | undefined, params: PublicHomeParams): Promise<ShopHome> {
+    const group = params.group === 'product';
     return this.shopDb.read(host, async (tx, shop) => {
       const banners = await tx
         .select()
@@ -180,7 +187,7 @@ export class PublicStorefrontService {
       const featured = await listingPage(
         tx,
         shop,
-        listingQueryFromParams({}),
+        listingQueryFromParams({ group: params.group }),
         await categoriesOf(tx, shop),
         this.mediaUrl,
       );
@@ -190,7 +197,7 @@ export class PublicStorefrontService {
         hero: hero === undefined ? null : this.heroOf(hero),
         featured: featured.items,
         hasMoreFeatured: featured.nextCursor !== null,
-        blocks: await this.blocks(tx, shop, banners),
+        blocks: await this.blocks(tx, shop, banners, group),
         // Step 29b: never in `blocks` above (which takes only image banners), so Classic's list is
         // the same with or without tiles. A broken row is left out before the cap, so it never
         // takes the place of a good tile
@@ -200,7 +207,7 @@ export class PublicStorefrontService {
             return tile === null ? [] : [tile];
           })
           .slice(0, SHOP_TILES_MAX),
-        spotlight: await this.spotlight(tx, shop),
+        spotlight: await this.spotlight(tx, shop, group),
       };
     });
   }
@@ -209,6 +216,10 @@ export class PublicStorefrontService {
     return this.shopDb.read(host, async (tx, shop) => {
       const [row] = await selectListings(tx, shop, sql`WHERE shown.slug = ${slug}`);
       if (row === undefined) throw notFound('Product');
+      // Step 29b.4: always, with no query: the page is one product, and its chips are links to the
+      // other sizes' own pages (decision 2). A design without chips ignores them. Related cards
+      // stay plain: they are other products, and the row draws no chips
+      const siblings = await siblingsOf(tx, shop, [row.product_id]);
       const related = await selectListings(
         tx,
         shop,
@@ -224,6 +235,7 @@ export class PublicStorefrontService {
             shop,
             row.images.slice(0, SHOP_GALLERY_MAX).map((image) => this.image(image, 'large')),
           ),
+          options: optionsFor(row, siblings.get(row.product_id), shop),
           sku: row.sku === null || row.sku === '' ? null : row.sku,
           unitName: row.unit_name,
           descriptionHtml: renderSections(row.description_sections),
@@ -277,7 +289,12 @@ export class PublicStorefrontService {
   // through `shown` like every card, so a draft, an archived product or a listing with no price is
   // null (the design draws its own fallback), and so is another workspace's listing (the FK refuses
   // it anyway). Out of stock still shows: the listing is in the shop, and its card says so
-  private async spotlight(tx: Transaction, shop: ShopScope): Promise<ShopHome['spotlight']> {
+  // Step 29b.4: with chips when grouped, like every other card on that home page
+  private async spotlight(
+    tx: Transaction,
+    shop: ShopScope,
+    group: boolean,
+  ): Promise<ShopHome['spotlight']> {
     const [settings] = await tx
       .select({
         listingId: storefrontSettings.spotlightListingId,
@@ -293,9 +310,12 @@ export class PublicStorefrontService {
     // Only the first photo, but large: the spotlight is drawn big (Bento: a tile two rows high),
     // and a 480px card photo would look soft there. One photo keeps the home answer light
     const [first] = row.images;
+    const listing = listingWith(row, shop, first === undefined ? [] : [this.image(first, 'large')]);
+    if (!group) return { eyebrow: settings?.eyebrow ?? null, listing };
+    const siblings = await siblingsOf(tx, shop, [row.product_id]);
     return {
       eyebrow: settings?.eyebrow ?? null,
-      listing: listingWith(row, shop, first === undefined ? [] : [this.image(first, 'large')]),
+      listing: { ...listing, options: optionsFor(row, siblings.get(row.product_id), shop) },
     };
   }
 
@@ -304,13 +324,14 @@ export class PublicStorefrontService {
     tx: Transaction,
     shop: ShopScope,
     banners: BannerRow[],
+    group: boolean,
   ): Promise<ShopHomeBlock[]> {
     const blocks = await tx
       .select()
       .from(storefrontHomeBlocks)
       .where(eq(storefrontHomeBlocks.tenantId, shop.tenantId))
       .orderBy(asc(storefrontHomeBlocks.position));
-    const collections = await this.collections(tx, shop);
+    const collections = await this.collections(tx, shop, group);
     const bannerById = new Map(banners.map((banner) => [banner.id, banner]));
 
     return blocks.flatMap((block): ShopHomeBlock[] => {
@@ -342,10 +363,14 @@ export class PublicStorefrontService {
   }
 
   // Every collection with the cards it shows now, in its order. A listing the shop does not show
-  // is simply not in `shown`, so the join leaves it out of its row (0064's comment)
+  // is simply not in `shown`, so the join leaves it out of its row (0064's comment).
+  // Step 29b.4, grouped: the tenant's picks stay the faces (a collection is the tenant's choice,
+  // never re-ranked), a second pick of a product already in the row is dropped (its size is one of
+  // the first card's chips), and every card gets its chips
   private async collections(
     tx: Transaction,
     shop: ShopScope,
+    group: boolean,
   ): Promise<Map<string, ShopCollection>> {
     const heads = await tx
       .select()
@@ -364,16 +389,32 @@ export class PublicStorefrontService {
       );
     const ids = [...new Set(items.map((item) => item.listingId))];
     const rows = await selectListings(tx, shop, sql`WHERE ${idIn(sql`shown.id`, ids)}`);
-    const cards = new Map(rows.map((row) => [row.id, listingOf(row, shop, this.mediaUrl)]));
+    const rowById = new Map(rows.map((row) => [row.id, row]));
+    // One sibling query for every row of the home page, and none when not grouped
+    const siblings = group
+      ? await siblingsOf(
+          tx,
+          shop,
+          rows.map((row) => row.product_id),
+        )
+      : null;
 
     const result = new Map<string, ShopCollection>();
     for (const head of heads) {
+      // Per row: the same product may be the face of two different rows
+      const products = new Set<string>();
       const listings = items
         .filter((item) => item.collectionId === head.id)
-        .flatMap((item) => {
-          const card = cards.get(item.listingId);
-          return card === undefined ? [] : [card];
+        .flatMap((item): ShopListing[] => {
+          const row = rowById.get(item.listingId);
+          if (row === undefined) return [];
+          const card = listingOf(row, shop, this.mediaUrl);
+          if (!group) return [card];
+          if (products.has(row.product_id)) return [];
+          products.add(row.product_id);
+          return [{ ...card, options: optionsFor(row, siblings?.get(row.product_id), shop) }];
         })
+        // After the drop, so a dropped second size never takes one of the 24 places
         .slice(0, COLLECTION_MAX);
       if (listings.length > 0) {
         // Step 29b: the subtitle goes to every design; only one with collection_subtitles draws it
```

- **The grid** gets `group` through `listingQueryFromParams({ group })`, so it is still exactly the first page of
  `/c/all`, grouped or not, and the shop's "Load More" under it goes on from where it stops (the test compares the two).
- **The collections**, grouped:
  - The tenant's picks stay the faces. A collection is the tenant's choice; ranking it would show another size than
    the one they picked.
  - A second pick of a product already in the row is dropped: its size is already one of the first card's chips.
    `products` is a new `Set` per row, so the same product can still be in two different rows.
  - The drop happens **before** the cap of 24 (`COLLECTION_MAX`), so a dropped size never takes a place.
  - One sibling query for every listing of every row; none when not grouped (`siblings` is `null`, and the code that
    reads it is only reached when grouped).
  - Not grouped, every card is built as before (`listingOf` per pick), so the answer does not change.
- **The spotlight**, grouped: the same `optionsFor`, with its own small sibling query. Not grouped, it returns before
  that query.
- **The product page** always has its `options`: the page is one product, and a design with chips draws them as links
  to the other sizes' pages (each size keeps its own page, decision 2). A design without chips ignores the field. The
  related cards stay plain: they are other products, and the row draws no chips.

##### Tests

Two helpers in `apps/api/src/testing/storefront.ts`:

```diff
@@ -81,6 +81,50 @@ export async function createProduct(
   return productSchema.parse(res.json());
 }
 
+// Step 29b.4: a product sold in sizes, through the ERP's API like createProduct: one option
+// ("Size") and one variant per size, in the order given, so the variants' positions follow it. The
+// SKU is the name's letters with the size's number ("HONEY-2")
+export async function createSizedProduct(
+  app: NestFastifyApplication,
+  who: SignedIn,
+  unitId: string,
+  name: string,
+  sizes: readonly { size: string; salePrice: string }[],
+): Promise<Product> {
+  const base = name.replace(/\W/g, '').toUpperCase();
+  const res = await app.inject({
+    method: 'POST',
+    url: '/products',
+    headers: bearer(who.accessToken),
+    payload: {
+      code: '',
+      name,
+      type: 'goods',
+      categoryId: '',
+      description: '',
+      baseUnitId: unitId,
+      salesUnitId: '',
+      purchaseUnitId: '',
+      tracking: 'none',
+      hasExpiry: false,
+      taxRateId: '',
+      options: [{ name: 'Size', values: sizes.map((size) => size.size) }],
+      variants: sizes.map((size, index) => ({
+        id: null,
+        sku: `${base}-${String(index + 1)}`,
+        optionValues: [size.size],
+        barcode: '',
+        salePrice: size.salePrice,
+        archived: false,
+      })),
+      units: [],
+      customFields: {},
+    },
+  });
+  expect(res.statusCode, res.body).toBe(201);
+  return productSchema.parse(res.json());
+}
+
 export function variantOf(product: Product): string {
   const [variant] = product.variants;
   if (variant === undefined) throw new Error(`${product.name} has no variant`);
@@ -127,9 +171,13 @@ export interface ListingInput {
   seo?: { title: string; description: string };
   // How long ago it was published. null: a draft. Different ages give "Newest" a known order
   publishedDaysAgo?: number | null;
+  // Step 29b.4: which of the product's variants (the first when left out), and the pack size
+  // printed under the name ('150ml' when left out; '' = none, so a chip falls back to the variant)
+  variantId?: string;
+  packSize?: string;
 }
 
-// One listing of the product's first variant, with two photos and one description section. The
+// One listing of the product's first variant (or `variantId`), with two photos and one description section. The
 // section holds a <script> on purpose: the API must send it as text (decision 8)
 export async function addListing(
   sql: postgres.Sql,
@@ -142,8 +190,9 @@ export async function addListing(
     INSERT INTO storefront_listings (id, tenant_id, product_id, variant_id, category_id, slug, name,
       pack_size, price_override, sale_kind, sale_value, sale_starts_at, sale_ends_at, images,
       description_sections, seo_title, seo_description, published_at)
-    VALUES (gen_random_uuid(), ${tenantId}, ${listing.product.id}, ${variantOf(listing.product)},
-      ${listing.categoryId}, ${listing.slug}, ${listing.name ?? listing.product.name}, '150ml',
+    VALUES (gen_random_uuid(), ${tenantId}, ${listing.product.id},
+      ${listing.variantId ?? variantOf(listing.product)}, ${listing.categoryId}, ${listing.slug},
+      ${listing.name ?? listing.product.name}, ${listing.packSize ?? '150ml'},
       ${listing.priceOverride ?? null}, ${listing.sale?.kind ?? null}, ${listing.sale?.value ?? null},
       ${listing.sale?.startsAt ?? null}, ${listing.sale?.endsAt ?? null},
       ${sql.json(published === null ? [] : [photo(1), photo(2)])},
```

- `createSizedProduct` makes a product with one option ("Size") through the ERP's own API, like `createProduct`, so
  its variants' positions are what the ERP writes (the order given). Each SKU gets the size's number, because two
  variants can never share a SKU.
- `addListing` takes `variantId` (the first variant when left out, as before) and `packSize` (`'150ml'` when left out,
  as before; `''` to test the label's fallback). Every older test calls it without them and gets the same rows.

The public shop's integration tests, one new `describe` at the end:

```diff
@@ -39,6 +39,7 @@ import {
   addCategory,
   addListing,
   createProduct,
+  createSizedProduct,
   insertedId,
   launchShop,
   photo,
@@ -926,3 +927,308 @@ describe('shared data for the designs', () => {
     }
   });
 });
+
+// Step 29b.4 (variant_chips): group=product, one card per product with its sizes as chips. The
+// sizes are listings of one product's variants. Mustard Flower Honey: 250 g (out of stock), 500 g
+// and 1 kg. Cow Ghee: 400 g and 900 g, both out of stock, listed with no pack size, so their chips
+// are named by the variants. Black Seed Oil: one listing, so no chips
+describe('grouped cards (variant_chips)', () => {
+  let honey: Product;
+  let ghee: Product;
+  const SLUGS = ['honey-250', 'honey-500', 'honey-1kg', 'ghee-400', 'ghee-900', 'black-seed-oil'];
+
+  async function home(query = ''): Promise<z.infer<typeof shopHomeSchema>> {
+    const res = await get(`/public/v1/home${query}`);
+    expect(res.statusCode, res.body).toBe(200);
+    return shopHomeSchema.parse(res.json());
+  }
+
+  function variant(made: Product, index: number): string {
+    return made.variants[index]?.id ?? '';
+  }
+
+  // Stock in the shop's warehouse, so the variant's listing is in stock
+  async function stock(made: Product, index: number): Promise<void> {
+    await sql`
+      INSERT INTO stock_balances (tenant_id, warehouse_id, product_id, variant_id, quantity)
+      VALUES (${tenantId}, ${mainWarehouse}, ${made.id}, ${variant(made, index)}, 4)`;
+  }
+
+  beforeAll(async () => {
+    const sized = await addCategory(sql, tenantId, { slug: 'sized', name: 'Sized' });
+    honey = await createSizedProduct(app, owner, pcs, 'Mustard Flower Honey', [
+      { size: '250 g', salePrice: '200' },
+      { size: '500 g', salePrice: '340' },
+      { size: '1 kg', salePrice: '650' },
+    ]);
+    ghee = await createSizedProduct(app, owner, pcs, 'Cow Ghee', [
+      { size: '400 g', salePrice: '520' },
+      { size: '900 g', salePrice: '1100' },
+    ]);
+    const oil = await product('Black Seed Oil', '450');
+    await stock(honey, 1);
+    await stock(honey, 2);
+    await stock(oil, 0);
+    // Published days apart, so "Newest" has one known order, and older than every other test's
+    // listing, so they never land on a first page of /c/all that another test reads
+    const sizes: [Product, number, string, string][] = [
+      [honey, 0, 'honey-250', '250 g'],
+      [honey, 1, 'honey-500', '500 g'],
+      [honey, 2, 'honey-1kg', '1 kg'],
+      [ghee, 0, 'ghee-400', ''],
+      [ghee, 1, 'ghee-900', ''],
+      [oil, 0, 'black-seed-oil', '100 ml'],
+    ];
+    for (const [index, [made, at, slug, packSize]] of sizes.entries()) {
+      await addListing(sql, tenantId, {
+        product: made,
+        variantId: variant(made, at),
+        categoryId: sized,
+        slug,
+        packSize,
+        publishedDaysAgo: 30 + index,
+      });
+    }
+  });
+
+  it('groups the sizes of a product on one card, and leaves the plain answer as it was', async () => {
+    // Without group: one card per listing, with no chips, as before 29b.4
+    const plain = await page('category=sized');
+    expect(plain.map((card) => card.slug)).toEqual(SLUGS);
+    expect(plain.every((card) => card.options.length === 0)).toBe(true);
+
+    const grouped = await page('category=sized&group=product&sort=name');
+    // The honey's face is 500 g: in stock beats 250 g, and the earlier size beats 1 kg. The ghee
+    // has no size in stock, so its first size is the face
+    expect(grouped.map((card) => card.slug)).toEqual(['black-seed-oil', 'ghee-400', 'honey-500']);
+    const [oil, cowGhee, mustard] = grouped;
+    expect(oil?.options).toEqual([]);
+    // Every size, in the variants' order, also the ones the card does not show
+    expect(mustard?.options).toEqual([
+      expect.objectContaining({
+        slug: 'honey-250',
+        label: '250 g',
+        price: '200.0000',
+        inStock: false,
+      }),
+      expect.objectContaining({
+        slug: 'honey-500',
+        label: '500 g',
+        price: '340.0000',
+        inStock: true,
+      }),
+      expect.objectContaining({
+        slug: 'honey-1kg',
+        label: '1 kg',
+        price: '650.0000',
+        inStock: true,
+      }),
+    ]);
+    expect(mustard?.options.map((option) => option.listingId)).toContain(mustard?.id);
+    // No pack size: the chip says the variant's option value
+    expect(cowGhee?.options.map((option) => option.label)).toEqual(['400 g', '900 g']);
+
+    // The product page always has its sizes, so a design can link to the other pages
+    const page1kg = shopProductPageSchema.parse(
+      (await get('/public/v1/products/honey-1kg')).json(),
+    );
+    expect(page1kg.product.options.map((option) => option.slug)).toEqual([
+      'honey-250',
+      'honey-500',
+      'honey-1kg',
+    ]);
+    // Related cards are other listings of the category, never grouped
+    expect(page1kg.related.every((card) => card.options.length === 0)).toBe(true);
+    const oilPage = shopProductPageSchema.parse(
+      (await get('/public/v1/products/black-seed-oil')).json(),
+    );
+    expect(oilPage.product.options).toEqual([]);
+  });
+
+  it('picks the face: in stock, then on sale, then the first size; a filter picks among the sizes', async () => {
+    try {
+      // 1 kg on sale at ৳600: in stock and on sale beats 500 g in stock
+      await sql`
+        UPDATE storefront_listings SET sale_kind = 'price', sale_value = 600
+         WHERE tenant_id = ${tenantId} AND slug = 'honey-1kg'`;
+      const faces = async (query: string) =>
+        (await page(`category=sized&group=product&${query}`)).map((card) => card.slug);
+      expect(await faces('sort=name')).toEqual(['black-seed-oil', 'ghee-400', 'honey-1kg']);
+      // A filter runs before the face is picked: at most ৳500 leaves 250 g and 500 g (and the oil)
+      expect(await faces('sort=name&maxPrice=500')).toEqual(['black-seed-oil', 'honey-500']);
+      // …and the card still offers 1 kg as a chip
+      const [, cheap] = await page('category=sized&group=product&sort=name&maxPrice=500');
+      expect(cheap?.options.map((option) => option.slug)).toContain('honey-1kg');
+      // At least ৳550: only the honey's 1 kg (৳600) and the ghee's 900 g, out of stock as it is
+      expect(await faces('sort=name&minPrice=550')).toEqual(['ghee-900', 'honey-1kg']);
+      // In stock only: the ghee has no card at all
+      expect(await faces('sort=name&inStock=1')).toEqual(['black-seed-oil', 'honey-1kg']);
+      // The sort is by what each card shows: the oil ৳450, the ghee ৳520, the honey ৳600
+      expect(await faces('sort=price_asc')).toEqual(['black-seed-oil', 'ghee-400', 'honey-1kg']);
+      expect(
+        (await page('category=sized&group=product&sort=price_asc')).map((card) => card.price),
+      ).toEqual(['450.0000', '520.0000', '600.0000']);
+    } finally {
+      await sql`
+        UPDATE storefront_listings SET sale_kind = NULL, sale_value = NULL
+         WHERE tenant_id = ${tenantId} AND slug = 'honey-1kg'`;
+    }
+  });
+
+  it('pages over groups with a cursor, each product once, and keeps the two cursors apart', async () => {
+    const category = await addCategory(sql, tenantId, {
+      slug: 'sized-paging',
+      name: 'Sized paging',
+    });
+    // 21 products of two sizes: more than one page of products, and 42 listings
+    for (let n = 0; n < 21; n += 1) {
+      // Three prices for many products: ties that only the id can order
+      const made = await createSizedProduct(app, owner, pcs, `Chips item ${String(n)}`, [
+        { size: 'Small', salePrice: String(100 + (n % 3)) },
+        { size: 'Large', salePrice: String(200 + (n % 3)) },
+      ]);
+      for (const at of [0, 1]) {
+        await addListing(sql, tenantId, {
+          product: made,
+          variantId: variant(made, at),
+          categoryId: category,
+          slug: `chips-item-${String(n)}-${String(at)}`,
+          publishedDaysAgo: 40,
+        });
+      }
+    }
+    async function walk(query: string): Promise<{ ids: string[]; first: string | null }> {
+      const ids: string[] = [];
+      let first: string | null = null;
+      let cursor: string | null = null;
+      do {
+        const after: string = cursor === null ? '' : `&cursor=${cursor}`;
+        const res = await get(`/public/v1/listings?category=sized-paging&${query}${after}`);
+        expect(res.statusCode, res.body).toBe(200);
+        const next = shopListingPageSchema.parse(res.json());
+        ids.push(...next.items.map((card) => card.id));
+        first ??= next.nextCursor;
+        cursor = next.nextCursor;
+      } while (cursor !== null);
+      return { ids, first };
+    }
+    for (const sort of ['newest', 'price_asc', 'price_desc', 'name']) {
+      const grouped = await walk(`group=product&sort=${sort}`);
+      expect(grouped.ids, sort).toHaveLength(21);
+      expect(new Set(grouped.ids).size, sort).toBe(21);
+      // Every face is the Small size: both sizes have no stock, and Small is the first
+      expect(
+        (await page(`category=sized-paging&group=product&sort=${sort}`)).every((card) =>
+          card.slug.endsWith('-0'),
+        ),
+      ).toBe(true);
+      const plain = await walk(`sort=${sort}`);
+      expect(plain.ids, sort).toHaveLength(42);
+    }
+    // A grouped cursor on a plain page, and a plain cursor on a grouped page: both refused
+    const grouped = await walk('group=product');
+    const plain = await walk('');
+    const crossed = [
+      await get(`/public/v1/listings?category=sized-paging&cursor=${grouped.first ?? ''}`),
+      await get(
+        `/public/v1/listings?category=sized-paging&group=product&cursor=${plain.first ?? ''}`,
+      ),
+    ];
+    for (const res of crossed) {
+      expect(res.statusCode).toBe(400);
+      expect(problemOf(res).code).toBe('invalid_cursor');
+    }
+  });
+
+  it('keeps the card own size among at most eight chips', async () => {
+    const category = await addCategory(sql, tenantId, { slug: 'many-sizes', name: 'Many sizes' });
+    const sizes = Array.from({ length: 10 }, (_, n) => ({
+      size: `Size ${String(n + 1)}`,
+      salePrice: String(100 + n),
+    }));
+    const shoe = await createSizedProduct(app, owner, pcs, 'Rubber Sandal', sizes);
+    // Only the tenth size is in stock, so it is the face
+    await stock(shoe, 9);
+    for (const at of sizes.keys()) {
+      await addListing(sql, tenantId, {
+        product: shoe,
+        variantId: variant(shoe, at),
+        categoryId: category,
+        slug: `rubber-sandal-${String(at + 1)}`,
+        packSize: '',
+        publishedDaysAgo: 50,
+      });
+    }
+    const [card] = await page('category=many-sizes&group=product');
+    expect(card?.slug).toBe('rubber-sandal-10');
+    expect(card?.options.map((option) => option.label)).toEqual([
+      'Size 1',
+      'Size 2',
+      'Size 3',
+      'Size 4',
+      'Size 5',
+      'Size 6',
+      'Size 7',
+      'Size 10',
+    ]);
+  });
+
+  it('groups the home page: the grid, a row without a second size, the spotlight', async () => {
+    const row = insertedId(
+      await sql`
+      INSERT INTO storefront_collections (id, tenant_id, title)
+      VALUES (gen_random_uuid(), ${tenantId}, 'Honey corner') RETURNING id::text`,
+    );
+    const id = (slug: string) =>
+      sql`(SELECT id FROM storefront_listings WHERE tenant_id = ${tenantId} AND slug = ${slug})`;
+    await sql`
+      INSERT INTO storefront_collection_items (tenant_id, collection_id, listing_id, position)
+      VALUES (${tenantId}, ${row}, ${id('honey-1kg')}, 1), (${tenantId}, ${row}, ${id('honey-250')}, 2),
+             (${tenantId}, ${row}, ${id('black-seed-oil')}, 3)`;
+    await sql`
+      INSERT INTO storefront_home_blocks (tenant_id, position, banner_id, collection_id)
+      VALUES (${tenantId}, 10, NULL, ${row})`;
+    await sql`
+      UPDATE storefront_settings SET spotlight_listing_id = ${id('honey-500')}
+       WHERE tenant_id = ${tenantId}`;
+    try {
+      const corner = (answer: z.infer<typeof shopHomeSchema>) => {
+        const block = answer.blocks.find(
+          (each) => each.kind === 'collection' && each.collection.title === 'Honey corner',
+        );
+        return block?.kind === 'collection' ? block.collection.listings : [];
+      };
+      const plain = await home();
+      // Without group: the tenant's three picks, no chips anywhere
+      expect(corner(plain).map((card) => card.slug)).toEqual([
+        'honey-1kg',
+        'honey-250',
+        'black-seed-oil',
+      ]);
+      expect(corner(plain).every((card) => card.options.length === 0)).toBe(true);
+      expect(plain.featured.every((card) => card.options.length === 0)).toBe(true);
+      expect(plain.spotlight?.listing.options).toEqual([]);
+
+      const grouped = await home('?group=product');
+      // The tenant's first pick stays the face; the second honey is one of its chips
+      expect(corner(grouped).map((card) => card.slug)).toEqual(['honey-1kg', 'black-seed-oil']);
+      expect(corner(grouped)[0]?.options.map((option) => option.slug)).toEqual([
+        'honey-250',
+        'honey-500',
+        'honey-1kg',
+      ]);
+      // The grid is the first grouped page of /c/all (decision 18), so Load More goes on from it
+      expect(grouped.featured.map((card) => card.id)).toEqual(
+        (await page('group=product')).map((card) => card.id),
+      );
+      expect(grouped.spotlight?.listing).toMatchObject({ slug: 'honey-500' });
+      expect(grouped.spotlight?.listing.options).toHaveLength(3);
+      // A grouping this API does not know is a 400, never the plain answer in disguise
+      expect((await get('/public/v1/home?group=pack')).statusCode).toBe(400);
+    } finally {
+      await sql`UPDATE storefront_settings SET spotlight_listing_id = NULL WHERE tenant_id = ${tenantId}`;
+      await sql`DELETE FROM storefront_home_blocks WHERE collection_id = ${row}`;
+      await sql`DELETE FROM storefront_collections WHERE id = ${row}`;
+    }
+  });
+});
```

- The data: a honey in three sizes (the first out of stock), a ghee in two (both out of stock, with no pack size), and
  an oil with one listing. They are published 30 to 35 days ago, older than every other test's listing, so they never
  push another test's card off the first page of `/c/all`.
- **Plain and grouped on the same data**: without `group` the six listings come back as before, none with chips. With
  it, three cards: the honey's face is 500 g (in stock beats 250 g, and the earlier size beats 1 kg), the ghee's is its
  first size (nothing in stock), and the oil has no chips. The ghee's chips say the option values.
- **The face rule and the filters**: a sale on 1 kg makes it the face (in stock and on sale). `maxPrice=500` makes
  500 g the face again, but 1 kg is still a chip. `minPrice=550` shows the ghee's 900 g, out of stock, because it is
  the only size that matches. `inStock=1` drops the ghee. `price_asc` sorts by the faces' prices. `finally` takes the
  sale off.
- **Paging over groups**: 21 products of two sizes walk to 21 cards (each product once) in every sort, and the plain
  list of the same category to 42. Each kind of cursor is refused on the other kind of page.
- **At most eight chips**: ten sizes, only the tenth in stock. The card is the tenth size, and its chips are sizes 1 to
  7 and 10.
- **The home page**: a row with two picks of the honey and the oil; plain, three cards and no chips; grouped, the
  first honey pick and the oil, the honey with three chips. The grouped grid equals the first grouped page of
  `/c/all`, and the spotlight has its chips. `group=pack` is a 400. `finally` takes the row and the spotlight away.

The shop's tenant-leak tests:

```diff
@@ -264,8 +264,11 @@ describe('the omnivo_public role', () => {
       drizzleSql`SELECT count(*) FROM parties`,
       drizzleSql`SELECT count(*) FROM invoices`,
       drizzleSql`SELECT count(*) FROM journal_entries`,
-      // product_variants: the SKU and price are granted, the barcode and options are not
-      drizzleSql`SELECT option_values FROM product_variants`,
+      // product_variants: the SKU, the price, and since 29b.4 the position and the option values
+      // (a size chip's order and words) are granted; nothing else is. The barcodes have their own
+      // table, closed whole
+      drizzleSql`SELECT updated_at FROM product_variants`,
+      drizzleSql`SELECT count(*) FROM product_barcodes`,
       drizzleSql`SELECT * FROM products`,
       // stock_balances: only whether there is any, never what it is worth
       drizzleSql`SELECT batch_id FROM stock_balances`,
```

`SELECT option_values` used to be the "permission denied" example; 0103 grants it now. Two other reads take its place:
a column of `product_variants` that stays closed (`updated_at`) and the barcodes' table. The test still asserts
`42501` for each.

**Nothing is removed** in 29b.4.

**Done when:** `pnpm db:migrate` runs 0103; `pnpm typecheck` passes; `pnpm test` passes; `pnpm test:openapi` passes;
the public shop's and the shop's tenant-leak integration tests pass (`npx vitest run
src/storefront/public-storefront.int.spec.ts src/storefront/storefront.tenant-leak.int.spec.ts` in `apps/api`), and so
do the order tests (`src/storefront/orders/`), which read `shown` too; `pnpm format` prints no `warn` line.

#### 29b.5a: the admin contracts, routes and tests

> Built and checked on 2026-12-06 on top of 29b.4. Checked: the type check of `contracts`, `api`, `app`, `shop` and
> `admin`; ESLint and Prettier on the changed files; the contracts' unit tests (858) and the API's (337); the app's
> storefront tests (53); `pnpm test:openapi`; the appearance integration tests (38, 7 of them new), the storefront
> admin tests (40, 2 new), the admin tenant-leak tests (21, 4 new), and the public shop's and the shop's tenant-leak
> tests (40, unchanged); and two breaks on purpose (the 4-tile limit raised, and the design settings taking a version
> for a row that does not exist), caught by three tests. Not run: the shop's e2e suite and the Classic guard (no file
> of `apps/shop` changed), and the app's e2e suite (no screen changed yet: that is 29b.5b).

29b.5 is built in two parts. **29b.5a** (this part) gives the ERP its API: the admin contracts for every piece of
shared data 29b.1 put in the DB, five new routes, the services behind them, and their tests. **29b.5b** gives the ERP
its screens: `useDesignHas()`, the editors behind it, their words, the mock API (MSW) and the e2e tests.

What changes for the API:

- **Categories** take and answer `altName` (the second name, "মধু"), `icon` and `tint`.
- **Listings** take and answer `altName`, and their badges may be the extra ones (`organic`, `seasonal`).
- **Collections** take and answer `subtitle`.
- **The hero** takes and answers `headlineHighlight`, `highlightColor` and `tileImage`.
- **Tiles** (new): `POST /storefront/appearance/tiles`, `PUT` and `DELETE /storefront/appearance/tiles/:id`. At most
  4. They are rows of `storefront_banners` with kind `tile`.
- **The spotlight** (new): `PUT /storefront/appearance/spotlight`, the listing and its eyebrow.
- **Design settings** (new): `PUT /storefront/design-settings`, one design's own options (Bento's promise cards).
- **`GET /storefront/appearance`** also answers `tiles`, `spotlight` and `designSettings`, so the Appearance page still
  needs one read.

Every route takes these fields **whatever design the shop draws**. This is the "shared data" rule: the data belongs to
the shop, not to a design. A Classic shop can fill them in before it moves to Bento, and moving back keeps them. Only
the ERP's screens hide what the shop's design does not draw (29b.5b).

That rule has one trap, and this part closes it: **a form that does not show a field must still send its saved value
back.** Every save sends the whole object, and a field left out takes its default (`null`). So if a Classic shop's
listing form did not carry `altName`, the first save from it would wipe the second name a Bento shop had typed. Each
form's values builder in the app therefore copies the new fields from the answer, even though no box shows them yet,
and a test checks the round trip.

**Different from the plan above:**

- **29b.5 is two parts** (a and b), each of a size one session can build and check.
- **Tiles have no position and no Move up / Move down.** Their order is the order they were made (`created_at, id`),
  as 29b.3 already reads them. Four tiles are few enough to delete and add again; a `position` column can come later
  without breaking anything.
- **The design settings route is `PUT /storefront/design-settings`, with `design` in the body**, not
  `/storefront/design-settings/:design`. The body is a union keyed by `design`, so the contract checks `settings` with
  that design's own schema. With the design in the address, the body's schema could not depend on it.
- **The Appearance answer carries the settings of the shop's current design only.** That is the only design whose
  options the page shows. A shop's other rows stay in the table, untouched.
- **New input fields have defaults** (`.default(null)`), so a request without them (an ERP tab opened before the
  deploy, a script) still passes and means "none". The two that a form sends back from an answer (`headlineHighlight`
  and `subtitle`) are also `.nullable()`, because the answer says `null` for "none" and the form must be able to send
  that back as it got it.
- **Tiles reuse the banners' audit actions** (`storefront_banner.created`, `.updated`, `.deleted`; the snapshot says
  `kind: tile`) and the home page's lock (`lockHome`). A tile is a banner row, and one lock for the whole look keeps two
  adds at once from both taking the fourth place.
- **The design settings have their own service** (`design-settings.service.ts`), not more code in the appearance
  service, which is already the largest file of the module.
- **`createTile` is a plan-gated route** (`feature.storefront`), like every other route that starts something in the
  shop. `gating.spec.ts` fails for an unclassified create route, so it had to go into the list.

##### The contracts: categories and listings

`packages/contracts/src/storefront-admin.ts`:

```diff
@@ -14,7 +14,12 @@ import {
   storefrontSectionsSchema,
 } from './storefront-content.js';
 import { SHOP_BADGES, SHOP_PAYMENT_METHODS, shopDeliveryZoneSchema } from './storefront.js';
-import { SHOP_DESIGN_DEFAULT, SHOP_DESIGN_IDS } from './storefront-designs.js';
+import {
+  SHOP_CATEGORY_ICONS,
+  SHOP_DESIGN_DEFAULT,
+  SHOP_DESIGN_IDS,
+  SHOP_TINTS,
+} from './storefront-designs.js';
 
 // Step 26g: the ERP's Storefront screens. storefront.ts is what the shop reads, storefront-content.ts
 // the raw material both sides share (the sale, the sections, the photo {id, alt}); this file is what
@@ -130,6 +135,19 @@ function withSlug<T extends z.ZodType<{ name: string; slug: string }>>(schema: T
 const nameSchema = (max: number) =>
   z.string().trim().min(1, errorCode('required')).max(max, errorCode('too_long'));
 
+// Step 29b (alt_names): a second name under the name, for example in Bangla ("মধু" under "Honey").
+// 80 like the tables' alt_name checks. '' = none (NULL); NFC like every name the shop searches.
+// .default(null): a request without it (a script, or an ERP tab opened before 29b) is a save with
+// no second name, and the form always sends it
+export const STOREFRONT_ALT_NAME_MAX = 80;
+const altNameSchema = z
+  .string()
+  .trim()
+  .max(STOREFRONT_ALT_NAME_MAX, errorCode('too_long'))
+  .transform((value) => (value === '' ? null : value.normalize('NFC')))
+  .nullable()
+  .default(null);
+
 // A social link ends up in an <a href> on every page of the shop: https only, never javascript: or
 // plain http (the table's storefront_settings_social_check says the same). '' = no link
 const socialLinkSchema = optionalText(300).refine(
@@ -315,6 +333,11 @@ export const storefrontCategorySchema = z.object({
   position: z.number().int(),
   // Listings directly in it, drafts too: a category with any cannot be deleted
   listingCount: z.number().int(),
+  // Step 29b: the second name, the icon and the tint (alt_names, category_icons). A key this code
+  // does not know reads as null (the API maps it), never as a failed answer
+  altName: z.string().nullable(),
+  icon: z.enum(SHOP_CATEGORY_ICONS).nullable(),
+  tint: z.enum(SHOP_TINTS).nullable(),
   version: z.number().int(),
   updatedAt: z.iso.datetime(),
 });
@@ -326,10 +349,28 @@ const parentIdSchema = z
   .transform((value) => (value === '' ? null : value))
   .nullable();
 
+// The icon and tint selects send '' for "None"; a key not in the list is refused here (decision 7:
+// the DB does not check the lists, so this is the only door)
+const categoryIconSchema = z
+  .union([z.enum(SHOP_CATEGORY_ICONS), z.literal('')])
+  .transform((value) => (value === '' ? null : value))
+  .nullable()
+  .default(null);
+const categoryTintSchema = z
+  .union([z.enum(SHOP_TINTS), z.literal('')])
+  .transform((value) => (value === '' ? null : value))
+  .nullable()
+  .default(null);
+
 const categoryFieldsSchema = z.object({
   parentId: parentIdSchema,
   name: nameSchema(80),
   slug: slugInputSchema,
+  // Step 29b: shared data. Every shop may keep them; the ERP shows the boxes only when the shop's
+  // design draws them (designHas), and sends the saved values back unchanged when it does not
+  altName: altNameSchema,
+  icon: categoryIconSchema,
+  tint: categoryTintSchema,
 });
 
 // Step 26h: /c/all is the shop's "All Products" page, which the shop answers before it looks for a
@@ -508,6 +549,8 @@ export const storefrontListingSchema = z.object({
   slug: z.string(),
   name: z.string(),
   packSize: z.string(),
+  // Step 29b (alt_names): null = none
+  altName: z.string().nullable(),
   priceOverride: z.string().nullable(),
   sale: storefrontSaleSchema.nullable(),
   badges: z.array(z.enum(SHOP_BADGES)),
@@ -565,10 +608,13 @@ export const updateStorefrontListingInputSchema = withSlug(
     name: nameSchema(120),
     slug: slugInputSchema,
     packSize: z.string().trim().max(40, errorCode('too_long')),
+    // Step 29b (alt_names)
+    altName: altNameSchema,
     categoryId: z.uuid(errorCode('required')),
     priceOverride: priceOverrideSchema,
     sale: storefrontSaleSchema.nullable(),
-    // Each badge once, in the order the shop lists them
+    // Each badge once, in the order the shop lists them. Step 29b: Organic and Seasonal too, on any
+    // shop (shared data); the editor offers them only when the design draws them (extra_badges)
     badges: z
       .array(z.enum(SHOP_BADGES))
       .transform((badges) => SHOP_BADGES.filter((badge) => badges.includes(badge))),
```

- **`altNameSchema`** is shared by categories and listings. `trim()` first, so a name of spaces is none. `max(80)`
  (`STOREFRONT_ALT_NAME_MAX`): a second name sits under the first on a card, so it is short. `''` becomes `null`,
  because the table keeps "no second name" as NULL, never as an empty string (the public API sends `null` and the shop
  draws nothing). `normalize('NFC')`: Bangla can be typed in two forms that look the same (a letter with its sign as
  one code point, or as two). The search in 29b.3 compares the stored text with what the shopper types, so both are
  kept in one form; otherwise "মধু" typed on one keyboard would not find "মধু" saved from another.
  `.nullable().default(null)`: an old form sends nothing, and that means none.
- **`categoryIconSchema` and `categoryTintSchema`** take a key of `SHOP_CATEGORY_ICONS` / `SHOP_TINTS` or `''`. The
  ERP's select starts with "None", whose value is `''` (a native `<select>` cannot hold `null`), and the schema turns
  it into `null`. An unknown key is refused here (`400`), while the public contract only drops one (`.catch(null)`):
  the admin route is where a wrong key must stop, and the shop must never fail because of one.
- **`storefrontCategorySchema`** (the answer) gets the three fields as `nullable`, with no default: the API always
  sends them.
- **The listing's input** gets `altName`, and its answer too. The badges need no change here: since 29b.2 the badge
  enum is `SHOP_BADGES`, which has `organic` and `seasonal`, and the API keeps them in that order.

##### The contracts: the hero, tiles, spotlight, collections and design settings

`packages/contracts/src/storefront-appearance.ts`:

```diff
@@ -8,7 +8,8 @@ import {
   storefrontListingSummarySchema,
 } from './storefront-admin.js';
 import { storefrontImageSchema, storefrontSectionsSchema } from './storefront-content.js';
-import { SHOP_TEXT_PAGES } from './storefront.js';
+import { SHOP_TEXT_PAGES, SHOP_TILES_MAX } from './storefront.js';
+import { bentoSettingsSchema, classicSettingsSchema } from './storefront-designs.js';
 import { versionSchema } from './fields.js';
 
 // Step 26h: the second half of the ERP's Storefront menu. Appearance (the logo and the two colors,
@@ -228,6 +229,10 @@ const optionalWords = (max: number) =>
     .max(max, errorCode('too_long'))
     .transform((value) => (value === '' ? null : value));
 
+// Step 29b (spotlight): the color a new highlight starts with, a warm yellow that keeps 6.8:1 on the
+// default panel (#54260a)
+export const STOREFRONT_HIGHLIGHT_DEFAULT_COLOR = '#f2b35a';
+
 const heroFieldsSchema = z.object({
   href: storefrontLinkSchema,
   headline: requiredText(STOREFRONT_HEADLINE_MAX),
@@ -240,6 +245,16 @@ const heroFieldsSchema = z.object({
   panelColor: hexColorInputSchema,
   buttonColor: hexColorInputSchema,
   buttonTextColor: hexColorInputSchema,
+  // Step 29b (spotlight): what only a design that draws the hero as a tile shows (Bento); Classic
+  // ignores all three. The defaults make a request without them (a script, an ERP tab opened
+  // before 29b) a hero with none of them, and the form always sends them.
+  // A part of the headline drawn in highlightColor ("straight from the hive"). '' or null = none:
+  // null too, so a form can send back what the answer gave it (the answer says null)
+  headlineHighlight: optionalWords(STOREFRONT_HEADLINE_MAX).nullable().default(null),
+  // The form keeps a color in its box even with no highlight; the schema drops it then (below)
+  highlightColor: hexColorInputSchema.nullable().default(null),
+  // The hero's square picture in a tile layout. null = none: the design draws the hero without one
+  tileImage: storefrontImageSchema.nullable().default(null),
 });
 
 // The hero's two checks (decision 3). The button's label is 16px: 4.5:1. The headline is white on
@@ -265,12 +280,50 @@ function checkHeroContrast(
   }
 }
 
+// Step 29b: the highlight's checks, on its two boxes. It must be a part of the headline as typed
+// (case and all), or the design has nothing to color: "Honey" is not in "Pure honey". Its color is
+// then required, and keeps 3:1 on the panel: the hero's headline is large text (36px), like the
+// white words beside it. No highlight, no check: the color is dropped by the transform below
+function checkHeroHighlight(
+  value: {
+    headline: string;
+    headlineHighlight: string | null;
+    highlightColor: string | null;
+    panelColor: string;
+  },
+  ctx: z.RefinementCtx,
+): void {
+  if (value.headlineHighlight === null) return;
+  if (!value.headline.includes(value.headlineHighlight)) {
+    ctx.addIssue({
+      code: 'custom',
+      path: ['headlineHighlight'],
+      message: errorCode('storefront_highlight_not_in_headline'),
+    });
+  }
+  if (value.highlightColor === null) {
+    ctx.addIssue({ code: 'custom', path: ['highlightColor'], message: errorCode('required') });
+  } else if (contrastRatio(value.highlightColor, value.panelColor) < CONTRAST_LARGE_TEXT) {
+    ctx.addIssue({
+      code: 'custom',
+      path: ['highlightColor'],
+      message: errorCode('storefront_highlight_contrast'),
+    });
+  }
+}
+
 // One PUT makes the hero or changes it. version null = "there is no hero yet": if another tab made
 // one meanwhile, the API answers version_conflict instead of making a second (the table allows
-// one hero per shop, storefront_banners_hero_idx)
+// one hero per shop, storefront_banners_hero_idx). Step 29b: with no highlight the color is saved
+// as NULL, because the table keeps the two together (storefront_banners_kind_check)
 export const saveStorefrontHeroInputSchema = heroFieldsSchema
   .extend({ version: versionSchema.nullable() })
-  .superRefine(checkHeroContrast);
+  .superRefine(checkHeroContrast)
+  .superRefine(checkHeroHighlight)
+  .transform((value) => ({
+    ...value,
+    highlightColor: value.headlineHighlight === null ? null : value.highlightColor,
+  }));
 export type SaveStorefrontHeroInput = z.infer<typeof saveStorefrontHeroInputSchema>;
 export type StorefrontHeroFormValues = z.input<typeof saveStorefrontHeroInputSchema>;
 
@@ -287,6 +340,10 @@ export const storefrontHeroSchema = z.object({
   panelColor: z.string(),
   buttonColor: z.string(),
   buttonTextColor: z.string(),
+  // Step 29b (spotlight)
+  headlineHighlight: z.string().nullable(),
+  highlightColor: z.string().nullable(),
+  tileImage: storefrontImageViewSchema.nullable(),
   version: z.number().int(),
   updatedAt: z.iso.datetime(),
 });
@@ -328,6 +385,146 @@ export const storefrontBannerSchema = z.object({
 });
 export type StorefrontBanner = z.infer<typeof storefrontBannerSchema>;
 
+// ---------------------------------------------------------------------------------------------
+// Tiles (step 29b, `tiles`)
+
+// A tile is a small bento block beside the hero (Bento's "Honey week"): words on a color, an
+// optional picture and a link. Never a home block: a tile has no place in Classic's list, so
+// adding one can never change a Classic page, and it does not count toward the twelve blocks. A
+// shop keeps up to four (the public answer's SHOP_TILES_MAX); a design draws only its first
+// `limits.tiles` of them, oldest first (SHOP_DESIGNS)
+export const STOREFRONT_TILES_MAX = SHOP_TILES_MAX;
+// Two short lines in a 1 × 1 tile at the design's large size
+export const STOREFRONT_TILE_HEADLINE_MAX = 40;
+
+// The colors a new tile starts with: honey on cream, 8.4:1
+export const STOREFRONT_TILE_DEFAULT_COLORS = {
+  backgroundColor: '#f6e7c8',
+  textColor: '#5a3a0a',
+} as const;
+
+const tileFieldsSchema = z.object({
+  href: storefrontLinkSchema,
+  // The small word above the headline ("This week"); '' = none
+  eyebrow: optionalWords(STOREFRONT_EYEBROW_MAX),
+  headline: requiredText(STOREFRONT_TILE_HEADLINE_MAX),
+  backgroundColor: hexColorInputSchema,
+  textColor: hexColorInputSchema,
+  // null = words only
+  image: storefrontImageSchema.nullable(),
+});
+
+// The eyebrow is small text, so both words keep 4.5:1, not the large text's 3:1
+function checkTileContrast(
+  value: { backgroundColor: string; textColor: string },
+  ctx: z.RefinementCtx,
+): void {
+  if (contrastRatio(value.backgroundColor, value.textColor) < CONTRAST_TEXT) {
+    ctx.addIssue({
+      code: 'custom',
+      path: ['textColor'],
+      message: errorCode('storefront_tile_contrast'),
+    });
+  }
+}
+
+export const createStorefrontTileInputSchema = tileFieldsSchema.superRefine(checkTileContrast);
+export const updateStorefrontTileInputSchema = tileFieldsSchema
+  .extend({ version: versionSchema })
+  .superRefine(checkTileContrast);
+export type CreateStorefrontTileInput = z.infer<typeof createStorefrontTileInputSchema>;
+export type UpdateStorefrontTileInput = z.infer<typeof updateStorefrontTileInputSchema>;
+export type StorefrontTileFormValues = z.input<typeof createStorefrontTileInputSchema>;
+
+export const storefrontTileSchema = z.object({
+  id: z.uuid(),
+  href: z.string(),
+  eyebrow: z.string().nullable(),
+  headline: z.string(),
+  backgroundColor: z.string(),
+  textColor: z.string(),
+  image: storefrontImageViewSchema.nullable(),
+  version: z.number().int(),
+  updatedAt: z.iso.datetime(),
+});
+export type StorefrontTile = z.infer<typeof storefrontTileSchema>;
+
+// ---------------------------------------------------------------------------------------------
+// The spotlight (step 29b, `spotlight`)
+
+// The listing a design shows large on the home page (Bento's 1 × 2 card), and the word above it.
+// Two columns of storefront_settings, so the save takes the settings row's version, like the logo
+// and the colors: the three cards cannot overwrite each other unseen
+export const STOREFRONT_SPOTLIGHT_EYEBROW_MAX = 30;
+
+export const saveStorefrontSpotlightInputSchema = z.object({
+  version: versionSchema,
+  // The product box's "None" sends '': the design then picks its own (Bento: the first listing of
+  // the first collection)
+  listingId: z
+    .union([z.uuid(errorCode('storefront_listing_invalid')), z.literal('')])
+    .transform((value) => (value === '' ? null : value))
+    .nullable(),
+  // '' = the design's own word ("Best seller")
+  eyebrow: optionalWords(STOREFRONT_SPOTLIGHT_EYEBROW_MAX),
+});
+export type SaveStorefrontSpotlightInput = z.infer<typeof saveStorefrontSpotlightInputSchema>;
+export type StorefrontSpotlightFormValues = z.input<typeof saveStorefrontSpotlightInputSchema>;
+
+export const storefrontSpotlightSchema = z.object({
+  // As the catalog shows it, drafts too: the card says when the shop does not show it now
+  listing: storefrontListingSummarySchema.nullable(),
+  eyebrow: z.string().nullable(),
+  // The settings row's version after the save, for the logo's form too
+  version: z.number().int(),
+});
+export type StorefrontSpotlight = z.infer<typeof storefrontSpotlightSchema>;
+
+// ---------------------------------------------------------------------------------------------
+// Design settings (step 29b, 8.8)
+
+// One design's own options for this shop (Bento: its four promise cards). One member per design,
+// with that design's schema (SHOP_DESIGNS[id].settings), so the route checks a save with the right
+// one and the form gets typed settings. A new design adds its member here, as in
+// storefront-designs.ts's designAnswerSchema. The design is in the body, not the address: the
+// discriminated union then picks the schema, and the contract's own check (the route's pipe)
+// gives every box its error. version null = this shop has no row for the design yet
+export const saveStorefrontDesignSettingsInputSchema = z.discriminatedUnion('design', [
+  z.object({
+    design: z.literal('classic'),
+    version: versionSchema.nullable(),
+    settings: classicSettingsSchema,
+  }),
+  z.object({
+    design: z.literal('bento'),
+    version: versionSchema.nullable(),
+    settings: bentoSettingsSchema,
+  }),
+]);
+export type SaveStorefrontDesignSettingsInput = z.infer<
+  typeof saveStorefrontDesignSettingsInputSchema
+>;
+
+// What is saved, read through the design's schema with .catch, like the public answer
+// (shopDesignSchema): a shape another version wrote is the design's defaults, never a failed read
+const designSettingsView = {
+  version: z.number().int().nullable(),
+  updatedAt: z.iso.datetime().nullable(),
+};
+export const storefrontDesignSettingsSchema = z.discriminatedUnion('design', [
+  z.object({
+    design: z.literal('classic'),
+    settings: classicSettingsSchema.catch(() => classicSettingsSchema.parse({})),
+    ...designSettingsView,
+  }),
+  z.object({
+    design: z.literal('bento'),
+    settings: bentoSettingsSchema.catch(() => bentoSettingsSchema.parse({})),
+    ...designSettingsView,
+  }),
+]);
+export type StorefrontDesignSettings = z.infer<typeof storefrontDesignSettingsSchema>;
+
 // ---------------------------------------------------------------------------------------------
 // Collections
 
@@ -335,6 +532,8 @@ export type StorefrontBanner = z.infer<typeof storefrontBannerSchema>;
 // would never show
 export const STOREFRONT_COLLECTION_ITEMS_MAX = 24;
 export const STOREFRONT_COLLECTION_TITLE_MAX = 60;
+// Step 29b (collection_subtitles): one line under the title, as the table's subtitle check
+export const STOREFRONT_COLLECTION_SUBTITLE_MAX = 60;
 export const STOREFRONT_COLLECTION_ICONS = ['fire'] as const;
 
 // The listings in their order, each once. At least one: a row with nothing in it is not drawn, and
@@ -359,6 +558,9 @@ const listingIdsSchema = z
 
 const collectionFieldsSchema = z.object({
   title: requiredText(STOREFRONT_COLLECTION_TITLE_MAX),
+  // Step 29b: "Most loved this week"; '' or null = none. Default for a request without it, and null
+  // so a form can send back what the answer gave it, as the hero's highlight
+  subtitle: optionalWords(STOREFRONT_COLLECTION_SUBTITLE_MAX).nullable().default(null),
   // 'fire' = the flame after the title ("Hot & Trending Right Now"); null = no icon
   icon: z.enum(STOREFRONT_COLLECTION_ICONS).nullable(),
   listingIds: listingIdsSchema,
@@ -377,6 +579,8 @@ export type StorefrontCollectionFormValues = z.input<typeof createStorefrontColl
 export const storefrontCollectionSummarySchema = z.object({
   id: z.uuid(),
   title: z.string(),
+  // Step 29b
+  subtitle: z.string().nullable(),
   icon: z.enum(STOREFRONT_COLLECTION_ICONS).nullable(),
   listingCount: z.number().int(),
   publishedCount: z.number().int(),
@@ -410,6 +614,12 @@ export const storefrontAppearanceSchema = z.object({
   theme: storefrontThemeSchema,
   hero: storefrontHeroSchema.nullable(),
   blocks: z.array(storefrontHomeBlockSchema),
+  // Step 29b: oldest first, the order the shop draws them in. Every shop gets them; the page shows
+  // their cards only when the design draws them (designHas)
+  tiles: z.array(storefrontTileSchema),
+  spotlight: storefrontSpotlightSchema,
+  // The settings of the shop's current design
+  designSettings: storefrontDesignSettingsSchema,
 });
 export type StorefrontAppearance = z.infer<typeof storefrontAppearanceSchema>;
 
@@ -581,6 +791,58 @@ export const storefrontAppearanceRoutes = {
     query: deleteStorefrontVersionQuerySchema,
     response: z.void(),
   }),
+  saveSpotlight: defineRoute({
+    method: 'PUT',
+    path: '/storefront/appearance/spotlight',
+    summary: 'Pick the listing a design shows large on the home page, and the word above it',
+    auth: 'bearer',
+    permission: 'storefront.manage',
+    status: 200,
+    body: saveStorefrontSpotlightInputSchema,
+    response: storefrontSpotlightSchema,
+  }),
+  createTile: defineRoute({
+    method: 'POST',
+    path: '/storefront/appearance/tiles',
+    summary: 'Add a tile (words on a color, a picture, a link) that some designs draw by the hero',
+    auth: 'bearer',
+    permission: 'storefront.manage',
+    status: 201,
+    body: createStorefrontTileInputSchema,
+    response: storefrontTileSchema,
+  }),
+  updateTile: defineRoute({
+    method: 'PUT',
+    path: '/storefront/appearance/tiles/:id',
+    summary: "Change a tile's words, colors, picture or link",
+    auth: 'bearer',
+    permission: 'storefront.manage',
+    status: 200,
+    params: idParamsSchema,
+    body: updateStorefrontTileInputSchema,
+    response: storefrontTileSchema,
+  }),
+  deleteTile: defineRoute({
+    method: 'DELETE',
+    path: '/storefront/appearance/tiles/:id',
+    summary: 'Delete a tile',
+    auth: 'bearer',
+    permission: 'storefront.manage',
+    status: 204,
+    params: idParamsSchema,
+    query: deleteStorefrontVersionQuerySchema,
+    response: z.void(),
+  }),
+  saveDesignSettings: defineRoute({
+    method: 'PUT',
+    path: '/storefront/design-settings',
+    summary: "Save a design's own options for this shop (Bento: its promise cards)",
+    auth: 'bearer',
+    permission: 'storefront.manage',
+    status: 200,
+    body: saveStorefrontDesignSettingsInputSchema,
+    response: storefrontDesignSettingsSchema,
+  }),
   moveHomeBlock: defineRoute({
     method: 'POST',
     path: '/storefront/appearance/home/move',
```

- **The hero's three new fields** are optional with a default, for the same reason as above.
  - `headlineHighlight` uses the same `optionalWords` helper as the line and the eyebrow (trim, `''` = none), and
    `.nullable()` so the form can send back the `null` the answer gave it.
  - `highlightColor` is `nullable`: the form keeps a color in its box even while there is no highlight, so a person
    who clears the highlight and types it again does not lose the color. The transform at the end of
    `saveStorefrontHeroInputSchema` sets it to `null` when there is no highlight, so the table never keeps a color
    nobody sees (the table's check in 0101 wants both or neither).
  - `tileImage` is a picture like the others (`{ id, alt }`), or `null` for none.
- **`checkHeroHighlight`** runs only when there is a highlight:
  - The highlight must be part of the headline (`includes`), or the design would have nothing to color. The error goes
    on the highlight's box.
  - It needs a color (`required`), and the color needs 3:1 against the panel (`CONTRAST_LARGE_TEXT`): the headline is
    large text (36px and up), the same rule as the white headline's own check.
- **The tiles:**
  - `tileFieldsSchema`: a link (`storefrontLinkSchema`, the same rules as a banner's: no `javascript:`, no `//host`),
    an optional eyebrow, a headline of at most 40 characters (a tile is a quarter of the grid), two colors, and a
    picture or `null` (a tile may be words only).
  - `checkTileContrast` asks 4.5:1 between the words and the fill (`CONTRAST_TEXT`): the eyebrow is small text, so the
    large-text rule would not be enough. The error goes on `textColor`, the box a person changes to fix it.
  - `STOREFRONT_TILE_DEFAULT_COLORS` (a light honey fill and dark brown words, 8.4:1) give the dialog a pair that
    passes, like the hero's defaults.
  - Create and update are one schema; update adds `version`.
- **The spotlight**: `listingId` is a uuid or `''` (the product box's "None"), turned into `null`. A wrong id gets the
  error code `storefront_listing_invalid`, the same code the API uses for a listing that is not this workspace's, so
  the form shows one message for both. `version` is the settings row's version: the spotlight is two columns of that
  row, like the logo and the colors.
- **The design settings**:
  - The input is a discriminated union on `design`, one member per design, each with that design's own `settings`
    schema from the registry. So Bento's promise cards are checked as Bento's, and Classic takes only `{}`.
  - `version: null` means "this shop has no row for this design yet".
  - The answer's `settings` uses `.catch(defaults)`: a row an older or a newer version wrote, in a shape this code does
    not know, reads as the design's defaults, never as a failed page.
- **The collection's `subtitle`**: at most 60 characters, optional with a default, and `nullable` for the round trip.
- **The routes**: five, all `storefront.manage`. `deleteTile` takes the version in the query, like every delete here
  (a DELETE has no body). `createTile` answers 201.

`packages/contracts/src/errors.ts`, `audit.ts` and `gating.ts`:

```diff
@@ -703,10 +703,17 @@ export const ERROR_CODES = [
   'storefront_accent_contrast',
   'storefront_button_contrast',
   'storefront_panel_contrast',
-  // The limits (decision 6): six picture banners, eight collections, twelve blocks on the page
+  // Step 29b: a tile's words on its color (4.5:1), the hero's highlight on its panel (3:1, large
+  // text), and a highlight that is not a part of the headline it colors
+  'storefront_tile_contrast',
+  'storefront_highlight_contrast',
+  'storefront_highlight_not_in_headline',
+  // The limits (decision 6): six picture banners, eight collections, twelve blocks on the page.
+  // Step 29b: four tiles
   'storefront_banners_full',
   'storefront_collections_full',
   'storefront_home_full',
+  'storefront_tiles_full',
   // A collection with no listing, one listing twice in it, or one that is not this workspace's
   'storefront_collection_empty',
   'storefront_listing_twice',
```

```diff
@@ -281,6 +281,10 @@ export const AUDIT_ACTIONS = [
   'storefront.home_moved',
   'storefront.page_saved',
   'storefront.page_deleted',
+  // Step 29b: the spotlight is two columns of the settings row, and a design's own options belong
+  // to the shop too (the design is in the changes). A tile is a banner (kind: tile)
+  'storefront.spotlight_updated',
+  'storefront.design_settings_saved',
   'storefront_banner.created',
   'storefront_banner.updated',
   'storefront_banner.deleted',
```

```diff
@@ -67,6 +67,9 @@ export const PLAN_GATED_ROUTES = {
     storefrontRoutes.publishListing,
     storefrontAppearanceRoutes.createBanner,
     storefrontAppearanceRoutes.createCollection,
+    // Step 29b: a tile is one more block of the look, like a banner. The spotlight and the design
+    // settings change what exists (saves of the settings row and its options), so they stay open
+    storefrontAppearanceRoutes.createTile,
     storefrontCouponRoutes.createCoupon,
     storefrontCouponRoutes.restoreCoupon,
     storefrontPaymentRoutes.createPaymentGateway,
```

- Four new error codes: the tile's and the highlight's contrast, a highlight that is not in the headline, and the
  fifth tile.
- Two new audit actions: the spotlight and the design settings. A tile needs none of its own (it is a banner).
- `createTile` joins `feature.storefront`: a workspace whose plan has no shop can still read and change what it made,
  but not start something new.

Then run `pnpm gen:openapi` from the root, so `packages/contracts/openapi.json` has the new routes and fields.
`pnpm test:openapi` fails until it is regenerated.

##### Contract tests

```diff
@@ -100,7 +100,15 @@ describe('a shop category', () => {
         name: 'Diabetic Corner',
         slug: '',
       }),
-    ).toEqual({ parentId: null, name: 'Diabetic Corner', slug: 'diabetic-corner' });
+    ).toEqual({
+      parentId: null,
+      name: 'Diabetic Corner',
+      slug: 'diabetic-corner',
+      // Step 29b: a request without them (an older form, a script) saves none
+      altName: null,
+      icon: null,
+      tint: null,
+    });
   });
 
   it('keeps a slug the tenant typed, lower-cased', () => {
@@ -157,6 +165,46 @@ describe('a shop category', () => {
         .slug,
     ).toBe('all-natural');
   });
+
+  // Step 29b (alt_names, category_icons): the selects' "None" is '', a typed second name is NFC
+  it('takes a second name, an icon and a tint, and the empty boxes as none', () => {
+    const decomposed = 'মধু'.normalize('NFD');
+    expect(
+      createStorefrontCategoryInputSchema.parse({
+        parentId: '',
+        name: 'Honey',
+        slug: '',
+        altName: ` ${decomposed} `,
+        icon: 'honey',
+        tint: 'amber',
+      }),
+    ).toMatchObject({ altName: 'মধু'.normalize('NFC'), icon: 'honey', tint: 'amber' });
+    expect(
+      updateStorefrontCategoryInputSchema.parse({
+        parentId: '',
+        name: 'Honey',
+        slug: 'honey',
+        version: 2,
+        altName: '',
+        icon: '',
+        tint: '',
+      }),
+    ).toMatchObject({ altName: null, icon: null, tint: null });
+  });
+
+  // Decision 7: the DB does not check the lists, so the contract is the only door
+  it('refuses an icon or a tint that is not in the lists, and a second name over 80', () => {
+    const result = createStorefrontCategoryInputSchema.safeParse({
+      parentId: '',
+      name: 'Honey',
+      slug: '',
+      altName: 'ম'.repeat(81),
+      icon: 'beehive',
+      tint: 'purple',
+    });
+    expect(Object.keys(errorsOf(result)).sort()).toEqual(['altName', 'icon', 'tint']);
+    expect(errorsOf(result).altName).toEqual(['too_long']);
+  });
 });
 
 // A settings form as the page sends it, before the tenant changes anything
@@ -310,9 +358,22 @@ describe('the listing editor', () => {
       priceOverride: null,
       seoTitle: null,
       seoDescription: null,
+      // Step 29b: not in LISTING (the form before 29b) = no second name
+      altName: null,
     });
   });
 
+  // Step 29b: shared data, so any shop may save them; the editor shows them by design
+  it('takes a second name and the extra badges, in the shop’s order', () => {
+    expect(
+      updateStorefrontListingInputSchema.parse({
+        ...LISTING,
+        altName: 'নিম ফেস ওয়াশ',
+        badges: ['seasonal', 'new', 'organic'],
+      }),
+    ).toMatchObject({ altName: 'নিম ফেস ওয়াশ', badges: ['new', 'organic', 'seasonal'] });
+  });
+
   it('keeps each badge once, in the shop’s order', () => {
     expect(
       updateStorefrontListingInputSchema.parse({
```

```diff
@@ -8,8 +8,14 @@ import {
   CONTRAST_TEXT,
   formatContrast,
   relativeLuminance,
+  createStorefrontTileInputSchema,
+  saveStorefrontDesignSettingsInputSchema,
   saveStorefrontHeroInputSchema,
   saveStorefrontPageInputSchema,
+  saveStorefrontSpotlightInputSchema,
+  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+  STOREFRONT_TILE_DEFAULT_COLORS,
+  storefrontDesignSettingsSchema,
   SHOP_CREAM,
   SHOP_WHITE,
   STOREFRONT_COLLECTION_ITEMS_MAX,
@@ -288,6 +294,170 @@ describe('a text page', () => {
   });
 });
 
+// Step 29b: what only some designs draw. Shared data: the contract takes them from any shop
+describe('the hero’s highlight and tile picture', () => {
+  it('saves a hero without them as none, as a form from before 29b sends it', () => {
+    expect(saveStorefrontHeroInputSchema.parse(HERO)).toMatchObject({
+      headlineHighlight: null,
+      highlightColor: null,
+      tileImage: null,
+    });
+  });
+
+  it('takes a part of the headline with a color that keeps 3:1 on the panel', () => {
+    const hero = saveStorefrontHeroInputSchema.parse({
+      ...HERO,
+      headline: 'Pure honey, straight from the hive',
+      headlineHighlight: 'straight from the hive',
+      highlightColor: STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+      tileImage: { id: PHOTO, alt: 'A jar of honey' },
+    });
+    expect(hero.headlineHighlight).toBe('straight from the hive');
+    expect(hero.highlightColor).toBe(STOREFRONT_HIGHLIGHT_DEFAULT_COLOR);
+    expect(hero.tileImage).toEqual({ id: PHOTO, alt: 'A jar of honey' });
+  });
+
+  // As typed, case and all: the design colors exactly those letters
+  it('refuses words that are not in the headline, and a highlight with no color', () => {
+    const result = saveStorefrontHeroInputSchema.safeParse({
+      ...HERO,
+      headline: 'Pure honey',
+      headlineHighlight: 'Honey',
+      highlightColor: null,
+    });
+    expect(errorsOf(result)).toEqual({
+      headlineHighlight: ['storefront_highlight_not_in_headline'],
+      highlightColor: ['required'],
+    });
+  });
+
+  it('refuses a highlight color too close to the panel', () => {
+    const result = saveStorefrontHeroInputSchema.safeParse({
+      ...HERO,
+      headline: 'Pure honey',
+      headlineHighlight: 'honey',
+      highlightColor: '#6b3410',
+    });
+    expect(errorsOf(result)).toEqual({ highlightColor: ['storefront_highlight_contrast'] });
+  });
+
+  // The table keeps the two together; the color box keeps a color while the words are empty
+  it('drops the color when the highlight is emptied', () => {
+    expect(
+      saveStorefrontHeroInputSchema.parse({
+        ...HERO,
+        headlineHighlight: '  ',
+        highlightColor: '#6b3410',
+      }),
+    ).toMatchObject({ headlineHighlight: null, highlightColor: null });
+  });
+});
+
+describe('a tile', () => {
+  const TILE = {
+    href: '/c/honey',
+    eyebrow: '',
+    headline: 'Honey week',
+    ...STOREFRONT_TILE_DEFAULT_COLORS,
+    image: null,
+  };
+
+  it('starts with colors that pass, and saves an empty eyebrow as none', () => {
+    expect(createStorefrontTileInputSchema.parse(TILE)).toMatchObject({
+      eyebrow: null,
+      image: null,
+    });
+  });
+
+  it('refuses words that do not stand out from the tile’s color', () => {
+    const result = createStorefrontTileInputSchema.safeParse({
+      ...TILE,
+      backgroundColor: '#f6e7c8',
+      textColor: '#c9a86a',
+    });
+    expect(errorsOf(result)).toEqual({ textColor: ['storefront_tile_contrast'] });
+  });
+
+  it('needs a headline, and the picture’s alt text when it has one', () => {
+    const result = createStorefrontTileInputSchema.safeParse({
+      ...TILE,
+      headline: '',
+      image: { id: PHOTO, alt: '' },
+    });
+    expect(errorsOf(result)).toEqual({ headline: ['required'], 'image.alt': ['required'] });
+  });
+});
+
+describe('the spotlight', () => {
+  it('saves "None" and an empty word as null: the design picks its own', () => {
+    expect(
+      saveStorefrontSpotlightInputSchema.parse({ version: 4, listingId: '', eyebrow: ' ' }),
+    ).toEqual({ version: 4, listingId: null, eyebrow: null });
+  });
+
+  it('keeps the word to 30 letters', () => {
+    const result = saveStorefrontSpotlightInputSchema.safeParse({
+      version: 4,
+      listingId: LISTING,
+      eyebrow: 'B'.repeat(31),
+    });
+    expect(errorsOf(result)).toEqual({ eyebrow: ['too_long'] });
+  });
+});
+
+describe('a collection’s subtitle', () => {
+  it('is none when empty or not sent', () => {
+    const base = { title: 'Best sellers', icon: null, listingIds: [LISTING] };
+    expect(createStorefrontCollectionInputSchema.parse(base).subtitle).toBeNull();
+    expect(
+      createStorefrontCollectionInputSchema.parse({ ...base, subtitle: ' Most loved this week ' })
+        .subtitle,
+    ).toBe('Most loved this week');
+  });
+});
+
+describe('design settings', () => {
+  const PROMISE = { icon: 'delivery', title: 'Delivery in Dhaka', line: 'Next day' } as const;
+
+  it('checks a save with the schema of the design it names', () => {
+    expect(
+      saveStorefrontDesignSettingsInputSchema.parse({
+        design: 'bento',
+        version: null,
+        settings: { promises: [PROMISE] },
+      }),
+    ).toEqual({ design: 'bento', version: null, settings: { promises: [PROMISE] } });
+    const five = saveStorefrontDesignSettingsInputSchema.safeParse({
+      design: 'bento',
+      version: 2,
+      settings: { promises: [PROMISE, PROMISE, PROMISE, PROMISE, PROMISE] },
+    });
+    expect(Object.keys(errorsOf(five))).toEqual(['settings.promises']);
+  });
+
+  it('refuses a design this code does not know', () => {
+    expect(
+      saveStorefrontDesignSettingsInputSchema.safeParse({
+        design: 'marble',
+        version: null,
+        settings: {},
+      }).success,
+    ).toBe(false);
+  });
+
+  // A row another version wrote never breaks the Appearance page
+  it('reads a saved shape it cannot use as the design’s defaults', () => {
+    expect(
+      storefrontDesignSettingsSchema.parse({
+        design: 'bento',
+        settings: { promises: 'four cards' },
+        version: 3,
+        updatedAt: '2026-12-06T08:00:00.000Z',
+      }).settings,
+    ).toEqual({ promises: [] });
+  });
+});
+
 describe('the Appearance routes', () => {
   it('all need storefront.manage', () => {
     for (const route of Object.values(storefrontAppearanceRoutes)) {
```

- A category's second name is kept NFC and trimmed, and `''` for any of the three is none; an unknown icon or tint and
  an 81-character name are refused, each on its own box.
- A listing keeps its second name and takes the extra badges, in the shop's order.
- The hero: a save without the new fields (a form from before 29b) is none; a highlight with a color that keeps 3:1;
  words that are not in the headline, a highlight with no color, a color too close to the panel; and the color dropped
  when the highlight is emptied.
- A tile: the default colors pass and an empty eyebrow is none; words too close to the fill; a headline and a
  picture's alt text are needed. The test that checks the headline leaves out `href` on purpose: an empty link gives
  two errors (`required` and `storefront_link_format`), and the test checks one.
- The spotlight: "None" and an empty word are `null`; the word keeps to 30 letters.
- A collection's subtitle is none when empty or not sent.
- The design settings: each design's own schema checks its `settings`; an unknown design is refused; a stored shape the
  code does not know reads as the defaults.

##### The words

```diff
@@ -7972,6 +7972,9 @@ export const en = {
         home_moved: 'Moved a block on the shop’s home page',
         page_saved: 'Wrote or changed a shop page',
         page_deleted: 'Deleted a shop page',
+        // Step 29b
+        spotlight_updated: 'Changed the shop’s spotlight product',
+        design_settings_saved: 'Changed the options of the shop’s design',
       },
       storefront_banner: {
         created: 'Added a shop banner',
@@ -8314,6 +8317,21 @@ export const en = {
       collected: 'Collected',
       charges: 'Charges',
       net: 'To the bank',
+      // Step 29b: what only some designs show (a category's and a listing's second name, icon and
+      // tint, a collection's subtitle, a tile, the hero's highlight, the spotlight), and a
+      // design's own options (their change says only "changed")
+      altName: 'Second name',
+      tint: 'Color',
+      subtitle: 'Subtitle',
+      textColor: 'Words color',
+      tileImage: 'Tile picture',
+      tileAlt: 'What the tile picture shows',
+      headlineHighlight: 'Highlighted words',
+      highlightColor: 'Highlight color',
+      spotlightListingId: 'Spotlight product',
+      spotlightEyebrow: 'Word above the spotlight',
+      design: 'Design',
+      settings: 'Options',
     },
     loadFailed: "Couldn't load the audit log. Refresh the page to try again.",
   },
@@ -9492,9 +9510,16 @@ export const en = {
       'The button’s words are hard to read on it. Make one of the two colors lighter or darker.',
     storefront_panel_contrast:
       'The white headline is hard to read on this panel. Pick a darker panel color.',
+    storefront_tile_contrast:
+      'The tile’s words are hard to read on its color. Make one of the two colors lighter or darker.',
+    storefront_highlight_contrast:
+      'The highlighted words are hard to read on the panel. Pick a lighter or darker highlight color.',
+    storefront_highlight_not_in_headline:
+      'Type words that are in the headline, exactly as they are written there.',
     storefront_banners_full: 'The home page has 6 picture banners already. Remove one first.',
     storefront_collections_full: 'The home page has 8 collections already. Remove one first.',
     storefront_home_full: 'The home page has 12 blocks already. Remove one first.',
+    storefront_tiles_full: 'The shop has 4 tiles already. Remove one first.',
     storefront_collection_empty: 'Add at least one product to the collection.',
     storefront_listing_twice: 'This product is in the collection twice. Remove one.',
     storefront_listing_invalid: 'Pick a product from the shop’s catalog.',
```

```diff
@@ -7323,6 +7323,9 @@ export const bn: Messages = {
         home_moved: 'শপের হোম পেজের একটা ব্লক সরিয়েছেন',
         page_saved: 'শপের একটা পেজ লিখেছেন বা বদলেছেন',
         page_deleted: 'শপের একটা পেজ মুছেছেন',
+        // Step 29b
+        spotlight_updated: 'শপের স্পটলাইট প্রোডাক্ট বদলেছেন',
+        design_settings_saved: 'শপের ডিজাইনের অপশন বদলেছেন',
       },
       storefront_banner: {
         created: 'শপের ব্যানার যোগ করেছেন',
@@ -7654,6 +7657,19 @@ export const bn: Messages = {
       collected: 'রাইডার নিয়েছেন',
       charges: 'চার্জ',
       net: 'ব্যাংকে এসেছে',
+      // Step 29b
+      altName: 'দ্বিতীয় নাম',
+      tint: 'রং',
+      subtitle: 'সাবটাইটেল',
+      textColor: 'লেখার রং',
+      tileImage: 'টাইলের ছবি',
+      tileAlt: 'টাইলের ছবিতে কী আছে',
+      headlineHighlight: 'হাইলাইট করা শব্দ',
+      highlightColor: 'হাইলাইটের রং',
+      spotlightListingId: 'স্পটলাইট প্রোডাক্ট',
+      spotlightEyebrow: 'স্পটলাইটের ওপরের শব্দ',
+      design: 'ডিজাইন',
+      settings: 'অপশন',
     },
     loadFailed: 'অডিট লগ আনা যায়নি। পেজটা রিফ্রেশ করে আবার চেষ্টা করুন।',
   },
@@ -8750,9 +8766,16 @@ export const bn: Messages = {
     storefront_button_contrast:
       'বাটনের লেখা বাটনের ওপর পড়া কঠিন। দুটো রঙের একটা আরও হালকা বা গাঢ় করুন।',
     storefront_panel_contrast: 'এই প্যানেলে সাদা শিরোনাম পড়া কঠিন। প্যানেলের রং আরেকটু গাঢ় করুন।',
+    storefront_tile_contrast:
+      'টাইলের রঙের ওপর এর লেখা পড়া কঠিন। দুটো রঙের একটা আরও হালকা বা গাঢ় করুন।',
+    storefront_highlight_contrast:
+      'হাইলাইট করা শব্দগুলো প্যানেলের ওপর পড়া কঠিন। হাইলাইটের রং আরও হালকা বা গাঢ় করুন।',
+    storefront_highlight_not_in_headline:
+      'শিরোনামে যে শব্দগুলো আছে, ঠিক যেভাবে লেখা আছে সেভাবেই লিখুন।',
     storefront_banners_full: 'হোম পেজে আগে থেকেই ৬টা ছবির ব্যানার আছে। আগে একটা সরান।',
     storefront_collections_full: 'হোম পেজে আগে থেকেই ৮টা কালেকশন আছে। আগে একটা সরান।',
     storefront_home_full: 'হোম পেজে আগে থেকেই ১২টা ব্লক আছে। আগে একটা সরান।',
+    storefront_tiles_full: 'শপে আগে থেকেই ৪টা টাইল আছে। আগে একটা সরান।',
     storefront_collection_empty: 'কালেকশনে অন্তত একটা প্রোডাক্ট দিন।',
     storefront_listing_twice: 'এই প্রোডাক্ট কালেকশনে দুইবার আছে। একটা সরান।',
     storefront_listing_invalid: 'শপের ক্যাটালগ থেকে একটা প্রোডাক্ট বাছুন।',
```

The four errors' texts, the two audit actions, and the audit log's labels for the new fields (second name, tint,
subtitle, words color, tile picture, highlight, highlight color, spotlight product, spotlight word, design, options).
The audit page shows a field by its label; without one it would show the raw key. The words of the editors themselves
come in 29b.5b, with the editors.

##### The API: categories, listings and collections

`apps/api/src/storefront/admin/categories.service.ts`:

```diff
@@ -1,8 +1,9 @@
 import { Inject, Injectable } from '@nestjs/common';
-import type {
-  CreateStorefrontCategoryInput,
-  StorefrontCategory,
-  UpdateStorefrontCategoryInput,
+import {
+  type CreateStorefrontCategoryInput,
+  shopCategorySchema,
+  type StorefrontCategory,
+  type UpdateStorefrontCategoryInput,
 } from '@omnivo/contracts';
 import { storefrontCategories, storefrontListings } from '@omnivo/db';
 import { and, asc, count, eq, isNull, max, sql } from 'drizzle-orm';
@@ -28,11 +29,32 @@ function toCategory(row: CategoryRow, listingCount: number): StorefrontCategory
     name: row.name,
     position: row.position,
     listingCount,
+    // Step 29b: the shop's own reading of the two keys (.catch(null)), so a key a newer version
+    // saved, then rolled back, is "none" on this screen too, never a failed answer
+    altName: row.altName,
+    icon: shopCategorySchema.shape.icon.parse(row.icon),
+    tint: shopCategorySchema.shape.tint.parse(row.tint),
     version: row.version,
     updatedAt: row.updatedAt.toISOString(),
   };
 }
 
+// The audit's view of a category. Step 29b: its second name, icon and tint too, so the log shows
+// "icon: none → honey"
+function snapshot(
+  row: Pick<CategoryRow, 'name' | 'slug' | 'altName' | 'icon' | 'tint'>,
+  parent: string | null,
+) {
+  return {
+    name: row.name,
+    slug: row.slug,
+    parent,
+    altName: row.altName,
+    icon: row.icon,
+    tint: row.tint,
+  };
+}
+
 export function slugTaken(): AppError {
   return new AppError(409, 'storefront_slug_taken', 'Another one in the shop has this link.', {
     fieldErrors: { slug: ['storefront_slug_taken'] },
@@ -113,6 +135,9 @@ export class StorefrontCategoriesService {
             // NFC, like every name the shop searches (26f, decision 34)
             name: input.name.normalize('NFC'),
             position: await this.endOf(tx, input.parentId),
+            altName: input.altName,
+            icon: input.icon,
+            tint: input.tint,
             updatedBy: currentPrincipal().userId,
           })
           .returning();
@@ -121,7 +146,7 @@ export class StorefrontCategoriesService {
           action: 'storefront_category.created',
           entityType: 'storefront_category',
           entityId: row.id,
-          changes: created({ name: row.name, slug: row.slug, parent: parent?.name ?? null }),
+          changes: created(snapshot(row, parent?.name ?? null)),
         });
         return toCategory(row, 0);
       });
@@ -149,6 +174,9 @@ export class StorefrontCategoriesService {
             // A new parent: the end of its list, with everything under it coming along (the
             // children point at this row, not at a place)
             ...(moved && { position: await this.endOf(tx, input.parentId) }),
+            altName: input.altName,
+            icon: input.icon,
+            tint: input.tint,
             version: sql`${storefrontCategories.version} + 1`,
             updatedBy: currentPrincipal().userId,
           })
@@ -162,8 +190,8 @@ export class StorefrontCategoriesService {
           entityType: 'storefront_category',
           entityId: id,
           changes: diff(
-            { name: before.name, slug: before.slug, parent: parentBefore?.name ?? null },
-            { name: after.name, slug: after.slug, parent: parentAfter?.name ?? null },
+            snapshot(before, parentBefore?.name ?? null),
+            snapshot(after, parentAfter?.name ?? null),
           ),
         });
         return toCategory(after, await this.listingCount(tx, id));
```

- `toCategory` reads `icon` and `tint` through the **public** contract's fields (`shopCategorySchema.shape.icon`),
  which have `.catch(null)`. The column is plain text (29b.1 checks only its shape), so a key a newer version wrote
  must not fail the ERP's list either.
- `snapshot()` is the audit's view, now one function for create, update and delete, with the three new fields. Before
  this part the view was written out in each place; with six fields that would drift.

`apps/api/src/storefront/admin/listings.service.ts` and `collections.service.ts`:

```diff
@@ -47,6 +47,8 @@ const rowSchema = z.object({
   slug: z.string(),
   name: z.string(),
   pack_size: z.string(),
+  // Step 29b (alt_names)
+  alt_name: z.string().nullable(),
   category_id: z.uuid(),
   category_name: z.string(),
   price_override: z.string().nullable(),
@@ -126,7 +128,8 @@ function listingsSql(
               WHERE b.tenant_id = l.tenant_id AND b.variant_id = l.variant_id
                 AND b.warehouse_id = ${warehouseId}::uuid) > 0`;
   return sql`
-    SELECT l.id::text, l.slug, l.name, l.pack_size, l.category_id::text, c.name AS category_name,
+    SELECT l.id::text, l.slug, l.name, l.pack_size, l.alt_name, l.category_id::text,
+           c.name AS category_name,
            l.price_override::text, l.sale_kind, l.sale_value::text,
            ${isoText(sql`l.sale_starts_at`)} AS sale_starts_at,
            ${isoText(sql`l.sale_ends_at`)} AS sale_ends_at,
@@ -181,6 +184,7 @@ function snapshot(row: {
   name: string;
   slug: string;
   packSize: string;
+  altName: string | null;
   categoryId: string;
   priceOverride: string | null;
   sale: StorefrontSale | null;
@@ -195,6 +199,7 @@ function snapshot(row: {
     name: row.name,
     slug: row.slug,
     packSize: row.packSize,
+    altName: row.altName,
     categoryId: row.categoryId,
     // Like the table: "229" and "229.0000" are one price (addMoney writes 4 decimals)
     priceOverride: row.priceOverride === null ? null : addMoney(row.priceOverride, '0'),
@@ -220,6 +225,7 @@ function snapshotOf(row: Row) {
     name: row.name,
     slug: row.slug,
     packSize: row.pack_size,
+    altName: row.alt_name,
     categoryId: row.category_id,
     priceOverride: row.price_override,
     sale: saleOf(row),
@@ -428,6 +434,7 @@ export class StorefrontListingsService {
             name: input.name.normalize('NFC'),
             slug: input.slug,
             packSize: input.packSize,
+            altName: input.altName,
             categoryId: input.categoryId,
             priceOverride: input.priceOverride,
             saleKind: input.sale?.kind ?? null,
@@ -711,6 +718,7 @@ export class StorefrontListingsService {
       slug: row.slug,
       name: row.name,
       packSize: row.pack_size,
+      altName: row.alt_name,
       priceOverride: row.price_override,
       sale: saleOf(row),
       badges: row.badges,
```

```diff
@@ -34,6 +34,8 @@ import { notSetUp, StorefrontSettingsService } from './settings.service.js';
 const summaryRowSchema = z.object({
   id: z.uuid(),
   title: z.string(),
+  // Step 29b (collection_subtitles)
+  subtitle: z.string().nullable(),
   icon: z.enum(STOREFRONT_COLLECTION_ICONS).nullable(),
   version: z.number().int(),
   updated_at: z.iso.datetime(),
@@ -46,7 +48,7 @@ const summaryRowSchema = z.object({
 // waits there until it is published
 function summarySql(where: SQL): SQL {
   return sql`
-    SELECT c.id::text, c.title, c.icon, c.version, ${isoText(sql`c.updated_at`)} AS updated_at,
+    SELECT c.id::text, c.title, c.subtitle, c.icon, c.version, ${isoText(sql`c.updated_at`)} AS updated_at,
            count(i.listing_id)::int AS listing_count,
            (count(i.listing_id) FILTER (
              WHERE l.published_at IS NOT NULL AND p.archived_at IS NULL AND v.archived_at IS NULL
@@ -68,9 +70,18 @@ function listingGone(error: unknown): AppError | null {
   return new AppError(409, 'storefront_listing_invalid', 'A listing is not in the shop.');
 }
 
-// The audit's view: the title, the icon and the listings in their order, as text
-function snapshot(row: { title: string; icon: string | null }, listingIds: readonly string[]) {
-  return { title: row.title, icon: row.icon, listings: listingIds.join(', ') };
+// The audit's view: the title, the subtitle (step 29b), the icon and the listings in their order,
+// as text
+function snapshot(
+  row: { title: string; subtitle: string | null; icon: string | null },
+  listingIds: readonly string[],
+) {
+  return {
+    title: row.title,
+    subtitle: row.subtitle,
+    icon: row.icon,
+    listings: listingIds.join(', '),
+  };
 }
 
 // Step 26h: the rows of hand-picked listings on the home page ("Hot & Trending Right Now"). Each
@@ -112,6 +123,7 @@ export class StorefrontCollectionsService {
           .values({
             tenantId: getTenantId(),
             title: input.title.normalize('NFC'),
+            subtitle: input.subtitle === null ? null : input.subtitle.normalize('NFC'),
             icon: input.icon,
             updatedBy: currentPrincipal().userId,
           })
@@ -144,6 +156,7 @@ export class StorefrontCollectionsService {
           .update(storefrontCollections)
           .set({
             title: input.title.normalize('NFC'),
+            subtitle: input.subtitle === null ? null : input.subtitle.normalize('NFC'),
             icon: input.icon,
             // The listings are part of the collection: a form open on it should know they changed
             version: sql`${storefrontCollections.version} + 1`,
@@ -192,6 +205,7 @@ export class StorefrontCollectionsService {
         entityId: id,
         changes: diff(snapshot(before, listingIdsBefore), {
           title: null,
+          subtitle: null,
           icon: null,
           listings: null,
         }),
@@ -296,6 +310,7 @@ function toSummary(row: z.infer<typeof summaryRowSchema>): StorefrontCollectionS
   return {
     id: row.id,
     title: row.title,
+    subtitle: row.subtitle,
     icon: row.icon,
     listingCount: row.listing_count,
     publishedCount: row.published_count,
```

- The listing's SQL selects `l.alt_name`, its row schema and answer have it, and the update saves it. The audit's
  snapshot names it, so the log says when a second name changed.
- The collection's `subtitle` is in its SQL, its snapshot, its insert and update (NFC, as a title), and in the
  deleted entry's "everything to null".

##### The API: the design settings service

`apps/api/src/storefront/admin/design-settings.service.ts` (new):

```ts
import { Inject, Injectable } from '@nestjs/common';
import {
  type SaveStorefrontDesignSettingsInput,
  type ShopDesignId,
  type StorefrontDesignSettings,
  storefrontDesignSettingsSchema,
} from '@omnivo/contracts';
import { storefrontDesignSettings } from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';

import { audit } from '../../common/audit/audit.js';
import { isUniqueViolation } from '../../common/db/pg-errors.js';
import { versionConflict } from '../../common/http/app-error.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../../infra/tokens.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

type Row = typeof storefrontDesignSettings.$inferSelect;

// The answer for one design: its row read through the design's schema with .catch (the contract's
// storefrontDesignSettingsSchema), so a shape an older or a newer version wrote is the design's
// defaults, never a failed page. No row yet: the defaults, with no version (the form's first save
// then sends version null)
function toView(design: ShopDesignId, row: Row | null): StorefrontDesignSettings {
  return storefrontDesignSettingsSchema.parse({
    design,
    settings: row?.settings ?? {},
    version: row?.version ?? null,
    updatedAt: row?.updatedAt.toISOString() ?? null,
  });
}

// Step 29b (8.8): a design's own options for this shop (Bento's promise cards), one row per shop
// and design. A shop that tries Bento and goes back to Classic keeps its Bento row for next time.
@Injectable()
export class StorefrontDesignSettingsService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly settings: StorefrontSettingsService,
  ) {}

  // For the Appearance page's read, in its transaction: the settings of the shop's design
  async of(tx: Transaction, design: ShopDesignId): Promise<StorefrontDesignSettings> {
    return toView(design, await this.find(tx, design, false));
  }

  // version null makes the row, a number changes it: the hero's and the text pages' rule, so a
  // second tab's first save meets version_conflict instead of overwriting the first
  async save(input: SaveStorefrontDesignSettingsInput): Promise<StorefrontDesignSettings> {
    try {
      return await this.withTenant(async (tx) => {
        if ((await this.settings.find(tx, false)) === null) throw notSetUp();
        const before = await this.find(tx, input.design, true);
        if ((before === null) !== (input.version === null)) throw versionConflict();
        if (before !== null && before.version !== input.version) throw versionConflict();
        // input.settings is already the design's own shape: the contract's union checked the body
        // with SHOP_DESIGNS[design].settings, so nothing unknown reaches the JSON column
        const [after] =
          before === null
            ? await tx
                .insert(storefrontDesignSettings)
                .values({
                  tenantId: getTenantId(),
                  design: input.design,
                  settings: input.settings,
                  updatedBy: currentPrincipal().userId,
                })
                .returning()
            : await tx
                .update(storefrontDesignSettings)
                .set({
                  settings: input.settings,
                  version: sql`${storefrontDesignSettings.version} + 1`,
                  updatedBy: currentPrincipal().userId,
                })
                .where(
                  and(
                    eq(storefrontDesignSettings.tenantId, getTenantId()),
                    eq(storefrontDesignSettings.design, input.design),
                  ),
                )
                .returning();
        if (!after) throw new Error('Design settings save returned no row');
        // Compared as the schema reads them: jsonb gives the keys back in its own order, so the
        // raw texts of two equal objects can differ
        const changed =
          before === null ||
          JSON.stringify(toView(input.design, before).settings) !==
            JSON.stringify(toView(input.design, after).settings);
        await audit(tx, {
          action: 'storefront.design_settings_saved',
          entityType: 'storefront',
          entityId: getTenantId(),
          // The design names whose options these are. The options themselves say only
          // "changed": four promise cards as JSON would be a wall of text in the log
          changes: {
            design: { from: null, to: input.design },
            ...(changed && { settings: { from: null, to: 'changed' } }),
          },
        });
        return toView(input.design, after);
      });
    } catch (error) {
      // Two first saves at once: both saw no row, and the key stopped the second
      if (isUniqueViolation(error, 'storefront_design_settings_pkey')) throw versionConflict();
      throw error;
    }
  }

  private async find(tx: Transaction, design: ShopDesignId, lock: boolean): Promise<Row | null> {
    const query = tx
      .select()
      .from(storefrontDesignSettings)
      .where(
        and(
          eq(storefrontDesignSettings.tenantId, getTenantId()),
          eq(storefrontDesignSettings.design, design),
        ),
      );
    const [row] = lock ? await query.for('update') : await query;
    return row ?? null;
  }
}
```

- **`toView`** reads a row through the contract's answer schema, so `.catch(defaults)` applies on the way out. No row:
  the design's defaults with `version: null` and `updatedAt: null`, which the form takes as "first save".
- **`of(tx, design)`** runs inside the Appearance read's own transaction, so the page's answer is one snapshot.
- **`save`**:
  - The shop must be set up (`notSetUp`), like every other route of the look.
  - The row is read `FOR UPDATE`, then the version rule: no row and a number, or a row and `null`, is a conflict; a
    row with another version is a conflict. This is the hero's and the text pages' rule, so a second tab's first save
    meets `version_conflict` instead of overwriting the first.
  - Two first saves at the very same moment both see no row; the primary key stops the second insert, and the catch
    turns that into `version_conflict` too.
  - The audit says which design, and `settings: changed` only when they changed. The settings are compared **as the
    schema reads them**, because jsonb gives the keys back in its own order, so two equal objects can have different
    texts. Four promise cards as JSON would be a wall of text in the log, so the entry does not hold them.
- `settings` goes into the jsonb column as the contract parsed it: the union already checked it with the design's
  schema, and `z.object` dropped any unknown key.

##### The API: the hero, tiles and spotlight

`apps/api/src/storefront/admin/appearance.service.ts`:

```diff
@@ -1,22 +1,29 @@
 import { Inject, Injectable } from '@nestjs/common';
 import {
   type CreateStorefrontBannerInput,
+  type CreateStorefrontTileInput,
   type ErrorCode,
   type MoveStorefrontHomeBlockInput,
   type SaveStorefrontHeroInput,
+  type SaveStorefrontSpotlightInput,
+  shopDesignIdOf,
   STOREFRONT_BANNERS_MAX,
+  STOREFRONT_TILES_MAX,
   type StorefrontAppearance,
   type StorefrontBanner,
   type StorefrontHero,
   type StorefrontHomeBlock,
   type StorefrontImage,
   storefrontImageSchema,
+  type StorefrontSpotlight,
   type StorefrontTheme,
+  type StorefrontTile,
   type UpdateStorefrontBannerInput,
   type UpdateStorefrontThemeInput,
+  type UpdateStorefrontTileInput,
 } from '@omnivo/contracts';
 import { storefrontBanners, storefrontSettings } from '@omnivo/db';
-import { and, count, eq, sql } from 'drizzle-orm';
+import { and, asc, count, eq, sql } from 'drizzle-orm';
 
 import { audit, created, diff } from '../../common/audit/audit.js';
 import { isForeignKeyViolation, isUniqueViolation } from '../../common/db/pg-errors.js';
@@ -28,6 +35,7 @@ import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
 import { bannerPictures, shopImage } from '../media.js';
 import { shopUrl } from '../shop-url.js';
 import { StorefrontCollectionsService } from './collections.service.js';
+import { StorefrontDesignSettingsService } from './design-settings.service.js';
 import {
   appendHomeBlock,
   checkHomeRoom,
@@ -38,6 +46,7 @@ import {
   writeHomeBlocks,
 } from './home-blocks.js';
 import { StorefrontImagesService } from './images.service.js';
+import { StorefrontListingsService } from './listings.service.js';
 import { notSetUp, StorefrontSettingsService } from './settings.service.js';
 
 type BannerRow = typeof storefrontBanners.$inferSelect;
@@ -52,6 +61,23 @@ function imagesNotReady(fields: readonly string[]): AppError {
   });
 }
 
+// Step 29b: a spotlight listing that is not this workspace's (or was deleted a moment ago), on the
+// product box
+function spotlightInvalid(): AppError {
+  return new AppError(
+    409,
+    'storefront_listing_invalid',
+    'Pick a product from the shop’s catalog.',
+    {
+      fieldErrors: { listingId: ['storefront_listing_invalid'] },
+    },
+  );
+}
+
+// A picture of a form, by the box it belongs to. null = the box is empty (the hero's tile picture
+// and a tile's picture are optional)
+type PictureField = readonly [field: string, image: StorefrontImage | null];
+
 // The audit's view of a banner: its link and its pictures (the id and the alt text, so a new
 // picture and a corrected alt both show). The hero adds its words and colors. Step 29b: the
 // pictures are NULL on a tile, and the audit then says null, as for any empty field
@@ -71,12 +97,20 @@ function bannerSnapshot(row: BannerRow) {
     panelColor: row.panelColor,
     buttonColor: row.buttonColor,
     buttonTextColor: row.buttonTextColor,
+    // Step 29b: a tile's words color, and the tile picture and highlight a hero or a tile may have
+    textColor: row.textColor,
+    tileImage: row.tileImage?.id ?? null,
+    tileAlt: row.tileImage?.alt ?? null,
+    headlineHighlight: row.headlineHighlight,
+    highlightColor: row.highlightColor,
   };
 }
 
 // Step 26h: the Appearance page (decision 2). The logo and the two colors live on the settings
 // row; the hero and the picture banners are rows of storefront_banners (kind hero / image); the
 // collections have their own service. The home page's order is shared (home-blocks.ts).
+// Step 29b: the tiles are banners too (kind tile), the spotlight is two columns of the settings
+// row, and a design's own options have their own service.
 @Injectable()
 export class StorefrontAppearanceService {
   constructor(
@@ -85,6 +119,8 @@ export class StorefrontAppearanceService {
     private readonly settings: StorefrontSettingsService,
     private readonly images: StorefrontImagesService,
     private readonly collections: StorefrontCollectionsService,
+    private readonly listings: StorefrontListingsService,
+    private readonly designSettings: StorefrontDesignSettingsService,
   ) {}
 
   get(): Promise<StorefrontAppearance> {
@@ -101,6 +137,11 @@ export class StorefrontAppearanceService {
         theme: this.toTheme(shop),
         hero: hero === undefined ? null : this.toHero(hero),
         blocks: await this.blocks(tx),
+        // Step 29b: read for every shop, whatever its design. The page decides what to show
+        // (designHas), so the answer never changes shape with the design
+        tiles: (await this.tileRows(tx)).map((row) => this.toTile(row)),
+        spotlight: await this.spotlightOf(tx, shop),
+        designSettings: await this.designSettings.of(tx, shopDesignIdOf(shop.design)),
       };
     });
   }
@@ -164,7 +205,15 @@ export class StorefrontAppearanceService {
         // one. Either way this form shows something that is not there any more
         if ((before === null) !== (input.version === null)) throw versionConflict();
         if (before !== null && before.version !== input.version) throw versionConflict();
-        await this.checkImages(tx, input, before);
+        await this.checkImages(
+          tx,
+          [
+            ['desktopImage', input.desktopImage],
+            ['phoneImage', input.phoneImage],
+            ['tileImage', input.tileImage],
+          ],
+          before,
+        );
         const columns = {
           href: input.href,
           headline: input.headline,
@@ -177,6 +226,11 @@ export class StorefrontAppearanceService {
           panelColor: input.panelColor,
           buttonColor: input.buttonColor,
           buttonTextColor: input.buttonTextColor,
+          // Step 29b: the contract made sure the highlight is in the headline and that its color
+          // comes with it (NULL without it), as the table's kind check wants
+          headlineHighlight: input.headlineHighlight,
+          highlightColor: input.highlightColor,
+          tileImage: input.tileImage,
           updatedBy: currentPrincipal().userId,
         };
         const [after] =
@@ -237,7 +291,14 @@ export class StorefrontAppearanceService {
         throw full('storefront_banners_full', 'The shop has 6 picture banners. Remove one first.');
       }
       await checkHomeRoom(tx);
-      await this.checkImages(tx, input, null);
+      await this.checkImages(
+        tx,
+        [
+          ['desktopImage', input.desktopImage],
+          ['phoneImage', input.phoneImage],
+        ],
+        null,
+      );
       const [row] = await tx
         .insert(storefrontBanners)
         .values({
@@ -265,7 +326,14 @@ export class StorefrontAppearanceService {
     return this.withTenant(async (tx) => {
       const before = await this.findBanner(tx, id);
       if (before.version !== input.version) throw versionConflict();
-      await this.checkImages(tx, input, before);
+      await this.checkImages(
+        tx,
+        [
+          ['desktopImage', input.desktopImage],
+          ['phoneImage', input.phoneImage],
+        ],
+        before,
+      );
       const [after] = await tx
         .update(storefrontBanners)
         .set({
@@ -299,6 +367,109 @@ export class StorefrontAppearanceService {
     });
   }
 
+  // Step 29b (tiles): a new tile goes after the others. Not a home block, so no place on the page
+  // and no room to check there: only the four of its own kind. lockHome, because it is the look's
+  // one lock: two adds at once for the fourth place wait for each other, and then count again
+  createTile(input: CreateStorefrontTileInput): Promise<StorefrontTile> {
+    return this.withTenant(async (tx) => {
+      await lockHome(tx);
+      await this.requireShop(tx);
+      if ((await this.tileRows(tx)).length >= STOREFRONT_TILES_MAX) {
+        throw full('storefront_tiles_full', 'The shop has 4 tiles. Remove one first.');
+      }
+      await this.checkImages(tx, [['image', input.image]], null);
+      const [row] = await tx
+        .insert(storefrontBanners)
+        .values({ tenantId: getTenantId(), kind: 'tile', ...this.tileColumns(input) })
+        .returning();
+      if (!row) throw new Error('Tile insert returned no row');
+      await audit(tx, {
+        action: 'storefront_banner.created',
+        entityType: 'storefront_banner',
+        entityId: row.id,
+        changes: created(bannerSnapshot(row)),
+      });
+      return this.toTile(row);
+    });
+  }
+
+  updateTile(id: string, input: UpdateStorefrontTileInput): Promise<StorefrontTile> {
+    return this.withTenant(async (tx) => {
+      const before = await this.findTile(tx, id);
+      if (before.version !== input.version) throw versionConflict();
+      await this.checkImages(tx, [['image', input.image]], before);
+      const [after] = await tx
+        .update(storefrontBanners)
+        .set({ ...this.tileColumns(input), version: sql`${storefrontBanners.version} + 1` })
+        .where(and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.id, id)))
+        .returning();
+      if (!after) throw notFound('Tile');
+      await audit(tx, {
+        action: 'storefront_banner.updated',
+        entityType: 'storefront_banner',
+        entityId: id,
+        changes: diff(bannerSnapshot(before), bannerSnapshot(after)),
+      });
+      return this.toTile(after);
+    });
+  }
+
+  deleteTile(id: string, version: number): Promise<void> {
+    return this.withTenant(async (tx) => {
+      await lockHome(tx);
+      const before = await this.findTile(tx, id);
+      if (before.version !== version) throw versionConflict();
+      await this.deleteBannerRow(tx, before);
+    });
+  }
+
+  // Step 29b (spotlight): two columns of the settings row, saved on its version (decision 12's
+  // one version), like the logo and the colors
+  async saveSpotlight(input: SaveStorefrontSpotlightInput): Promise<StorefrontSpotlight> {
+    try {
+      return await this.withTenant(async (tx) => {
+        const before = await this.settings.find(tx, true);
+        if (before === null) throw notSetUp();
+        if (before.version !== input.version) throw versionConflict();
+        // A listing of this workspace, drafts too: the card says the shop shows it once it is
+        // published. The saved one is not asked again: had it been deleted, the FK's SET NULL
+        // would have emptied the column, and then it is "new" here
+        if (input.listingId !== null && input.listingId !== before.spotlightListingId) {
+          const found = await this.listings.summaries(tx, [input.listingId]);
+          if (!found.has(input.listingId)) throw spotlightInvalid();
+        }
+        const [after] = await tx
+          .update(storefrontSettings)
+          .set({
+            spotlightListingId: input.listingId,
+            spotlightEyebrow: input.eyebrow,
+            version: sql`${storefrontSettings.version} + 1`,
+            updatedBy: currentPrincipal().userId,
+          })
+          .where(eq(storefrontSettings.tenantId, getTenantId()))
+          .returning();
+        if (!after) throw notSetUp();
+        const view = (row: SettingsRow) => ({
+          spotlightListingId: row.spotlightListingId,
+          spotlightEyebrow: row.spotlightEyebrow,
+        });
+        await audit(tx, {
+          action: 'storefront.spotlight_updated',
+          entityType: 'storefront',
+          entityId: after.tenantId,
+          changes: diff(view(before), view(after)),
+        });
+        return this.spotlightOf(tx, after);
+      });
+    } catch (error) {
+      // The FK (migration 0102) behind the check above: the listing was deleted between the two
+      if (isForeignKeyViolation(error, 'storefront_settings_spotlight_fk')) {
+        throw spotlightInvalid();
+      }
+      throw error;
+    }
+  }
+
   // Decision 14: a swap with the block above or below, answered with the whole page
   moveBlock(input: MoveStorefrontHomeBlockInput): Promise<{ blocks: StorefrontHomeBlock[] }> {
     return this.withTenant(async (tx) => {
@@ -343,6 +514,54 @@ export class StorefrontAppearanceService {
     return row ?? null;
   }
 
+  // Step 29b: a tile, locked. A hero or a picture banner through these routes is "not found", and
+  // a tile through the banners' routes too (findBanner asks for kind image)
+  private async findTile(tx: Transaction, id: string): Promise<BannerRow> {
+    const [row] = await tx
+      .select()
+      .from(storefrontBanners)
+      .where(
+        and(
+          eq(storefrontBanners.tenantId, getTenantId()),
+          eq(storefrontBanners.id, id),
+          eq(storefrontBanners.kind, 'tile'),
+        ),
+      )
+      .for('update');
+    if (!row) throw notFound('Tile');
+    return row;
+  }
+
+  // The shop's tiles in the order a design draws them: oldest first, as the public answer
+  // (public-storefront.service.ts, 29b.3), so "the first two" means the same here and in the shop
+  private tileRows(tx: Transaction): Promise<BannerRow[]> {
+    return tx
+      .select()
+      .from(storefrontBanners)
+      .where(and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.kind, 'tile')))
+      .orderBy(asc(storefrontBanners.createdAt), asc(storefrontBanners.id));
+  }
+
+  // A tile's columns from its form. The hero's other columns stay NULL, as the kind check wants
+  private tileColumns(input: CreateStorefrontTileInput) {
+    return {
+      href: input.href,
+      eyebrow: input.eyebrow,
+      headline: input.headline,
+      backgroundColor: input.backgroundColor,
+      textColor: input.textColor,
+      tileImage: input.image,
+      updatedBy: currentPrincipal().userId,
+    };
+  }
+
+  // The spotlight as the card shows it. A listing deleted since is already NULL (the FK)
+  private async spotlightOf(tx: Transaction, shop: SettingsRow): Promise<StorefrontSpotlight> {
+    const id = shop.spotlightListingId;
+    const listing = id === null ? undefined : (await this.listings.summaries(tx, [id])).get(id);
+    return { listing: listing ?? null, eyebrow: shop.spotlightEyebrow, version: shop.version };
+  }
+
   // A picture banner. The hero has its own routes: through these it is "not found"
   private async findBanner(tx: Transaction, id: string): Promise<BannerRow> {
     const [row] = await tx
@@ -376,28 +595,29 @@ export class StorefrontAppearanceService {
     });
   }
 
-  // Both pictures are this workspace's and ready. A picture the banner has already is not asked
-  // again (the listings' rule, listings.service.ts checkImages)
+  // Every picture of the form is this workspace's and ready. A picture the banner has already is
+  // not asked again (the listings' rule, listings.service.ts checkImages). Step 29b: a list of
+  // boxes, because a hero now has three pictures and a tile one, and a box may be empty (null).
+  // The saved ones are any of the row's three: a picture moved from one box to another is still
+  // one this banner was allowed to have
   private async checkImages(
     tx: Transaction,
-    input: { desktopImage: StorefrontImage; phoneImage: StorefrontImage },
+    fields: readonly PictureField[],
     before: BannerRow | null,
   ): Promise<void> {
-    // Step 29b: bannerPictures, because the columns may be NULL (a tile); this route edits heroes
-    // and image banners only, so `before` has both
-    const pictures = before === null ? null : bannerPictures(before);
     const saved = new Set(
-      pictures === null ? [] : [pictures.desktopImage.id, pictures.phoneImage.id],
+      [before?.desktopImage, before?.phoneImage, before?.tileImage].flatMap((image) =>
+        image === null || image === undefined ? [] : [image.id],
+      ),
+    );
+    const filled = fields.flatMap(([field, image]) =>
+      image === null || saved.has(image.id) ? [] : [{ field, id: image.id }],
     );
-    const fields = [
-      ['desktopImage', input.desktopImage.id],
-      ['phoneImage', input.phoneImage.id],
-    ] as const;
-    const asked = fields.filter(([, id]) => !saved.has(id)).map(([, id]) => id);
-    const ready = await this.images.readyIds(tx, asked);
-    const missing = fields
-      .filter(([, id]) => !saved.has(id) && !ready.has(id))
-      .map(([field]) => field);
+    const ready = await this.images.readyIds(
+      tx,
+      filled.map((box) => box.id),
+    );
+    const missing = filled.filter((box) => !ready.has(box.id)).map((box) => box.field);
     if (missing.length > 0) throw imagesNotReady(missing);
   }
 
@@ -480,6 +700,29 @@ export class StorefrontAppearanceService {
       panelColor,
       buttonColor,
       buttonTextColor,
+      headlineHighlight: row.headlineHighlight,
+      highlightColor: row.highlightColor,
+      tileImage: row.tileImage === null ? null : this.picture(row.tileImage),
+    };
+  }
+
+  // Step 29b: a tile row has its headline and its two colors (storefront_banners_kind_check). The
+  // guard tells TypeScript; a row that broke it would be a bug worth an error, like toHero's
+  private toTile(row: BannerRow): StorefrontTile {
+    const { headline, backgroundColor, textColor } = row;
+    if (headline === null || backgroundColor === null || textColor === null) {
+      throw new Error(`Tile ${row.id} is missing its words or colors`);
+    }
+    return {
+      id: row.id,
+      href: row.href,
+      eyebrow: row.eyebrow,
+      headline,
+      backgroundColor,
+      textColor,
+      image: row.tileImage === null ? null : this.picture(row.tileImage),
+      version: row.version,
+      updatedAt: row.updatedAt.toISOString(),
     };
   }
 }
```

- **`get()`** adds `tiles` (the `tile` rows, `created_at, id`), `spotlight` and `designSettings` of the shop's current
  design (`shopDesignIdOf(shop.design)`, which reads an unknown id as Classic). All in the same transaction.
- **`bannerSnapshot`** names the new columns, so the log shows a tile's words color, and a hero's tile picture and
  highlight.
- **`saveHero`** saves the three new columns. The contract already dropped a color with no highlight.
- **`checkImages`** now takes a list of `[field, picture | null]`. A picture that is `null` is skipped (a tile with no
  picture, a hero with no tile picture). A picture the row already has is fine whatever its job says now, as before,
  and that now covers the tile picture too: otherwise saving the hero's words would fail if the tile picture's file had
  been cleaned up.
- **Tiles**:
  - `createTile` takes `lockHome` first, then counts. Two adds at once for the fourth place wait for each other, and
    the second one counts four and is refused (`storefront_tiles_full`). Without the lock, both would count three.
  - `findTile` looks for kind `tile` only. A hero's or a picture banner's id through the tiles' routes is "not found",
    and a tile's id through the banners' routes is too (their `findBanner` asks for kind `image`). So one kind of row
    can never be changed into another kind's shape.
  - `deleteTile` reuses `deleteBannerRow`, which writes the "everything to null" audit entry.
- **`saveSpotlight`**:
  - It locks the settings row and checks its version, like the theme.
  - A new listing is checked with `listings.summaries` inside the transaction, and under RLS, so another workspace's
    listing is simply not found (`storefront_listing_invalid` on `listingId`). A draft is allowed: the card can wait
    there, and the shop shows it once it is published (29b.3 reads only shown listings).
  - The saved listing is not asked again: if it had been deleted, the FK's `SET NULL` would have emptied the column.
  - The FK error (`storefront_settings_spotlight_fk`) is the same error: the listing was deleted between the check
    and the update.
  - The audit's diff names the two columns.

`apps/api/src/storefront/admin/storefront-appearance.controller.ts` and `storefront.module.ts`:

```diff
@@ -4,19 +4,22 @@ import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';
 import { Endpoint } from '../../common/http/endpoint.js';
 import { StorefrontAppearanceService } from './appearance.service.js';
 import { StorefrontCollectionsService } from './collections.service.js';
+import { StorefrontDesignSettingsService } from './design-settings.service.js';
 import { StorefrontPagesService } from './pages.service.js';
 
 type Routes = typeof routes.storefrontAppearance;
 
 // Step 26h: Appearance and the text pages, 16 routes behind storefront.manage (the contract says
 // so; the guard reads it). Its own controller, as the contract has its own group: 26g's
-// controller stays as it was. Thin on purpose, like that one
+// controller stays as it was. Thin on purpose, like that one. Step 29b: 21 routes, with the
+// spotlight, the tiles and a design's own options
 @Controller()
 export class StorefrontAppearanceController {
   constructor(
     private readonly appearance: StorefrontAppearanceService,
     private readonly collections: StorefrontCollectionsService,
     private readonly pages: StorefrontPagesService,
+    private readonly designSettings: StorefrontDesignSettingsService,
   ) {}
 
   @Endpoint(routes.storefrontAppearance.getAppearance)
@@ -88,6 +91,42 @@ export class StorefrontAppearanceController {
     return this.collections.remove(params.id, query.version);
   }
 
+  @Endpoint(routes.storefrontAppearance.saveSpotlight)
+  saveSpotlight({
+    body,
+  }: RouteInput<Routes['saveSpotlight']>): Promise<RouteResponse<Routes['saveSpotlight']>> {
+    return this.appearance.saveSpotlight(body);
+  }
+
+  @Endpoint(routes.storefrontAppearance.createTile)
+  createTile({
+    body,
+  }: RouteInput<Routes['createTile']>): Promise<RouteResponse<Routes['createTile']>> {
+    return this.appearance.createTile(body);
+  }
+
+  @Endpoint(routes.storefrontAppearance.updateTile)
+  updateTile({
+    params,
+    body,
+  }: RouteInput<Routes['updateTile']>): Promise<RouteResponse<Routes['updateTile']>> {
+    return this.appearance.updateTile(params.id, body);
+  }
+
+  @Endpoint(routes.storefrontAppearance.deleteTile)
+  deleteTile({ params, query }: RouteInput<Routes['deleteTile']>): Promise<void> {
+    return this.appearance.deleteTile(params.id, query.version);
+  }
+
+  @Endpoint(routes.storefrontAppearance.saveDesignSettings)
+  saveDesignSettings({
+    body,
+  }: RouteInput<Routes['saveDesignSettings']>): Promise<
+    RouteResponse<Routes['saveDesignSettings']>
+  > {
+    return this.designSettings.save(body);
+  }
+
   @Endpoint(routes.storefrontAppearance.moveHomeBlock)
   moveHomeBlock({
     body,
```

```diff
@@ -6,6 +6,7 @@ import { NumberingModule } from '../numbering/numbering.module.js';
 import { ProductsModule } from '../products/products.module.js';
 import { SalesModule } from '../sales/sales.module.js';
 import { StorefrontAppearanceService } from './admin/appearance.service.js';
+import { StorefrontDesignSettingsService } from './admin/design-settings.service.js';
 import { StorefrontCategoriesService } from './admin/categories.service.js';
 import { StorefrontCollectionsService } from './admin/collections.service.js';
 import { StorefrontCouponsService } from './admin/coupons.service.js';
@@ -86,6 +87,8 @@ import { ShopDb } from './shop-db.js';
     StorefrontListingsService,
     StorefrontCollectionsService,
     StorefrontAppearanceService,
+    // Step 29b: a design's own options (the Appearance page reads them through it)
+    StorefrontDesignSettingsService,
     StorefrontPagesService,
     ShopSalesOrderMaker,
     StorefrontOrdersService,
```

Five endpoints, each one line that passes the parsed input to its service. The module provides the new service.

##### The app: keep what a form does not show

The app gets no new screen in this part, but its code must type-check against the new contracts, and every form must
send the new fields back.

`apps/app/src/lib/storefront.ts`:

```diff
@@ -351,9 +351,16 @@ const saleFormSchema = z.object({
 export function listingFormSchema(timeZone: string) {
   // A new object from the fields (`shape`), not `.extend()`: zod refuses to extend an object that
   // has a refinement, and the slug check is one. The pipe runs that check anyway
+  // Step 29b: the transform says it makes the schema's input. zod's pipe wants the target's input
+  // to fit what the transform gives, and a field with a default (altName) is optional in that
+  // input, while the copied field's output never is. A return type, not a cast: TypeScript still
+  // checks every field the transform builds
   return z
     .object({ ...updateStorefrontListingInputSchema.in.shape, sale: saleFormSchema })
-    .transform(({ sale, ...fields }) => ({ ...fields, sale: saleFromForm(sale, timeZone) }))
+    .transform(({ sale, ...fields }): z.input<typeof updateStorefrontListingInputSchema> => ({
+      ...fields,
+      sale: saleFromForm(sale, timeZone),
+    }))
     .pipe(updateStorefrontListingInputSchema);
 }
 
@@ -365,6 +372,8 @@ export function listingFormValues(listing: StorefrontListing, timeZone: string):
     name: listing.name,
     slug: listing.slug,
     packSize: listing.packSize,
+    // Step 29b: sent back even when the shop's design shows no box for it, so a save never wipes it
+    altName: listing.altName ?? '',
     categoryId: listing.categoryId,
     priceOverride: plainAmount(listing.priceOverride ?? ''),
     sale: saleToForm(listing.sale, timeZone),
```

- **`listingFormSchema`**'s transform now says its return type, `z.input<typeof updateStorefrontListingInputSchema>`.
  zod's `.pipe()` wants what the transform gives to fit the next schema's input. The copied fields' output types are
  never optional, but a field with a default (`altName`) is optional in the input, so without the return type
  TypeScript refuses the pipe. A return type is not a cast: TypeScript still checks every field the transform builds.
- **`listingFormValues`** copies `altName` (`''` for none).

`apps/app/src/lib/storefront-appearance.ts`, `routes/storefront-categories.tsx` and `routes/storefront-collection.tsx`:

```diff
@@ -113,6 +113,9 @@ export function heroFormValues(hero: StorefrontHero | null): StorefrontHeroFormV
       desktopImage: NO_PICTURE,
       phoneImage: NO_PICTURE,
       ...STOREFRONT_HERO_DEFAULT_COLORS,
+      headlineHighlight: '',
+      highlightColor: null,
+      tileImage: null,
     };
   }
   return {
@@ -129,6 +132,11 @@ export function heroFormValues(hero: StorefrontHero | null): StorefrontHeroFormV
     panelColor: hero.panelColor,
     buttonColor: hero.buttonColor,
     buttonTextColor: hero.buttonTextColor,
+    // Step 29b: what only a tile layout shows goes back with every save, so a shop whose design
+    // has no box for it (Classic) never wipes it
+    headlineHighlight: hero.headlineHighlight ?? '',
+    highlightColor: hero.highlightColor,
+    tileImage: hero.tileImage === null ? null : { id: hero.tileImage.id, alt: hero.tileImage.alt },
   };
 }
 
@@ -146,6 +154,8 @@ export function bannerFormValues(banner: StorefrontBanner | null): StorefrontBan
 export interface CollectionFormValues {
   version: number;
   title: string;
+  // Step 29b: '' = none, as the schema reads it; kept even where the design shows no box for it
+  subtitle: string;
   icon: 'fire' | null;
   listingIds: string[];
 }
@@ -153,10 +163,13 @@ export interface CollectionFormValues {
 export function collectionFormValues(
   collection: StorefrontCollection | null,
 ): CollectionFormValues {
-  if (collection === null) return { version: 1, title: '', icon: null, listingIds: [] };
+  if (collection === null) {
+    return { version: 1, title: '', subtitle: '', icon: null, listingIds: [] };
+  }
   return {
     version: collection.version,
     title: collection.title,
+    subtitle: collection.subtitle ?? '',
     icon: collection.icon,
     listingIds: collection.listings.map((listing) => listing.id),
   };
```

```diff
@@ -102,6 +102,11 @@ function CategoryForm({
       parentId: category ? (category.parentId ?? '') : parentId,
       name: category?.name ?? '',
       slug: category?.slug ?? '',
+      // Step 29b: the saved second name, icon and tint go back with every save, so a shop whose
+      // design shows no box for them (Classic) never wipes them ('' = none, as the schema reads it)
+      altName: category?.altName ?? '',
+      icon: category?.icon ?? '',
+      tint: category?.tint ?? '',
       // A new category has no version; 1 passes the schema, and the create route never reads it
       version: category?.version ?? 1,
     },
```

```diff
@@ -188,7 +188,12 @@ function CollectionEditor({ collection }: { collection: StorefrontCollection | n
       if (collection === null) {
         // The create route has no version: the new row starts at 1
         const next = await call(routes.storefrontAppearance.createCollection, {
-          body: { title: values.title, icon: values.icon, listingIds: values.listingIds },
+          body: {
+            title: values.title,
+            subtitle: values.subtitle,
+            icon: values.icon,
+            listingIds: values.listingIds,
+          },
         });
         queryClient.setQueryData(storefrontCollectionQuery(tenantId, next.id).queryKey, next);
         toast(t('storefront.collection.created', { title: next.title }));
```

- `heroFormValues` copies the highlight, its color and the tile picture (`{ id, alt }`, without the address, as the
  other pictures). A new hero starts with none.
- `CollectionFormValues` has `subtitle`, and the create body sends it (the create route lists its fields one by one).
- The category dialog's default values copy the three new fields.

The tests for the round trip:

```diff
@@ -146,6 +146,15 @@ describe('listingFormSchema', () => {
     expect(parsed.success).toBe(false);
     expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['sale.endsAt']);
   });
+
+  // Step 29b: the form has a box for the second name only where the design shows it, but it always
+  // sends the saved one back, so a save from a Classic shop keeps it
+  it('sends the second name back, and an empty box as none', () => {
+    const kept = listingFormSchema(DHAKA).safeParse({ ...values, altName: 'নিম ফেস ওয়াশ' });
+    expect(kept.success && kept.data.altName).toBe('নিম ফেস ওয়াশ');
+    const empty = listingFormSchema(DHAKA).safeParse({ ...values, altName: '' });
+    expect(empty.success && empty.data.altName).toBeNull();
+  });
 });
 
 describe('categories', () => {
@@ -157,6 +166,9 @@ describe('categories', () => {
       name,
       slug: name.toLowerCase(),
       listingCount: 0,
+      altName: null,
+      icon: null,
+      tint: null,
       version: 1,
       updatedAt: '2026-11-16T00:00:00.000Z',
     }) satisfies StorefrontCategory;
```

```diff
@@ -33,6 +33,7 @@ const collection = (n: number): StorefrontHomeBlock => ({
   collection: {
     id: `0199a3f0-0000-7000-8000-00000000020${String(n)}`,
     title: `Row ${String(n)}`,
+    subtitle: null,
     icon: null,
     listingCount: 3,
     publishedCount: 3,
@@ -62,6 +63,9 @@ describe('heroFormValues', () => {
       desktopImage: IMAGE,
       phoneImage: IMAGE,
       ...STOREFRONT_HERO_DEFAULT_COLORS,
+      headlineHighlight: null,
+      highlightColor: null,
+      tileImage: null,
       version: 4,
       updatedAt: NOW,
     };
@@ -71,6 +75,33 @@ describe('heroFormValues', () => {
     expect(values.desktopImage).toEqual({ id: IMAGE.id, alt: IMAGE.alt });
     expect(saveStorefrontHeroInputSchema.safeParse(values).success).toBe(true);
   });
+
+  // Step 29b: Classic shows no box for these, so the form must carry them, or a save from a
+  // Classic shop would wipe what a Bento shop typed
+  it("keeps a saved hero's highlight and tile picture through a save", () => {
+    const hero: StorefrontHero = {
+      id: '0199a3f0-0000-7000-8000-000000000302',
+      href: '/c/honey',
+      headline: 'Honey straight from the hive',
+      line: null,
+      eyebrow: null,
+      buttonLabel: 'Shop now',
+      desktopImage: IMAGE,
+      phoneImage: IMAGE,
+      ...STOREFRONT_HERO_DEFAULT_COLORS,
+      headlineHighlight: 'straight from the hive',
+      highlightColor: '#f2b35a',
+      tileImage: IMAGE,
+      version: 2,
+      updatedAt: NOW,
+    };
+    const parsed = saveStorefrontHeroInputSchema.safeParse(heroFormValues(hero));
+    expect(parsed.success && parsed.data).toMatchObject({
+      headlineHighlight: 'straight from the hive',
+      highlightColor: '#f2b35a',
+      tileImage: { id: IMAGE.id, alt: IMAGE.alt },
+    });
+  });
 });
 
 describe('bannerFormValues', () => {
```

A hero with a highlight and a tile picture goes through `heroFormValues` and the save schema and comes out the same.
A listing's second name is kept, and an empty box is none.

The mock API (`apps/app/src/mocks/`), so `pnpm dev:mock` and the e2e tests keep working:

```diff
@@ -8,6 +8,7 @@ import {
   type PayoutCsvMap,
   type ShipmentStatus,
   type ShopCourier,
+  type ShopDesignId,
   type ShopCouponRule,
   type ShopPaymentMethod,
   type ShopPaymentStatus,
@@ -26,6 +27,7 @@ import {
   type StorefrontSale,
   type StorefrontSection,
   type StorefrontSettings,
+  type StorefrontTile,
   type StorefrontUpload,
 } from '@omnivo/contracts';
 
@@ -69,6 +71,8 @@ export interface MockListing {
   slug: string;
   name: string;
   packSize: string;
+  // Step 29b (alt_names): the second name, null = none
+  altName: string | null;
   // 4 decimals, as Postgres keeps money ("299.0000"); null = the variant's sale price
   priceOverride: string | null;
   sale: StorefrontSale | null;
@@ -105,7 +109,26 @@ interface KeptPictures {
   phoneImage: StorefrontImage;
 }
 export type MockBanner = Omit<StorefrontBanner, 'desktopImage' | 'phoneImage'> & KeptPictures;
-export type MockHero = Omit<StorefrontHero, 'desktopImage' | 'phoneImage'> & KeptPictures;
+// Step 29b: the hero's tile picture is kept the same way, and may be empty
+export type MockHero = Omit<StorefrontHero, 'desktopImage' | 'phoneImage' | 'tileImage'> &
+  KeptPictures & { tileImage: StorefrontImage | null };
+
+// Step 29b: a tile (storefront_banners, kind tile), its picture kept the same way
+export type MockTile = Omit<StorefrontTile, 'image'> & { image: StorefrontImage | null };
+
+// Step 29b: the spotlight's two columns of storefront_settings
+export interface MockSpotlight {
+  listingId: string | null;
+  eyebrow: string | null;
+}
+
+// Step 29b: one design's row of storefront_design_settings as it is stored; it is read through
+// the design's schema on the way out, like the API
+export interface MockDesignSettings {
+  settings: unknown;
+  version: number;
+  updatedAt: string;
+}
 
 // A collection with its listings in their order (storefront_collection_items); the counts are
 // worked out on read
@@ -296,6 +319,10 @@ export interface MockStorefront {
   collections: MockCollection[];
   home: MockHomeBlock[];
   pages: Map<ShopTextPageSlug, MockPage>;
+  // Step 29b: the tiles oldest first, the spotlight, and each design's own options
+  tiles: MockTile[];
+  spotlight: MockSpotlight;
+  designSettings: Map<ShopDesignId, MockDesignSettings>;
   // Step 27b: the shop's confirmed orders, newest first (storefront-order-data.ts)
   orders: MockShopOrder[];
   // Step 27c: the shop's coupons, archived ones too, in the order they were made
@@ -321,6 +348,9 @@ export function emptyStorefront(): MockStorefront {
     collections: [],
     home: [],
     pages: new Map(),
+    tiles: [],
+    spotlight: { listingId: null, eyebrow: null },
+    designSettings: new Map(),
     orders: [],
     coupons: [],
     gateway: null,
@@ -451,6 +481,9 @@ export function seedStorefront(data: WorkspaceData, garments: boolean): void {
       slug,
       name,
       position,
+      altName: null,
+      icon: null,
+      tint: null,
       version: 1,
       updatedAt: daysAgo(12),
     };
@@ -480,6 +513,7 @@ export function seedStorefront(data: WorkspaceData, garments: boolean): void {
       productId: found.product.id,
       variantId: found.variant.id,
       packSize: '',
+      altName: null,
       priceOverride: null,
       sale: null,
       badges: [],
@@ -599,6 +633,9 @@ function seedAppearance(data: WorkspaceData, place: { polos: string; kids: strin
       'A navy pique polo shirt, folded',
     ),
     ...STOREFRONT_HERO_DEFAULT_COLORS,
+    headlineHighlight: null,
+    highlightColor: null,
+    tileImage: null,
     version: 2,
     updatedAt: daysAgo(5),
   };
@@ -636,6 +673,7 @@ function seedAppearance(data: WorkspaceData, place: { polos: string; kids: strin
     const item: MockCollection = {
       id: crypto.randomUUID(),
       title,
+      subtitle: null,
       icon,
       listingIds,
       version: 1,
```

```diff
@@ -353,6 +353,18 @@ function nameOfParent(data: WorkspaceData, parentId: string | null): string | nu
   return data.storefront.categories.find((category) => category.id === parentId)?.name ?? null;
 }
 
+// The audit's view, as the API's snapshot(): step 29b adds the second name, the icon and the tint
+function categorySnapshot(data: WorkspaceData, category: MockCategory) {
+  return {
+    name: category.name,
+    slug: category.slug,
+    parent: nameOfParent(data, category.parentId),
+    altName: category.altName,
+    icon: category.icon,
+    tint: category.tint,
+  };
+}
+
 export function createCategory(
   data: WorkspaceData,
   input: CreateStorefrontCategoryInput,
@@ -367,6 +379,10 @@ export function createCategory(
     slug: input.slug,
     name: input.name.normalize('NFC'),
     position: endOf(data, input.parentId),
+    // Step 29b: the schema made '' none and the second name NFC
+    altName: input.altName,
+    icon: input.icon,
+    tint: input.tint,
     version: 1,
     updatedAt: now(),
   };
@@ -376,10 +392,7 @@ export function createCategory(
     'storefront_category.created',
     'storefront_category',
     category.id,
-    diff(
-      {},
-      { name: category.name, slug: category.slug, parent: nameOfParent(data, input.parentId) },
-    ),
+    diff({}, categorySnapshot(data, category)),
   );
   return presentCategory(data, category);
 }
@@ -410,6 +423,9 @@ export function updateCategory(
     name: input.name.normalize('NFC'),
     // A new parent: the end of its list, with everything under it coming along
     position: moved ? endOf(data, input.parentId) : before.position,
+    altName: input.altName,
+    icon: input.icon,
+    tint: input.tint,
     version: before.version + 1,
     updatedAt: now(),
   };
@@ -421,10 +437,7 @@ export function updateCategory(
     'storefront_category.updated',
     'storefront_category',
     id,
-    diff(
-      { name: before.name, slug: before.slug, parent: nameOfParent(data, before.parentId) },
-      { name: after.name, slug: after.slug, parent: nameOfParent(data, after.parentId) },
-    ),
+    diff(categorySnapshot(data, before), categorySnapshot(data, after)),
   );
   return presentCategory(data, after);
 }
@@ -653,6 +666,7 @@ function toListing(data: WorkspaceData, listing: MockListing): StorefrontListing
     slug: listing.slug,
     name: listing.name,
     packSize: listing.packSize,
+    altName: listing.altName,
     priceOverride: listing.priceOverride,
     sale: listing.sale,
     badges: listing.badges,
@@ -755,6 +769,7 @@ function listingSnapshot(listing: MockListing) {
     name: listing.name,
     slug: listing.slug,
     packSize: listing.packSize,
+    altName: listing.altName,
     categoryId: listing.categoryId,
     priceOverride: listing.priceOverride,
     sale:
@@ -814,6 +829,7 @@ export function createListing(
     slug: freeSlug(data, name, found.variant.sku),
     name,
     packSize: '',
+    altName: null,
     priceOverride: null,
     sale: null,
     badges: [],
@@ -906,6 +922,7 @@ export function updateListing(
     name: input.name.normalize('NFC'),
     slug: input.slug,
     packSize: input.packSize,
+    altName: input.altName,
     categoryId: input.categoryId,
     priceOverride: input.priceOverride === null ? null : money(input.priceOverride),
     sale: saleToKeep(input.sale),
```

```diff
@@ -1593,6 +1593,9 @@ function seedAccessories(data: WorkspaceData, warehouseId: string): MockListing[
     slug: 'accessories',
     name: 'Accessories',
     position: 4,
+    altName: null,
+    icon: null,
+    tint: null,
     version: 1,
     updatedAt: minutesAgo(60 * 24 * 12),
   };
@@ -1611,6 +1614,7 @@ function seedAccessories(data: WorkspaceData, warehouseId: string): MockListing[
       slug: product.code.toLowerCase(),
       name: product.name,
       packSize,
+      altName: null,
       priceOverride: null,
       sale: null,
       badges: [],
```

```diff
@@ -2,6 +2,7 @@ import {
   type CreateStorefrontBannerInput,
   type CreateStorefrontCollectionInput,
   type ErrorCode,
+  shopDesignIdOf,
   type MoveStorefrontHomeBlockInput,
   type SaveStorefrontHeroInput,
   type SaveStorefrontPageInput,
@@ -14,6 +15,7 @@ import {
   type StorefrontBanner,
   type StorefrontCollection,
   type StorefrontCollectionSummary,
+  storefrontDesignSettingsSchema,
   type StorefrontHero,
   type StorefrontHomeBlock,
   type StorefrontImage,
@@ -21,6 +23,7 @@ import {
   type StorefrontPageSummary,
   type StorefrontSection,
   type StorefrontTheme,
+  type StorefrontTile,
   type UpdateStorefrontBannerInput,
   type UpdateStorefrontCollectionInput,
   type UpdateStorefrontThemeInput,
@@ -43,6 +46,7 @@ import type {
   MockHero,
   MockHomeBlock,
   MockShop,
+  MockTile,
 } from './storefront-seed';
 import { checkVersion, diff, record, type WorkspaceData } from './workspace-data';
 
@@ -71,15 +75,28 @@ function imagesNotReady(fields: readonly string[]): MockProblem {
 }
 
 // Both pictures ready; a picture the banner has already is not asked again
-function checkImages(
-  data: WorkspaceData,
-  input: { desktopImage: StorefrontImage; phoneImage: StorefrontImage },
-  before: { desktopImage: StorefrontImage; phoneImage: StorefrontImage } | null,
-): void {
-  const saved = new Set(before === null ? [] : [before.desktopImage.id, before.phoneImage.id]);
-  const missing = (['desktopImage', 'phoneImage'] as const).filter(
-    (field) => !saved.has(input[field].id) && !isReady(data, input[field].id),
+interface Pictures {
+  desktopImage: StorefrontImage;
+  phoneImage: StorefrontImage;
+  // Step 29b: the hero's tile picture, which may be empty (a picture banner has none)
+  tileImage?: StorefrontImage | null;
+}
+
+function checkImages(data: WorkspaceData, input: Pictures, before: Pictures | null): void {
+  // A picture the row already has is fine whatever its job says now (the API's rule)
+  const saved = new Set(
+    before === null
+      ? []
+      : [before.desktopImage.id, before.phoneImage.id, before.tileImage?.id].filter(
+          (id) => id !== undefined,
+        ),
   );
+  const missing = (['desktopImage', 'phoneImage', 'tileImage'] as const).filter((field) => {
+    const image = input[field];
+    return (
+      image !== undefined && image !== null && !saved.has(image.id) && !isReady(data, image.id)
+    );
+  });
   if (missing.length > 0) throw imagesNotReady(missing);
 }
 
@@ -103,6 +120,11 @@ function bannerSnapshot(kind: 'hero' | 'image', banner: MockBanner | MockHero) {
     panelColor: hero?.panelColor ?? null,
     buttonColor: hero?.buttonColor ?? null,
     buttonTextColor: hero?.buttonTextColor ?? null,
+    // Step 29b: the hero's tile picture and highlight (the API's bannerSnapshot names them too)
+    tileImage: hero?.tileImage?.id ?? null,
+    tileAlt: hero?.tileImage?.alt ?? null,
+    headlineHighlight: hero?.headlineHighlight ?? null,
+    highlightColor: hero?.highlightColor ?? null,
   };
 }
 
@@ -111,8 +133,16 @@ function gone(snapshot: Record<string, string | null>): Record<string, null> {
   return Object.fromEntries(Object.keys(snapshot).map((key) => [key, null]));
 }
 
-function collectionSnapshot(collection: { title: string; icon: string | null }, ids: string[]) {
-  return { title: collection.title, icon: collection.icon, listings: ids.join(', ') };
+function collectionSnapshot(
+  collection: { title: string; subtitle: string | null; icon: string | null },
+  ids: string[],
+) {
+  return {
+    title: collection.title,
+    subtitle: collection.subtitle,
+    icon: collection.icon,
+    listings: ids.join(', '),
+  };
 }
 
 function headings(sections: readonly StorefrontSection[] | undefined): string | null {
@@ -150,9 +180,15 @@ function toHero(data: WorkspaceData, hero: MockHero): StorefrontHero {
     ...hero,
     desktopImage: viewOf(data, hero.desktopImage),
     phoneImage: viewOf(data, hero.phoneImage),
+    tileImage: hero.tileImage === null ? null : viewOf(data, hero.tileImage),
   };
 }
 
+// Step 29b: a tile, its picture as the page shows it
+function toTile(data: WorkspaceData, tile: MockTile): StorefrontTile {
+  return { ...tile, image: tile.image === null ? null : viewOf(data, tile.image) };
+}
+
 // The counts: every listing in it, and those the shop shows now (the launch checklist's
 // "published": not a draft, its product and variant not archived)
 function toCollectionSummary(
@@ -199,9 +235,38 @@ export function appearanceOf(data: WorkspaceData): StorefrontAppearance {
     theme: toTheme(data, shop),
     hero: hero === null ? null : toHero(data, hero),
     blocks: blocksOf(data),
+    // Step 29b: the tiles oldest first, the spotlight (a listing that is gone reads as none, like
+    // the API's SET NULL), and the options of the shop's design, read through its schema
+    tiles: data.storefront.tiles.map((tile) => toTile(data, tile)),
+    spotlight: spotlightOf(data, shop),
+    designSettings: designSettingsOf(data, shop),
   };
 }
 
+function spotlightOf(data: WorkspaceData, shop: MockShop): StorefrontAppearance['spotlight'] {
+  const { listingId, eyebrow } = data.storefront.spotlight;
+  const listing = data.storefront.listings.find((item) => item.id === listingId);
+  return {
+    listing: listing === undefined ? null : toSummary(data, listing),
+    eyebrow,
+    version: shop.version,
+  };
+}
+
+function designSettingsOf(
+  data: WorkspaceData,
+  shop: MockShop,
+): StorefrontAppearance['designSettings'] {
+  const design = shopDesignIdOf(shop.design);
+  const row = data.storefront.designSettings.get(design);
+  return storefrontDesignSettingsSchema.parse({
+    design,
+    settings: row?.settings ?? {},
+    version: row?.version ?? null,
+    updatedAt: row?.updatedAt ?? null,
+  });
+}
+
 // ---------------------------------------------------------------------------------------------
 // The logo and the colors
 
@@ -258,6 +323,10 @@ export function saveHero(data: WorkspaceData, input: SaveStorefrontHeroInput): S
     panelColor: input.panelColor,
     buttonColor: input.buttonColor,
     buttonTextColor: input.buttonTextColor,
+    // Step 29b: the schema already dropped the color of a hero with no highlight
+    headlineHighlight: input.headlineHighlight,
+    highlightColor: input.highlightColor,
+    tileImage: input.tileImage,
     version: before === null ? 1 : before.version + 1,
     updatedAt: now(),
   };
@@ -454,6 +523,7 @@ export function createCollection(
   const collection: MockCollection = {
     id: crypto.randomUUID(),
     title: input.title.normalize('NFC'),
+    subtitle: input.subtitle === null ? null : input.subtitle.normalize('NFC'),
     icon: input.icon,
     listingIds: [...input.listingIds],
     version: 1,
@@ -483,6 +553,7 @@ export function updateCollection(
   const after: MockCollection = {
     ...before,
     title: input.title.normalize('NFC'),
+    subtitle: input.subtitle === null ? null : input.subtitle.normalize('NFC'),
     icon: input.icon,
     listingIds: [...input.listingIds],
     // The listings are part of it: a form open on it should know they changed
@@ -518,6 +589,7 @@ export function deleteCollection(data: WorkspaceData, id: string, version: numbe
     id,
     diff(collectionSnapshot(before, before.listingIds), {
       title: null,
+      subtitle: null,
       icon: null,
       listings: null,
     }),
```

- The mock store gets `tiles`, `spotlight` and `designSettings`, with empty starting values, and every seeded
  category, listing, hero and collection gets the new fields as none.
- The writers keep the new fields (categories, listings, hero, collections) and put them in the audit's view, like the
  API.
- `appearanceOf` answers the tiles, the spotlight (a listing that is gone reads as none, like the FK's `SET NULL`) and
  the shop's design's settings, read through the contract's schema like the API.
- The mock has **no handlers for the five new routes yet**. They come in 29b.5b with the screens that call them.

##### Tests

The appearance integration tests (`apps/api/src/storefront/storefront-appearance.int.spec.ts`):

```diff
@@ -12,6 +12,7 @@ import {
   storefrontBannerSchema,
   type StorefrontCollection,
   storefrontCollectionSchema,
+  storefrontDesignSettingsSchema,
   type StorefrontHeroFormValues,
   storefrontHeroSchema,
   type StorefrontHomeBlock,
@@ -22,7 +23,9 @@ import {
   storefrontPageSchema,
   type StorefrontSettings,
   storefrontSetupSchema,
+  storefrontSpotlightSchema,
   storefrontThemeSchema,
+  storefrontTileSchema,
   storefrontUploadTicketSchema,
   unitListSchema,
   warehouseListSchema,
@@ -181,6 +184,18 @@ function heroForm(version: number | null): StorefrontHeroFormValues {
   };
 }
 
+// Step 29b: a tile as its dialog sends it. Honey on a light honey fill: 8.4:1
+function tileForm(headline: string, image: { id: string; alt: string } | null = null) {
+  return {
+    href: '/c/all',
+    eyebrow: 'This week',
+    headline,
+    backgroundColor: '#f6e7c8',
+    textColor: '#5a3a0a',
+    image,
+  };
+}
+
 // A listing of a new product, saved with a photo and published, or left a draft
 async function listed(
   name: string,
@@ -283,7 +298,8 @@ afterAll(async () => {
   await Promise.all([pg.container.stop(), redis.container.stop(), storage.container.stop()]);
 });
 
-// Every one of the 16 routes, with a body that passes the contract where it has one
+// Every one of the 21 routes (16 of 26h, 5 of step 29b), with a body that passes the contract
+// where it has one
 function everyRoute(): [method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: object][] {
   return [
     ['GET', '/storefront/appearance'],
@@ -318,13 +334,19 @@ function everyRoute(): [method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string,
       { version: null, sections: [{ heading: 'Delivery', body: 'Inside Dhaka in 2 days.' }] },
     ],
     ['DELETE', '/storefront/pages/terms?version=1'],
+    // Step 29b
+    ['PUT', '/storefront/appearance/spotlight', { version: 1, listingId: '', eyebrow: '' }],
+    ['POST', '/storefront/appearance/tiles', tileForm('Raw honey')],
+    ['PUT', `/storefront/appearance/tiles/${UNKNOWN}`, { ...tileForm('Raw honey'), version: 1 }],
+    ['DELETE', `/storefront/appearance/tiles/${UNKNOWN}?version=1`],
+    ['PUT', '/storefront/design-settings', { design: 'bento', version: null, settings: {} }],
   ];
 }
 
 describe('who may change the look', () => {
-  it('refuses all 16 routes to a member without storefront.manage', async () => {
+  it('refuses all 21 routes to a member without storefront.manage', async () => {
     const routes = everyRoute();
-    expect(routes).toHaveLength(16);
+    expect(routes).toHaveLength(21);
     for (const [method, url, body] of routes) {
       const res = await send(method, url, body, viewer);
       expect(res.statusCode, `${method} ${url}`).toBe(403);
@@ -359,9 +381,9 @@ describe('before the shop is set up', () => {
       ([method, url]) =>
         method === 'DELETE' ||
         url.endsWith('/move') ||
-        (method === 'PUT' && url.includes('/banners/')),
+        (method === 'PUT' && (url.includes('/banners/') || url.includes('/tiles/'))),
     );
-    expect(changes).toHaveLength(6);
+    expect(changes).toHaveLength(8);
     for (const [method, url, body] of changes) {
       expect((await send(method, url, body)).statusCode, `${method} ${url}`).toBe(404);
     }
@@ -714,6 +736,8 @@ describe('the home page’s blocks', () => {
       collection: {
         id: hot.id,
         title: 'Hot & Trending Right Now',
+        // Step 29b: none sent, none kept
+        subtitle: null,
         icon: 'fire',
         listingCount: 3,
         publishedCount: 2,
@@ -1025,6 +1049,318 @@ describe('the text pages', () => {
   });
 });
 
+// Step 29b: what only some designs draw. The routes take it for any design (shared data), the
+// shop's own answer carries it, and Classic's screens simply show no box for it
+describe('the tiles, the spotlight and the other design data', () => {
+  let tiles: z.infer<typeof storefrontTileSchema>[] = [];
+
+  it('saves a hero with a highlight in the headline and a tile picture', async () => {
+    const outside = await refused(
+      send('PUT', '/storefront/appearance/hero', {
+        ...heroForm(null),
+        headlineHighlight: 'this summer',
+        highlightColor: null,
+      }),
+      400,
+    );
+    expect(outside.fieldErrors).toEqual({
+      headlineHighlight: ['storefront_highlight_not_in_headline'],
+      highlightColor: ['required'],
+    });
+    // The highlight is large text on the panel: 3:1, and the panel's own color has 1:1
+    const faint = await refused(
+      send('PUT', '/storefront/appearance/hero', {
+        ...heroForm(null),
+        headlineHighlight: 'this winter',
+        highlightColor: STOREFRONT_HERO_DEFAULT_COLORS.panelColor,
+      }),
+      400,
+    );
+    expect(faint.fieldErrors).toEqual({ highlightColor: ['storefront_highlight_contrast'] });
+    const notReady = await refused(
+      send('PUT', '/storefront/appearance/hero', {
+        ...heroForm(null),
+        tileImage: { id: pending, alt: 'Not there yet' },
+      }),
+      409,
+    );
+    expect(notReady.fieldErrors).toEqual({ tileImage: ['storefront_image_not_ready'] });
+
+    const res = await send('PUT', '/storefront/appearance/hero', {
+      ...heroForm(null),
+      headlineHighlight: 'this winter',
+      highlightColor: '#f2b35a',
+      tileImage: { id: wide, alt: 'Neem face wash, square' },
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    const hero = storefrontHeroSchema.parse(res.json());
+    expect(hero).toMatchObject({ headlineHighlight: 'this winter', highlightColor: '#f2b35a' });
+    expect(hero.tileImage?.id).toBe(wide);
+    const home = shopHomeSchema.parse((await shop('/public/v1/home')).json());
+    expect(home.hero).toMatchObject({
+      headlineHighlight: 'this winter',
+      highlightColor: '#f2b35a',
+    });
+    expect(home.hero?.tileImage).not.toBeNull();
+
+    // No highlight: the color the box still holds is not saved
+    const plain = await send('PUT', '/storefront/appearance/hero', {
+      ...heroForm(hero.version),
+      headlineHighlight: '',
+      highlightColor: '#f2b35a',
+      tileImage: { id: wide, alt: 'Neem face wash, square' },
+    });
+    expect(plain.statusCode, plain.body).toBe(200);
+    expect(storefrontHeroSchema.parse(plain.json())).toMatchObject({
+      headlineHighlight: null,
+      highlightColor: null,
+    });
+  });
+
+  it('refuses a tile a shopper could not read, or with a picture that is not ready', async () => {
+    const faint = await refused(
+      send('POST', '/storefront/appearance/tiles', {
+        ...tileForm('Raw honey'),
+        textColor: '#f6e7c8',
+      }),
+      400,
+    );
+    expect(faint.fieldErrors).toEqual({ textColor: ['storefront_tile_contrast'] });
+    const notReady = await refused(
+      send(
+        'POST',
+        '/storefront/appearance/tiles',
+        tileForm('Raw honey', { id: pending, alt: 'x' }),
+      ),
+      409,
+    );
+    expect(notReady.fieldErrors).toEqual({ image: ['storefront_image_not_ready'] });
+  });
+
+  it('keeps 4 tiles, oldest first, outside the home page’s blocks', async () => {
+    const blocksBefore = idsOf((await appearance()).blocks);
+    for (const [n, headline] of ['Raw honey', 'Mustard oil', 'Dates', 'Spices'].entries()) {
+      const res = await send(
+        'POST',
+        '/storefront/appearance/tiles',
+        tileForm(headline, n === 0 ? { id: photo, alt: 'Honey jars' } : null),
+      );
+      expect(res.statusCode, res.body).toBe(201);
+      tiles.push(storefrontTileSchema.parse(res.json()));
+    }
+    const fifth = await refused(
+      send('POST', '/storefront/appearance/tiles', tileForm('Rice')),
+      409,
+    );
+    expect(fifth.code).toBe('storefront_tiles_full');
+
+    const look = await appearance();
+    expect(look.tiles.map((tile) => tile.headline)).toEqual([
+      'Raw honey',
+      'Mustard oil',
+      'Dates',
+      'Spices',
+    ]);
+    expect(look.tiles[0]?.image?.id).toBe(photo);
+    // A tile is not a block: the page's order and its 12 places are untouched
+    expect(idsOf(look.blocks)).toEqual(blocksBefore);
+    const home = shopHomeSchema.parse((await shop('/public/v1/home')).json());
+    expect(home.tiles.map((tile) => tile.headline)).toEqual([
+      'Raw honey',
+      'Mustard oil',
+      'Dates',
+      'Spices',
+    ]);
+  });
+
+  it('changes and deletes a tile once per version, and only through the tiles’ routes', async () => {
+    const [first, , , last] = tiles;
+    if (first === undefined || last === undefined) throw new Error('No tiles');
+    const res = await send('PUT', `/storefront/appearance/tiles/${first.id}`, {
+      ...tileForm('Pure honey', { id: photo, alt: 'Honey jars' }),
+      eyebrow: '',
+      version: first.version,
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    const saved = storefrontTileSchema.parse(res.json());
+    expect(saved).toMatchObject({ headline: 'Pure honey', eyebrow: null, version: 2 });
+    const stale = await refused(
+      send('PUT', `/storefront/appearance/tiles/${first.id}`, {
+        ...tileForm('Old tab'),
+        version: first.version,
+      }),
+      409,
+    );
+    expect(stale.code).toBe('version_conflict');
+
+    // A tile is a banner row, but a hero or a picture banner is never one, nor the other way
+    const hero = (await appearance()).hero;
+    if (hero === null) throw new Error('No hero');
+    const asTile = await send('PUT', `/storefront/appearance/tiles/${hero.id}`, {
+      ...tileForm('Hero'),
+      version: hero.version,
+    });
+    expect(asTile.statusCode).toBe(404);
+    const asBanner = await send('PUT', `/storefront/appearance/banners/${saved.id}`, {
+      ...bannerForm('Tile'),
+      version: saved.version,
+    });
+    expect(asBanner.statusCode).toBe(404);
+
+    const gone = await send('DELETE', `/storefront/appearance/tiles/${last.id}?version=1`);
+    expect(gone.statusCode, gone.body).toBe(204);
+    expect((await appearance()).tiles.map((tile) => tile.id)).toEqual(
+      [saved, ...tiles.slice(1, 3)].map((tile) => tile.id),
+    );
+    tiles = (await appearance()).tiles;
+  });
+
+  it('sets the spotlight on the settings row’s version, drafts too', async () => {
+    let version = (await settingsNow()).version;
+    const unknown = await refused(
+      send('PUT', '/storefront/appearance/spotlight', { version, listingId: UNKNOWN, eyebrow: '' }),
+      409,
+    );
+    expect(unknown.fieldErrors).toEqual({ listingId: ['storefront_listing_invalid'] });
+
+    // A draft may wait in the spotlight; the shop shows none until it is published
+    let res = await send('PUT', '/storefront/appearance/spotlight', {
+      version,
+      listingId: rose.id,
+      eyebrow: 'Best seller',
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    let spotlight = storefrontSpotlightSchema.parse(res.json());
+    expect(spotlight).toMatchObject({ eyebrow: 'Best seller', version: version + 1 });
+    expect(spotlight.listing?.id).toBe(rose.id);
+    expect(shopHomeSchema.parse((await shop('/public/v1/home')).json()).spotlight).toBeNull();
+    const stale = await refused(
+      send('PUT', '/storefront/appearance/spotlight', { version, listingId: '', eyebrow: '' }),
+      409,
+    );
+    expect(stale.code).toBe('version_conflict');
+
+    version = spotlight.version;
+    res = await send('PUT', '/storefront/appearance/spotlight', {
+      version,
+      listingId: neem.id,
+      eyebrow: '',
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    spotlight = storefrontSpotlightSchema.parse(res.json());
+    expect(spotlight).toMatchObject({ eyebrow: null });
+    expect((await appearance()).spotlight).toEqual(spotlight);
+    const home = shopHomeSchema.parse((await shop('/public/v1/home')).json());
+    expect(home.spotlight?.listing.slug).toBe(neem.slug);
+    expect(home.spotlight?.eyebrow).toBeNull();
+  });
+
+  it('gives a collection a subtitle, and the shop shows it', async () => {
+    // One the shop shows: a collection with nothing published is hidden from the home page
+    const block = (await appearance()).blocks.find(
+      (item) => item.kind === 'collection' && item.collection.publishedCount > 0,
+    );
+    if (block?.kind !== 'collection') throw new Error('No collection');
+    const before = storefrontCollectionSchema.parse(
+      (await send('GET', `/storefront/appearance/collections/${block.collection.id}`)).json(),
+    );
+    const body = {
+      title: before.title,
+      icon: before.icon,
+      listingIds: before.listings.map((listing) => listing.id),
+      version: before.version,
+    };
+    const long = await refused(
+      send('PUT', `/storefront/appearance/collections/${before.id}`, {
+        ...body,
+        subtitle: 'x'.repeat(61),
+      }),
+      400,
+    );
+    expect(long.fieldErrors).toEqual({ subtitle: ['too_long'] });
+    const res = await send('PUT', `/storefront/appearance/collections/${before.id}`, {
+      ...body,
+      subtitle: 'Most loved this week',
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    expect(storefrontCollectionSchema.parse(res.json()).subtitle).toBe('Most loved this week');
+    const home = shopHomeSchema.parse((await shop('/public/v1/home')).json());
+    const shown = home.blocks.find(
+      (item) => item.kind === 'collection' && item.collection.id === before.id,
+    );
+    expect(shown?.kind === 'collection' && shown.collection.subtitle).toBe('Most loved this week');
+  });
+
+  it('keeps each design’s own options, read through its schema', async () => {
+    const promise = {
+      icon: 'delivery',
+      title: 'Delivery in Dhaka',
+      line: 'Inside Dhaka in 24 hours',
+    };
+    // No row yet: version null makes it, a number is a conflict
+    const early = await refused(
+      send('PUT', '/storefront/design-settings', {
+        design: 'bento',
+        version: 1,
+        settings: { promises: [promise] },
+      }),
+      409,
+    );
+    expect(early.code).toBe('version_conflict');
+    const wrong = await send('PUT', '/storefront/design-settings', {
+      design: 'bento',
+      version: null,
+      settings: { promises: [{ ...promise, icon: 'rocket' }] },
+    });
+    expect(wrong.statusCode, wrong.body).toBe(400);
+    const res = await send('PUT', '/storefront/design-settings', {
+      design: 'bento',
+      version: null,
+      settings: { promises: [promise] },
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    expect(storefrontDesignSettingsSchema.parse(res.json())).toMatchObject({
+      design: 'bento',
+      settings: { promises: [promise] },
+      version: 1,
+    });
+    const second = await refused(
+      send('PUT', '/storefront/design-settings', {
+        design: 'bento',
+        version: null,
+        settings: { promises: [] },
+      }),
+      409,
+    );
+    expect(second.code).toBe('version_conflict');
+
+    // The page shows the options of the shop's own design: Classic's (none) while it draws Classic
+    expect((await appearance()).designSettings).toEqual({
+      design: 'classic',
+      settings: {},
+      version: null,
+      updatedAt: null,
+    });
+    await sql`UPDATE storefront_settings SET design = 'bento' WHERE tenant_id = ${tenantId}`;
+    try {
+      expect((await appearance()).designSettings).toMatchObject({
+        design: 'bento',
+        settings: { promises: [promise] },
+        version: 1,
+      });
+      // A shape another version wrote reads as the design's defaults, never a failed page
+      await sql`UPDATE storefront_design_settings SET settings = '{"promises":"four"}'::jsonb
+                 WHERE tenant_id = ${tenantId} AND design = 'bento'`;
+      expect((await appearance()).designSettings).toMatchObject({
+        design: 'bento',
+        settings: { promises: [] },
+      });
+    } finally {
+      await sql`UPDATE storefront_settings SET design = 'classic' WHERE tenant_id = ${tenantId}`;
+    }
+  });
+});
+
 describe('the audit log', () => {
   const changesSchema = z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() }));
 
@@ -1044,10 +1380,12 @@ describe('the audit log', () => {
          AND action NOT LIKE 'storefront_listing.%' AND action NOT LIKE 'storefront_category.%'`;
     expect(rows.map((row) => String(row.action)).sort()).toEqual([
       'storefront.created',
+      'storefront.design_settings_saved',
       'storefront.home_moved',
       'storefront.launched',
       'storefront.page_deleted',
       'storefront.page_saved',
+      'storefront.spotlight_updated',
       'storefront.theme_updated',
       'storefront_banner.created',
       'storefront_banner.deleted',
@@ -1093,5 +1431,31 @@ describe('the audit log', () => {
       kind: { from: 'hero', to: null },
       headline: { from: 'Winter skin care', to: null },
     });
+    // Step 29b: a tile is a banner (kind tile), the spotlight names its listing, and a design's
+    // options say only that they changed
+    const tileMade = (await entries('storefront_banner.created')).find(
+      (entry) => entry.changes.kind?.to === 'tile',
+    );
+    expect(tileMade?.changes).toMatchObject({
+      kind: { from: null, to: 'tile' },
+      headline: { from: null, to: 'Raw honey' },
+      textColor: { from: null, to: '#5a3a0a' },
+    });
+    const spotlights = await entries('storefront.spotlight_updated');
+    expect(spotlights.map((entry) => entry.changes)).toEqual([
+      {
+        spotlightListingId: { from: null, to: rose.id },
+        spotlightEyebrow: { from: null, to: 'Best seller' },
+      },
+      {
+        spotlightListingId: { from: rose.id, to: neem.id },
+        spotlightEyebrow: { from: 'Best seller', to: null },
+      },
+    ]);
+    const [designSaved] = await entries('storefront.design_settings_saved');
+    expect(designSaved?.changes).toEqual({
+      design: { from: null, to: 'bento' },
+      settings: { from: null, to: 'changed' },
+    });
   });
 });
```

- `everyRoute()` has the 21 routes. A member without `storefront.manage` gets 403 from each. Before the shop is set up,
  the spotlight, a new tile and the design settings answer `storefront_not_set_up`, and a tile's update and delete
  answer 404 (no tile can exist yet).
- A new `describe` before the audit log:
  - **The hero**: the highlight's three refusals, a tile picture that is not ready, then a save the shop's public
    answer shows; a save with the highlight cleared drops its color.
  - **Tiles**: the contrast and the picture refused; four made, the fifth refused; the page's blocks untouched (a tile
    is not a block); the shop shows the four in order. An update once per version; a hero's id through the tiles'
    routes, and a tile's id through the banners' routes, are 404; a delete.
  - **The spotlight**: another listing refused; a draft accepted, and the shop shows no spotlight until it is
    published; a stale version refused; a published listing, which the shop then shows.
  - **A collection's subtitle**: too long refused; saved, and the shop shows it.
  - **The design settings**: a version for a row that does not exist is a conflict; a wrong icon is a 400; the first
    save; a second first save is a conflict. The page shows Classic's settings (none) while the shop draws Classic,
    and Bento's once `storefront_settings.design` says `bento`; a stored shape the code does not know reads as the
    defaults. The test sets the design back in `finally`, so the later tests run on Classic.
- The audit test expects the two new actions, a tile's created entry, the two spotlight entries, and the design
  settings' entry with "changed".
- One older test's expected summary gets `subtitle: null`.

The storefront admin tests (`storefront-admin.int.spec.ts`):

```diff
@@ -130,6 +130,8 @@ function editorOf(listing: StorefrontListing): StorefrontListingFormValues {
     name: listing.name,
     slug: listing.slug,
     packSize: listing.packSize,
+    // Step 29b: the editor sends the saved second name back, whatever the design shows
+    altName: listing.altName ?? '',
     categoryId: listing.categoryId,
     priceOverride: listing.priceOverride ?? '',
     sale: listing.sale,
@@ -490,6 +492,53 @@ describe('the categories', () => {
     );
     expect(problem.code).toBe('category_has_children');
   });
+
+  // Step 29b: what Bento shows on its category rail. Taken for any design (shared data)
+  it('keeps a second name, an icon and a tint, and empties them with empty boxes', async () => {
+    const wrong = await refused(
+      send('POST', '/storefront/categories', {
+        name: 'Honey',
+        slug: '',
+        parentId: '',
+        icon: 'rocket',
+        tint: 'purple',
+        altName: 'ম'.repeat(81),
+      }),
+      400,
+    );
+    expect(Object.keys(wrong.fieldErrors ?? {}).sort()).toEqual(['altName', 'icon', 'tint']);
+    // "মধু" typed as decomposed letters is kept as one form (NFC), so a search finds it
+    const res = await send('POST', '/storefront/categories', {
+      name: 'Honey',
+      slug: '',
+      parentId: '',
+      altName: ' মধু '.normalize('NFD'),
+      icon: 'honey',
+      tint: 'honey',
+    });
+    expect(res.statusCode, res.body).toBe(201);
+    const honey = storefrontCategorySchema.parse(res.json());
+    expect(honey).toMatchObject({ altName: 'মধু'.normalize('NFC'), icon: 'honey', tint: 'honey' });
+    expect(await categoryNow(honey.id)).toMatchObject({ altName: 'মধু', icon: 'honey' });
+    const emptied = await send('PUT', `/storefront/categories/${honey.id}`, {
+      name: 'Honey',
+      slug: honey.slug,
+      parentId: '',
+      altName: '',
+      icon: '',
+      tint: '',
+      version: honey.version,
+    });
+    expect(emptied.statusCode, emptied.body).toBe(200);
+    const plain = storefrontCategorySchema.parse(emptied.json());
+    expect(plain).toMatchObject({ altName: null, icon: null, tint: null });
+    // Gone again, so the describes after this one count the categories they made
+    const gone = await send(
+      'DELETE',
+      `/storefront/categories/${honey.id}?version=${String(plain.version)}`,
+    );
+    expect(gone.statusCode, gone.body).toBe(204);
+  });
 });
 
 describe('the photos', () => {
@@ -776,6 +825,19 @@ describe('the listings', () => {
     neem = again;
   });
 
+  // Step 29b: a second name, and the badges only some designs draw, in the shop's order too
+  it('saves a second name and the extra badges, and an empty box clears the name', async () => {
+    const named = await saveListing(neem, {
+      altName: 'নিম ফেস ওয়াশ',
+      badges: ['seasonal', 'new', 'organic', 'most_picked'],
+    });
+    expect(named.altName).toBe('নিম ফেস ওয়াশ');
+    expect(named.badges).toEqual(['most_picked', 'new', 'organic', 'seasonal']);
+    const cleared = await saveListing(named, { altName: '', badges: ['most_picked', 'new'] });
+    expect(cleared).toMatchObject({ altName: null, badges: ['most_picked', 'new'] });
+    neem = cleared;
+  });
+
   it('publishes a listing only with a photo and a price', async () => {
     const tea = await addListing(
       storefrontCandidatePageSchema.parse(
```

- `editorOf()` (the test's copy of the listing editor) sends `altName` back, as the app now does.
- A category with a second name typed as decomposed Bangla is kept NFC; empty boxes clear the three fields; the
  category is deleted again, so the later tests count only the categories they made.
- A listing with a second name and the extra badges, ticked in a mixed order, comes back in the shop's order; a second
  save clears them again, so the later tests see the listing as before.

The admin tenant-leak tests (`storefront-admin.tenant-leak.int.spec.ts`):

```diff
@@ -7,6 +7,7 @@ import {
   storefrontAppearanceSchema,
   storefrontBannerSchema,
   storefrontCollectionSchema,
+  storefrontDesignSettingsSchema,
   storefrontPageSchema,
   storefrontCandidatePageSchema,
   storefrontCategoryListSchema,
@@ -16,6 +17,7 @@ import {
   storefrontListingSchema,
   type StorefrontSettings,
   storefrontSettingsSchema,
+  storefrontTileSchema,
   unitListSchema,
   warehouseListSchema,
 } from '@omnivo/contracts';
@@ -606,3 +608,133 @@ describe('another workspace’s look and pages', () => {
     });
   });
 });
+
+// Step 29b: the tiles are banner rows, the spotlight two columns of the settings row and a
+// design's options a row per shop and design. Each stays its own workspace's
+describe('another workspace’s tiles, spotlight and design options', () => {
+  let theirTile: string;
+
+  function tileForm(imageId: string | null) {
+    return {
+      href: '/c/all',
+      eyebrow: '',
+      headline: 'Fresh tea',
+      backgroundColor: '#f6e7c8',
+      textColor: '#5a3a0a',
+      image: imageId === null ? null : { id: imageId, alt: 'Green tea' },
+    };
+  }
+
+  async function lookOf(who: SignedIn) {
+    return storefrontAppearanceSchema.parse(
+      (await send(who, 'GET', '/storefront/appearance')).json(),
+    );
+  }
+
+  beforeAll(async () => {
+    let res = await send(acme, 'POST', '/storefront/appearance/tiles', tileForm(theirs.photoId));
+    expect(res.statusCode, res.body).toBe(201);
+    theirTile = storefrontTileSchema.parse(res.json()).id;
+    res = await send(acme, 'PUT', '/storefront/design-settings', {
+      design: 'bento',
+      version: null,
+      settings: { promises: [{ icon: 'delivery', title: 'Acme delivery', line: '' }] },
+    });
+    expect(res.statusCode, res.body).toBe(200);
+  }, 60_000);
+
+  it('finds their tile by no route, and shows us none', async () => {
+    for (const [method, url, payload] of [
+      ['PUT', `/storefront/appearance/tiles/${theirTile}`, { ...tileForm(null), version: 1 }],
+      ['DELETE', `/storefront/appearance/tiles/${theirTile}?version=1`, undefined],
+      // Nor through the banners' routes, which take only picture banners
+      [
+        'PUT',
+        `/storefront/appearance/banners/${theirTile}`,
+        {
+          href: '/c/all',
+          desktopImage: { id: ours.photoId, alt: 'x' },
+          phoneImage: { id: ours.photoId, alt: 'x' },
+          version: 1,
+        },
+      ],
+    ] as const) {
+      expect(await answer(method, url, payload), `${method} ${url}`).toMatchObject({
+        status: 404,
+      });
+    }
+    expect((await lookOf(nirvor)).tiles).toEqual([]);
+    expect((await lookOf(acme)).tiles.map((tile) => [tile.id, tile.version])).toEqual([
+      [theirTile, 1],
+    ]);
+  });
+
+  it('cannot put their photo on our tile or our hero’s tile picture', async () => {
+    expect(await answer('POST', '/storefront/appearance/tiles', tileForm(theirs.photoId))).toEqual({
+      status: 409,
+      code: 'storefront_image_not_ready',
+      fieldErrors: { image: ['storefront_image_not_ready'] },
+    });
+    expect(
+      await answer('PUT', '/storefront/appearance/hero', {
+        version: null,
+        href: '/c/all',
+        headline: 'Fresh tea every morning',
+        line: '',
+        eyebrow: '',
+        buttonLabel: 'Shop now',
+        desktopImage: { id: ours.photoId, alt: 'Tea' },
+        phoneImage: { id: ours.photoId, alt: 'Tea' },
+        ...STOREFRONT_HERO_DEFAULT_COLORS,
+        tileImage: { id: theirs.photoId, alt: 'Their tea' },
+      }),
+    ).toEqual({
+      status: 409,
+      code: 'storefront_image_not_ready',
+      fieldErrors: { tileImage: ['storefront_image_not_ready'] },
+    });
+  });
+
+  it('cannot put their listing in our spotlight', async () => {
+    const before = (await lookOf(nirvor)).spotlight;
+    expect(
+      await answer('PUT', '/storefront/appearance/spotlight', {
+        version: before.version,
+        listingId: theirs.listing.id,
+        eyebrow: '',
+      }),
+    ).toEqual({
+      status: 409,
+      code: 'storefront_listing_invalid',
+      fieldErrors: { listingId: ['storefront_listing_invalid'] },
+    });
+    // And the table says no too: the FK names the listing with our tenant (migration 0102)
+    await expect(
+      sql`UPDATE storefront_settings SET spotlight_listing_id = ${theirs.listing.id}
+           WHERE tenant_id = ${ours.tenantId}`,
+    ).rejects.toMatchObject({ code: '23503' });
+    expect((await lookOf(nirvor)).spotlight).toEqual(before);
+  });
+
+  it('keeps each workspace’s design options its own', async () => {
+    // Their row does not make our first save a conflict, and ours is not theirs
+    const res = await send(nirvor, 'PUT', '/storefront/design-settings', {
+      design: 'bento',
+      version: null,
+      settings: { promises: [] },
+    });
+    expect(res.statusCode, res.body).toBe(200);
+    expect(storefrontDesignSettingsSchema.parse(res.json())).toMatchObject({
+      settings: { promises: [] },
+      version: 1,
+    });
+    const rows = await sql`
+      SELECT tenant_id::text, settings FROM storefront_design_settings
+       WHERE design = 'bento' ORDER BY tenant_id`;
+    expect(rows).toHaveLength(2);
+    const theirRow = rows.find((row) => row.tenant_id === theirs.tenantId);
+    expect(theirRow?.settings).toEqual({
+      promises: [{ icon: 'delivery', title: 'Acme delivery', line: '' }],
+    });
+  });
+});
```

- Another workspace's tile is found by no route (the tiles' and the banners'), and our page shows none.
- Their photo cannot be our tile's picture or our hero's tile picture.
- Their listing cannot be our spotlight: the API says `storefront_listing_invalid`, and an `UPDATE` as the superuser
  fails with `23503`, because the FK names the listing together with our tenant (0102).
- Their design settings row does not make our first save a conflict, and each row stays its workspace's.

**Nothing is removed** in 29b.5a.

**Done when:** `pnpm typecheck` passes; `pnpm test` passes; `pnpm test:openapi` passes; the appearance, storefront
admin and admin tenant-leak integration tests pass (`npx vitest run src/storefront/storefront-appearance.int.spec.ts
src/storefront/storefront-admin.int.spec.ts src/storefront/storefront-admin.tenant-leak.int.spec.ts` in `apps/api`),
and so do the public shop's (`src/storefront/public-storefront.int.spec.ts src/storefront/storefront.tenant-leak.int.spec.ts`);
`pnpm format` prints no `warn` line.

#### 29b.5b: the ERP's editors behind `useDesignHas()`

> Built and checked on 2026-12-06 on top of 29b.5a. Checked: the type check of `contracts`, `i18n`, `api`, `app` (with its e2e, scripts and service worker
> projects), `shop` and `admin`; ESLint and Prettier on the changed files; the unit tests of `app` (309), `contracts`
> (858) and `i18n` (21); the app's e2e tests for this part (10: 5 tests on desktop and phone) and every storefront e2e
> file (96, then the design and appearance files again after the tile dialog's split, 24); the production build and
> `pnpm test:bundle-size`; and two breaks on purpose (the listing form dropping its saved second name, and
> `useDesignHas()` answering true on Classic), each caught by the Classic test. Not run: the API's tests (no API file
> changed), the shop's e2e suite and the Classic guard (no file of `apps/shop` changed).

29b.5a gave the API every piece of shared data. This part gives the ERP the screens to edit it, and shows each editor
only when the shop's design draws what it edits. A Classic shop's staff see exactly the pages they saw before. A Bento
shop's staff see:

- a **second name** on a listing and on a shop category ("মধু" next to "Honey");
- the **extra badges** (Organic, Seasonal) on a listing;
- a category's **icon** and **color** (tint);
- a collection's **subtitle**;
- on the hero page, a **Tile layout** card: the highlighted words, their color and the tile picture;
- on Shop appearance, three new cards: **Tiles**, **Spotlight** and Bento's own **Promise cards**.

The rule from 29b.5a still holds, and this part depends on it: a hidden editor's value is still sent back on every
save, so a save from a Classic shop never wipes what was typed while the shop was on Bento.

##### Which editors show: `useDesignHas()`

```ts
import { designHas, type ShopDesignFeature, type ShopDesignId } from '@omnivo/contracts';
import { useQuery } from '@tanstack/react-query';

import { storefrontSetupQuery } from './storefront';
import { useOnline } from './use-online';
import { useTenantId } from './workspace';

// Step 29b (8.9): which editors the Storefront pages show. A shop's design uses some of the shared
// data (a second name, a category's icon, tiles…) and not the rest; an editor shows only when the
// shop's design draws what it edits, so a Classic shop's staff never see a box that changes
// nothing in their shop. Screens ask about a feature, never about a design id, like the billing
// screens ask about a plan's flag and never its name.

// The shop's design, from the settings read every Storefront page already makes (the same query
// key, so no second request). null while it loads, offline, or before the shop is set up
export function useShopDesign(): ShopDesignId | null {
  const tenantId = useTenantId();
  const online = useOnline();
  const { data } = useQuery({
    ...storefrontSetupQuery(tenantId),
    enabled: online,
    select: (setup) => setup.shop?.design ?? null,
  });
  return data ?? null;
}

// false until the design is known: a Classic shop's page never shows a box for a moment and then
// takes it away. A Bento shop's boxes come in once, with the settings
export function useDesignHas(feature: ShopDesignFeature): boolean {
  const design = useShopDesign();
  return design !== null && designHas(design, feature);
}
```

- **`useShopDesign()`** reads the design from `storefrontSetupQuery`, the settings read every Storefront page already
  makes. It uses the same query key with a `select`, so TanStack Query serves it from the same cache entry and no
  second request goes out. `select` also means a component re-renders only when the design changes, not on every
  change to the settings.
- It answers `null` while the read is loading, offline, or before the shop is set up.
- **`useDesignHas(feature)`** is `false` while the design is `null`. This is on purpose: a Classic shop's page must
  never show a box for a moment and then take it away. A Bento shop's boxes come in once, when the settings arrive
  (and on most pages they are in the cache already).
- Screens ask about a **feature** (`'alt_names'`), never about a design id (`'bento'`). This is the same rule as the
  billing screens, which ask about a plan's flag and never its name. A new design then needs only its feature list in
  the registry; no screen changes.

##### The icons a key stands for

```tsx
import {
  BabyBottleIcon,
  Book02Icon,
  Bread01Icon,
  CheckmarkBadge01Icon,
  CleaningBucketIcon,
  CreditCardIcon,
  CustomerSupportIcon,
  DashboardSquare01Icon,
  DeliveryReturn01Icon,
  DeliveryTruck01Icon,
  FishIcon,
  GiftIcon,
  Honey01Icon,
  JarIcon,
  Leaf01Icon,
  Location01Icon,
  Medicine02Icon,
  MilkCartonIcon,
  NutIcon,
  OilBarrelIcon,
  OrangeIcon,
  PepperIcon,
  PerfumeIcon,
  RiceBowl01Icon,
  RunningShoesIcon,
  SmartphoneIcon,
  SoftDrink01Icon,
  SteakIcon,
  TeaIcon,
  ToyBrickIcon,
  TShirtIcon,
  WheatIcon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import type { ShopCategoryIcon, ShopPromiseIcon } from '@omnivo/contracts';

// Step 29b: the ERP's drawing of the keys a design maps to its own icons (SHOP_CATEGORY_ICONS and
// SHOP_PROMISE_ICONS). The DB keeps the key, never an icon's name; each shop design draws a key
// with its own icon (Bento: apps/shop/src/designs/bento/category-icons.ts, step 29c), and the ERP
// draws it here with the app's HugeIcons, so a select can show what a key means. `satisfies`
// fails the type check when a key added to the list has no icon here.

export const CATEGORY_ICON_GLYPHS = {
  honey: Honey01Icon,
  oil: OilBarrelIcon,
  rice: RiceBowl01Icon,
  spice: PepperIcon,
  tea: TeaIcon,
  nut: NutIcon,
  fruit: OrangeIcon,
  milk: MilkCartonIcon,
  bakery: Bread01Icon,
  meat: SteakIcon,
  fish: FishIcon,
  baby: BabyBottleIcon,
  beauty: PerfumeIcon,
  medicine: Medicine02Icon,
  cleaning: CleaningBucketIcon,
  phone: SmartphoneIcon,
  clothes: TShirtIcon,
  shoes: RunningShoesIcon,
  books: Book02Icon,
  toys: ToyBrickIcon,
  gifts: GiftIcon,
  leaf: Leaf01Icon,
  jar: JarIcon,
  bottle: SoftDrink01Icon,
  sack: WheatIcon,
  all: DashboardSquare01Icon,
} as const satisfies Record<ShopCategoryIcon, IconSvgElement>;

export const PROMISE_ICON_GLYPHS = {
  origin: Location01Icon,
  delivery: DeliveryTruck01Icon,
  payment: CreditCardIcon,
  returns: DeliveryReturn01Icon,
  quality: CheckmarkBadge01Icon,
  support: CustomerSupportIcon,
} as const satisfies Record<ShopPromiseIcon, IconSvgElement>;
```

The DB keeps an icon's **key** (`honey`, `delivery`), never an icon's name. Each shop design draws a key with its own
icon (Bento's set comes in 29c). The ERP draws the key here, with the app's HugeIcons, so the Icon select can show what
the chosen key means (the select's leading icon is the chosen icon).

`as const satisfies Record<ShopCategoryIcon, IconSvgElement>` does two jobs. `satisfies` fails the type check when a
key is added to `SHOP_CATEGORY_ICONS` without an icon here, so a new key can never draw nothing. `as const` keeps each
entry's own type, so no cast is needed when the map is read.

This file is small and holds only data, so the category dialog can import it without pulling in the design cards.

##### The listing editor

```diff
@@ -79,6 +79,7 @@ import {
   storefrontListingQuery,
   storefrontSetupQuery,
 } from '../lib/storefront';
+import { useDesignHas } from '../lib/storefront-design';
 import { useOnline } from '../lib/use-online';
 import { useTenantId, useTimeZone } from '../lib/workspace';
 
@@ -96,6 +97,7 @@ const FIELDS: Path<ListingFormValues>[] = [
   'name',
   'slug',
   'packSize',
+  'altName',
   'categoryId',
   'priceOverride',
   'badges',
@@ -219,6 +221,10 @@ function ListingEditor({ listing }: { listing: StorefrontListing }) {
   const categories = useQuery(storefrontCategoriesQuery(tenantId)).data;
   const warehouses = useQuery(warehousesQuery(tenantId, 'active')).data;
   const [deleting, setDeleting] = useState(false);
+  // Step 29b: the boxes only some designs show. Hidden, their saved values still go back with every
+  // save (listingFormValues), so a save from a Classic shop never wipes a Bento shop's words
+  const showAltName = useDesignHas('alt_names');
+  const showExtraBadges = useDesignHas('extra_badges');
   // The photos' states beside the form: the saved ones are ready (they have their small file)
   const [photos, setPhotos] = useState<ReadonlyMap<string, PhotoState>>(
     () => new Map(listing.images.map((image) => [image.id, { status: 'ready', url: image.url }])),
@@ -441,6 +447,18 @@ function ListingEditor({ listing }: { listing: StorefrontListing }) {
                 {...register('packSize')}
                 error={errors.packSize?.message}
               />
+              {showAltName && (
+                <div className="sm:col-span-2">
+                  <TextField
+                    label={t('storefront.listing.altName')}
+                    optional
+                    placeholder={t('storefront.listing.altNamePlaceholder')}
+                    hint={t('storefront.listing.altNameHint')}
+                    {...register('altName')}
+                    error={errors.altName?.message}
+                  />
+                </div>
+              )}
               <SelectField
                 label={t('storefront.listing.category')}
                 icon={FolderLibraryIcon}
@@ -454,9 +472,11 @@ function ListingEditor({ listing }: { listing: StorefrontListing }) {
                 render={({ field }) => (
                   <CheckboxGroup
                     legend={t('storefront.listing.badges')}
-                    // Step 29b: the extra badges wait for 29b.5, which offers them to a design
-                    // with `extra_badges` (useDesignHas). Until then no design here draws them
-                    options={SHOP_BADGES.filter((badge) => !isExtraBadge(badge)).map((badge) => ({
+                    // Step 29b: Organic and Seasonal only for a design that draws them. A box
+                    // left out keeps its value: the group changes only the boxes it shows
+                    options={SHOP_BADGES.filter(
+                      (badge) => showExtraBadges || !isExtraBadge(badge),
+                    ).map((badge) => ({
                       value: badge,
                       label: t(`storefront.badges.${badge}`),
                     }))}
```

- **Second name** shows with `alt_names`, after the pack size, across both columns (a Bangla name can be long).
- **Badges**: 29b.2 filtered out the extra badges for everyone (`!isExtraBadge`). Now they are offered when the design
  has `extra_badges`. A Classic shop's listing that has `seasonal` (saved while it was on Bento) keeps it:
  `CheckboxGroup` keeps the values it has no box for, so the save sends `['new', 'seasonal']` back. The Classic e2e
  test checks this body.
- `'altName'` joins `FIELDS`, so an API error for it lands under its box.

##### The category dialog

```diff
@@ -14,6 +14,8 @@ import { zodResolver } from '@hookform/resolvers/zod';
 import {
   contractErrorMap,
   routes,
+  SHOP_CATEGORY_ICONS,
+  SHOP_TINTS,
   slugFromName,
   type StorefrontCategory,
   updateStorefrontCategoryInputSchema,
@@ -44,6 +46,7 @@ import { useCallback, useMemo, useState } from 'react';
 import { useForm } from 'react-hook-form';
 
 import { PlanLockedNotice } from '../components/plan-parts';
+import { CATEGORY_ICON_GLYPHS } from '../components/storefront-design-parts';
 import {
   ShopLine,
   StorefrontOffline,
@@ -60,6 +63,7 @@ import {
   storefrontCategoryTree,
   storefrontSetupQuery,
 } from '../lib/storefront';
+import { useDesignHas } from '../lib/storefront-design';
 import { useOnline } from '../lib/use-online';
 import { useTenantId } from '../lib/workspace';
 
@@ -83,6 +87,9 @@ function CategoryForm({
 }) {
   const { t } = useLocale();
   const refresh = useStorefrontRefresh();
+  // Step 29b: the boxes only some designs show; hidden, their saved values still go back
+  const showAltName = useDesignHas('alt_names');
+  const showIcons = useDesignHas('category_icons');
   const parents = useMemo(
     () => [
       { value: '', label: t('storefront.categories.topLevel') },
@@ -117,6 +124,26 @@ function CategoryForm({
   const slug = watch('slug');
   const madeSlug = slugFromName(name);
   const shownSlug = slug.trim() === '' ? madeSlug : slug.trim().toLowerCase();
+  // The icon box's own icon is the one picked, so the select shows what the key draws: a native
+  // select can't draw an icon beside each choice
+  const icon = watch('icon');
+  const iconOptions = useMemo(
+    () => [
+      { value: '', label: t('storefront.categories.iconNone') },
+      ...SHOP_CATEGORY_ICONS.map((key) => ({
+        value: key,
+        label: t(`storefront.categories.icons.${key}`),
+      })),
+    ],
+    [t],
+  );
+  const tintOptions = useMemo(
+    () => [
+      { value: '', label: t('storefront.categories.tintAuto') },
+      ...SHOP_TINTS.map((key) => ({ value: key, label: t(`storefront.categories.tints.${key}`) })),
+    ],
+    [t],
+  );
 
   const onSubmit = handleSubmit(async ({ version, ...fields }) => {
     try {
@@ -197,6 +224,37 @@ function CategoryForm({
           {...register('slug')}
           error={errors.slug?.message}
         />
+        {showAltName && (
+          <TextField
+            label={t('storefront.categories.altName')}
+            optional
+            placeholder={t('storefront.categories.altNamePlaceholder')}
+            hint={t('storefront.categories.altNameHint')}
+            {...register('altName')}
+            error={errors.altName?.message}
+          />
+        )}
+        {showIcons && (
+          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-x-4">
+            <SelectField
+              label={t('storefront.categories.icon')}
+              optional
+              icon={icon ? CATEGORY_ICON_GLYPHS[icon] : undefined}
+              options={iconOptions}
+              hint={t('storefront.categories.iconHint')}
+              {...register('icon')}
+              error={errors.icon?.message}
+            />
+            <SelectField
+              label={t('storefront.categories.tint')}
+              optional
+              options={tintOptions}
+              hint={t('storefront.categories.tintHint')}
+              {...register('tint')}
+              error={errors.tint?.message}
+            />
+          </div>
+        )}
       </form>
     </DialogContent>
   );
```

- With `alt_names`: the second name. With `category_icons`: the icon and the color, side by side.
- Both are native selects. The first option is "No icon" or "By its place in the menu" (`''`). The contract turns
  `''` into `null`, and the shop then picks a tint by the category's place in the menu.
- `icon ? CATEGORY_ICON_GLYPHS[icon] : undefined`: `watch('icon')` is `''` when nothing is picked, and `''` is not a
  key of the map. The check narrows the type to a real key before the lookup.
- The color select lists the tints by name, not as swatches. The tint pairs belong to the shop's design (Bento's are
  in 29c), so the ERP does not repeat their colors.

##### The collection page

```diff
@@ -66,6 +66,7 @@ import {
   storefrontCollectionQuery,
   storefrontListingSearchQuery,
 } from '../lib/storefront-appearance';
+import { useDesignHas } from '../lib/storefront-design';
 import { useDebounced } from '../lib/use-debounced';
 import { useOnline } from '../lib/use-online';
 import { useTenantId } from '../lib/workspace';
@@ -163,6 +164,8 @@ function CollectionEditor({ collection }: { collection: StorefrontCollection | n
   const queryClient = useQueryClient();
   const refresh = useStorefrontRefresh();
   const money = useShopMoney();
+  // Step 29b: the subtitle only for a design that draws it; hidden, the saved one still goes back
+  const showSubtitle = useDesignHas('collection_subtitles');
   const [deleting, setDeleting] = useState(false);
   // The listings the rows draw, by id: the saved ones and every one picked since
   const [listings, setListings] = useState<ReadonlyMap<string, StorefrontListingSummary>>(
@@ -214,7 +217,11 @@ function CollectionEditor({ collection }: { collection: StorefrontCollection | n
       toast(t('storefront.collection.saved', { title: next.title }));
       await refresh();
     } catch (error) {
-      applyApiError<CollectionFormValues>(error, ['title', 'icon', 'listingIds'], setError);
+      applyApiError<CollectionFormValues>(
+        error,
+        ['title', 'subtitle', 'icon', 'listingIds'],
+        setError,
+      );
     }
   });
 
@@ -297,6 +304,16 @@ function CollectionEditor({ collection }: { collection: StorefrontCollection | n
               {...register('title')}
               error={errors.title?.message}
             />
+            {showSubtitle && (
+              <TextField
+                label={t('storefront.collection.subtitle')}
+                optional
+                placeholder={t('storefront.collection.subtitlePlaceholder')}
+                hint={t('storefront.collection.subtitleHint')}
+                {...register('subtitle')}
+                error={errors.subtitle?.message}
+              />
+            )}
             <Controller
               control={control}
               name="icon"
```

The subtitle box shows with `collection_subtitles`, under the title. `'subtitle'` joins the fields `applyApiError` knows,
so a refused subtitle lands under its box and not at the top of the page.

##### The hero page: the Tile layout card

```diff
@@ -1,6 +1,14 @@
+import { zodResolver } from '@hookform/resolvers/zod';
 import {
+  contractErrorMap,
+  type CreateStorefrontTileInput,
+  createStorefrontTileInputSchema,
   routes,
+  type SaveStorefrontHeroInput,
+  saveStorefrontHeroInputSchema,
   STOREFRONT_HERO_DEFAULT_COLORS,
+  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+  STOREFRONT_TILE_DEFAULT_COLORS,
   type StorefrontBanner,
   type StorefrontBannerFormValues,
   type StorefrontCollection,
@@ -9,12 +17,20 @@ import {
   type StorefrontHomeBlock,
   type StorefrontPage,
   type StorefrontPageFormValues,
+  type StorefrontAppearance,
+  type StorefrontSpotlight,
+  type StorefrontSpotlightFormValues,
   type StorefrontTheme,
   type StorefrontThemeFormValues,
+  type StorefrontTile,
+  type StorefrontTileFormValues,
 } from '@omnivo/contracts';
-import { keepPreviousData, queryOptions } from '@tanstack/react-query';
+import { keepPreviousData, queryOptions, useQueryClient } from '@tanstack/react-query';
+import { useCallback } from 'react';
+import type { Resolver } from 'react-hook-form';
 
 import { call } from './api';
+import { useTenantId } from './workspace';
 
 // Step 26h: the reads and the form values of Shop appearance, a collection, and the text pages.
 // Its own file, like storefront.ts: only these pages load it. The keys start with
@@ -24,6 +40,24 @@ import { call } from './api';
 // ---------------------------------------------------------------------------------------------
 // Reads
 
+// The page's read in the cache, changed in place after a save so the page does not wait for a
+// second read; useStorefrontRefresh() still reads the menu again in the background. Step 29b: here,
+// not in the page, because the design cards and the tile dialog (lazy chunks of their own) use it too
+export function useAppearanceCache(): (
+  change: (current: StorefrontAppearance) => StorefrontAppearance,
+) => void {
+  const tenantId = useTenantId();
+  const queryClient = useQueryClient();
+  return useCallback(
+    (change) => {
+      queryClient.setQueryData(storefrontAppearanceQuery(tenantId).queryKey, (current) =>
+        current === undefined ? current : change(current),
+      );
+    },
+    [queryClient, tenantId],
+  );
+}
+
 export function storefrontAppearanceQuery(tenantId: string) {
   return queryOptions({
     queryKey: ['storefront', tenantId, 'appearance'],
@@ -99,6 +133,17 @@ export function themeFormValues(theme: StorefrontTheme): StorefrontThemeFormValu
 // then refuses it (an id is a uuid), and the box says "Upload a picture" (PictureField)
 const NO_PICTURE = { id: '', alt: '' };
 
+// Step 29b: a picture box that may stay empty (the hero's tile picture, a tile's picture). The box
+// registers its alt text input on `<picture>.alt`, which needs an object to write into, so the form
+// keeps NO_PICTURE while the box is empty, as a required picture does. The contract wants null for
+// "no picture": the form's resolver turns an empty box into null before the schema reads it. An
+// alt text typed with no picture is dropped with the box
+function pictureOrNull(
+  picture: { id: string; alt: string } | null | undefined,
+): { id: string; alt: string } | null {
+  return picture === undefined || picture === null || picture.id === '' ? null : picture;
+}
+
 // A new hero starts from the Figma hero's colors (they pass both checks) and empty words.
 // version null = "there is no hero yet" (decision 13)
 export function heroFormValues(hero: StorefrontHero | null): StorefrontHeroFormValues {
@@ -114,8 +159,10 @@ export function heroFormValues(hero: StorefrontHero | null): StorefrontHeroFormV
       phoneImage: NO_PICTURE,
       ...STOREFRONT_HERO_DEFAULT_COLORS,
       headlineHighlight: '',
-      highlightColor: null,
-      tileImage: null,
+      // Step 29b: the highlight's box starts with a color that keeps 3:1 on the default panel, so
+      // typing the words is enough. With no words the schema saves no color
+      highlightColor: STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+      tileImage: NO_PICTURE,
     };
   }
   return {
@@ -135,8 +182,68 @@ export function heroFormValues(hero: StorefrontHero | null): StorefrontHeroFormV
     // Step 29b: what only a tile layout shows goes back with every save, so a shop whose design
     // has no box for it (Classic) never wipes it
     headlineHighlight: hero.headlineHighlight ?? '',
-    highlightColor: hero.highlightColor,
-    tileImage: hero.tileImage === null ? null : { id: hero.tileImage.id, alt: hero.tileImage.alt },
+    highlightColor: hero.highlightColor ?? STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+    tileImage:
+      hero.tileImage === null ? NO_PICTURE : { id: hero.tileImage.id, alt: hero.tileImage.alt },
+  };
+}
+
+// What the hero's schema reads: the form's values with an empty tile picture as null
+export function heroFormInput(values: StorefrontHeroFormValues): StorefrontHeroFormValues {
+  return { ...values, tileImage: pictureOrNull(values.tileImage) };
+}
+
+const resolveHero = zodResolver(saveStorefrontHeroInputSchema, { error: contractErrorMap });
+
+// The hero form's resolver: zod's, after heroFormInput. A wrapper, not a second schema: the
+// contract stays the one place that checks a hero, and its errors keep their paths
+// (tileImage.alt), so they land on the boxes as before
+export const heroResolver: Resolver<StorefrontHeroFormValues, unknown, SaveStorefrontHeroInput> = (
+  values,
+  context,
+  options,
+) => resolveHero(heroFormInput(values), context, options);
+
+// Step 29b (tiles): a new tile starts from honey on cream (8.4:1) and empty words
+export function tileFormValues(tile: StorefrontTile | null): StorefrontTileFormValues {
+  if (tile === null) {
+    return {
+      href: '',
+      eyebrow: '',
+      headline: '',
+      ...STOREFRONT_TILE_DEFAULT_COLORS,
+      image: NO_PICTURE,
+    };
+  }
+  return {
+    href: tile.href,
+    eyebrow: tile.eyebrow ?? '',
+    headline: tile.headline,
+    backgroundColor: tile.backgroundColor,
+    textColor: tile.textColor,
+    image: tile.image === null ? NO_PICTURE : { id: tile.image.id, alt: tile.image.alt },
+  };
+}
+
+export function tileFormInput(values: StorefrontTileFormValues): StorefrontTileFormValues {
+  return { ...values, image: pictureOrNull(values.image) };
+}
+
+const resolveTile = zodResolver(createStorefrontTileInputSchema, { error: contractErrorMap });
+
+// The create schema for both: an edit adds the tile's version to the body, like a picture banner
+export const tileResolver: Resolver<
+  StorefrontTileFormValues,
+  unknown,
+  CreateStorefrontTileInput
+> = (values, context, options) => resolveTile(tileFormInput(values), context, options);
+
+// Step 29b (spotlight): the product box's "None" is '', the word's empty box is the design's own
+export function spotlightFormValues(spotlight: StorefrontSpotlight): StorefrontSpotlightFormValues {
+  return {
+    version: spotlight.version,
+    listingId: spotlight.listing?.id ?? '',
+    eyebrow: spotlight.eyebrow ?? '',
   };
 }
 
```

```diff
@@ -5,13 +5,10 @@ import {
   PaintBoardIcon,
 } from '@hugeicons/core-free-icons';
 import { HugeiconsIcon } from '@hugeicons/react';
-import { zodResolver } from '@hookform/resolvers/zod';
 import {
   CONTRAST_LARGE_TEXT,
   CONTRAST_TEXT,
-  contractErrorMap,
   routes,
-  saveStorefrontHeroInputSchema,
   type SaveStorefrontHeroInput,
   SHOP_WHITE,
   type StorefrontAppearance,
@@ -57,7 +54,12 @@ import { HeroDesktopPreview, HeroPhonePreview } from '../components/storefront-s
 import { ApiRequestError, call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
 import { type PhotoState, storefrontSetupQuery } from '../lib/storefront';
-import { heroFormValues, storefrontAppearanceQuery } from '../lib/storefront-appearance';
+import {
+  heroFormValues,
+  heroResolver,
+  storefrontAppearanceQuery,
+} from '../lib/storefront-appearance';
+import { useDesignHas } from '../lib/storefront-design';
 import { useOnline } from '../lib/use-online';
 import { useTenantId } from '../lib/workspace';
 
@@ -83,6 +85,11 @@ const FIELDS: Path<ReturnType<typeof heroFormValues>>[] = [
   'panelColor',
   'buttonColor',
   'buttonTextColor',
+  'headlineHighlight',
+  'highlightColor',
+  'tileImage',
+  'tileImage.id',
+  'tileImage.alt',
 ];
 
 const COLOR_FIELDS = [
@@ -100,6 +107,9 @@ function HeroEditor({ hero, theme }: { hero: StorefrontHero | null; theme: Store
   const refresh = useStorefrontRefresh();
   const [view, setView] = useState<'desktop' | 'phone'>('desktop');
   const [deleting, setDeleting] = useState(false);
+  // Step 29b: the words and the picture a tile layout draws (Bento's 2 × 2 hero). Classic draws
+  // neither: the card stays away, and the saved values go back with every save (heroFormValues)
+  const showTileLayout = useDesignHas('spotlight');
   const [pictures, setPictures] = useState<ReadonlyMap<string, PhotoState>>(
     () =>
       new Map(
@@ -108,6 +118,9 @@ function HeroEditor({ hero, theme }: { hero: StorefrontHero | null; theme: Store
           : [
               [hero.desktopImage.id, { status: 'ready', url: hero.desktopImage.url }],
               [hero.phoneImage.id, { status: 'ready', url: hero.phoneImage.url }],
+              ...(hero.tileImage === null
+                ? []
+                : [[hero.tileImage.id, { status: 'ready', url: hero.tileImage.url }] as const]),
             ],
       ),
   );
@@ -124,17 +137,20 @@ function HeroEditor({ hero, theme }: { hero: StorefrontHero | null; theme: Store
     setValue,
     formState: { errors, isSubmitting, isDirty },
   } = useForm({
-    resolver: zodResolver(saveStorefrontHeroInputSchema, { error: contractErrorMap }),
+    resolver: heroResolver,
     defaultValues: heroFormValues(hero),
   });
   const look = useWatch({ control });
   const desktopId = look.desktopImage?.id ?? '';
   const phoneId = look.phoneImage?.id ?? '';
+  const tileId = look.tileImage?.id ?? '';
   const urlOf = (id: string) => {
     const state = pictures.get(id);
     return state?.status === 'ready' ? state.url : null;
   };
-  const busy = [desktopId, phoneId].some((id) => id !== '' && pictures.get(id)?.status !== 'ready');
+  const busy = [desktopId, phoneId, tileId].some(
+    (id) => id !== '' && pictures.get(id)?.status !== 'ready',
+  );
   const preview = {
     headline: look.headline ?? '',
     line: look.line ?? '',
@@ -394,6 +410,71 @@ function HeroEditor({ hero, theme }: { hero: StorefrontHero | null; theme: Store
           </div>
         </Card>
 
+        {showTileLayout && (
+          <Card>
+            <CardHeader
+              title={t('storefront.appearance.hero.tileTitle')}
+              subtitle={t('storefront.appearance.hero.tileDescription')}
+            />
+            <div className="grid gap-5 p-5">
+              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-x-4">
+                <TextField
+                  label={t('storefront.appearance.hero.headlineHighlight')}
+                  optional
+                  placeholder={t('storefront.appearance.hero.headlineHighlightPlaceholder')}
+                  hint={t('storefront.appearance.hero.headlineHighlightHint')}
+                  {...register('headlineHighlight')}
+                  error={errors.headlineHighlight?.message}
+                />
+                <FormField
+                  control={control}
+                  name="highlightColor"
+                  label={t('storefront.appearance.hero.highlightColor')}
+                  hint={t('storefront.appearance.hero.highlightColorHint')}
+                >
+                  {(field) => (
+                    <ColorInput
+                      {...field}
+                      // null only for a request from before 29b; the box shows it empty
+                      value={field.value ?? ''}
+                      label={t('storefront.appearance.hero.highlightColor')}
+                    />
+                  )}
+                </FormField>
+              </div>
+              {(look.headlineHighlight ?? '') !== '' && (
+                <ContrastList
+                  lines={[
+                    {
+                      label: t('storefront.appearance.hero.contrastHighlight'),
+                      first: look.highlightColor ?? '',
+                      second: preview.panelColor,
+                      min: CONTRAST_LARGE_TEXT,
+                    },
+                  ]}
+                />
+              )}
+              <div className="max-w-sm">
+                <PictureField
+                  label={t('storefront.appearance.hero.tileImage')}
+                  hint={t('storefront.appearance.hero.tileImageHint')}
+                  aspectClass="aspect-square"
+                  value={tileId}
+                  state={pictures.get(tileId)}
+                  onPicked={(id) => {
+                    setValue('tileImage.id', id, { shouldDirty: true });
+                  }}
+                  onState={onPictureState}
+                  alt={register('tileImage.alt')}
+                  altPlaceholder={t('storefront.appearance.hero.tileAltPlaceholder')}
+                  altError={errors.tileImage?.alt?.message}
+                  idError={errors.tileImage?.id?.message ?? errors.tileImage?.message}
+                />
+              </div>
+            </div>
+          </Card>
+        )}
+
         {/* A new hero has nothing saved yet, so its buttons always show */}
         {(isDirty || hero === null) && (
           <SaveBar
```

- **An optional picture in a form.** `PictureField` registers `<name>.id` and `<name>.alt`, so the form value must
  always be an object. An empty box is `{ id: '', alt: '' }` (`NO_PICTURE`), as for the required pictures. But the
  contract wants `null` for "no tile picture", and it refuses an empty id. `heroFormInput()` turns an empty picture into
  `null`, and `heroResolver` runs it before the contract's own schema. So there is one schema (the contract's) and one
  small step in front of it. The alternative, a second form schema, would repeat every hero rule and could drift.
- **The highlight color** starts on the default (`#f2b35a`) even when the hero has no highlight. The color input always
  needs a color to show. The contract's transform drops the color again when there are no highlighted words, so the
  default never reaches the DB on its own.
- The contrast line ("Highlighted words on the panel", 3:1, large text) shows only while words are typed: with no words
  there is nothing to read.
- The card shows when the design has `spotlight`: the tile layout is the one that draws the hero as a tile beside the
  spotlight.
- The form now uses `heroResolver` in place of `zodResolver(saveStorefrontHeroInputSchema, …)`. `heroResolver` calls the
  same `zodResolver` with `contractErrorMap` inside, so the error texts are the same.

##### Shop appearance: Tiles, Spotlight and Promise cards

```diff
@@ -55,9 +55,9 @@ import {
   PageHeader,
   toast,
 } from '@omnivo/ui';
-import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
+import { useMutation, useQuery } from '@tanstack/react-query';
 import { Link, useNavigate } from '@tanstack/react-router';
-import { useCallback, useState } from 'react';
+import { lazy, Suspense, useCallback, useState } from 'react';
 import { Controller, useForm, useWatch } from 'react-hook-form';
 
 import { PlanLockedNotice } from '../components/plan-parts';
@@ -90,32 +90,23 @@ import {
   storefrontAppearanceQuery,
   storefrontPreviewListingsQuery,
   themeFormValues,
+  useAppearanceCache,
 } from '../lib/storefront-appearance';
+import { useDesignHas } from '../lib/storefront-design';
 import { useOnline } from '../lib/use-online';
 import { useTenantId } from '../lib/workspace';
 
+// Step 29b: the cards only some designs use (tiles, spotlight, a design's own options), a lazy
+// chunk of their own: a Classic shop's page never downloads them
+const DesignCards = lazy(async () => ({
+  default: (await import('../components/storefront-design-cards')).DesignCards,
+}));
+
 // Step 26h: Shop appearance (decision 2). Three cards on one page: the logo and the two colors
 // (their own form and Save, decision approved with the mockup), the hero (a picture of it and a
 // link to its own page), and the home page's blocks under the product grid. Every picture banner
 // and collection is on the home page: Add puts one at the end, Delete deletes it.
 
-// The page's read in the cache, changed in place after a save so the page does not wait for a
-// second read; useStorefrontRefresh() still reads the menu again in the background
-function useAppearanceCache(): (
-  change: (current: StorefrontAppearance) => StorefrontAppearance,
-) => void {
-  const tenantId = useTenantId();
-  const queryClient = useQueryClient();
-  return useCallback(
-    (change) => {
-      queryClient.setQueryData(storefrontAppearanceQuery(tenantId).queryKey, (current) =>
-        current === undefined ? current : change(current),
-      );
-    },
-    [queryClient, tenantId],
-  );
-}
-
 // ---------------------------------------------------------------------------------------------
 // Logo and colors
 
@@ -261,8 +252,16 @@ function ThemeCard({ theme }: { theme: StorefrontTheme }) {
 
   const onSubmit = handleSubmit(async (values: UpdateStorefrontThemeInput) => {
     try {
-      const next = await call(routes.storefrontAppearance.updateTheme, { body: values });
-      updateCache((current) => ({ ...current, theme: next }));
+      // Step 29b: the settings row's version as the page knows it now. The spotlight saves on the
+      // same version and moves it, and this form keeps the one it started with
+      const next = await call(routes.storefrontAppearance.updateTheme, {
+        body: { ...values, version: theme.version },
+      });
+      updateCache((current) => ({
+        ...current,
+        theme: next,
+        spotlight: { ...current.spotlight, version: next.version },
+      }));
       reset(themeFormValues(next));
       toast(t('storefront.appearance.theme.saved'));
       await refresh();
@@ -1002,10 +1001,22 @@ function AppearanceView({ appearance }: { appearance: StorefrontAppearance }) {
   // The banner dialog: a banner to change, 'new', or closed
   const [editing, setEditing] = useState<StorefrontBanner | 'new' | null>(null);
   const [deleting, setDeleting] = useState<Deleting | null>(null);
+  // Step 29b: the design's cards come after the hero, beside which a tile layout draws them. A
+  // design has options of its own when its settings have a key (Classic's object is empty), so the
+  // page asks the data, never the design's id
+  const showTiles = useDesignHas('tiles');
+  const showSpotlight = useDesignHas('spotlight');
+  const designCards =
+    showTiles || showSpotlight || Object.keys(appearance.designSettings.settings).length > 0;
   return (
     <>
       <ThemeCard theme={appearance.theme} />
       <HeroCard hero={appearance.hero} theme={appearance.theme} />
+      {designCards && (
+        <Suspense fallback={null}>
+          <DesignCards appearance={appearance} />
+        </Suspense>
+      )}
       <HomeCard
         blocks={appearance.blocks}
         onEditBanner={setEditing}
```

```tsx
import {
  Delete02Icon,
  Edit02Icon,
  InformationCircleIcon,
  LayoutGridIcon,
  MoreHorizontalIcon,
  PlusSignIcon,
  Store04Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  bentoSettingsSchema,
  type BentoSettings,
  contractErrorMap,
  routes,
  saveStorefrontSpotlightInputSchema,
  type SaveStorefrontSpotlightInput,
  SHOP_DESIGNS,
  SHOP_PROMISE_ICONS,
  SHOP_PROMISES_MAX,
  STOREFRONT_TILES_MAX,
  type StorefrontAppearance,
  type StorefrontDesignSettings,
  type StorefrontListingSummary,
  type StorefrontSpotlight,
  type StorefrontTile,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  Combobox,
  type ComboboxOption,
  Dialog,
  DialogClose,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Field,
  FormAlert,
  IconButton,
  SelectField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';

import { ApiRequestError, call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import { usePlanFeature } from '../lib/plan';
import { rowPath } from '../lib/products';
import {
  spotlightFormValues,
  storefrontListingSearchQuery,
  useAppearanceCache,
} from '../lib/storefront-appearance';
import { useDesignHas, useShopDesign } from '../lib/storefront-design';
import { useDebounced } from '../lib/use-debounced';
import { useTenantId } from '../lib/workspace';
import { DocumentNotice } from './document-notice';
import { PROMISE_ICON_GLYPHS } from './storefront-design-parts';
import { ListingStatusPill, useShopMoney, useStorefrontRefresh } from './storefront-parts';

// Step 29b (8.5, 8.6, 8.8): the Shop appearance cards only some designs use: the tiles, the
// spotlight and the design's own options (Bento's promise cards). A lazy chunk of its own: the page
// loads it only when the shop's design shows one of them, so a Classic shop's staff never download
// a line of it.

// ---------------------------------------------------------------------------------------------
// Tiles

// The tile dialog is a lazy chunk of its own: its link picker, picture box and color boxes would
// push this chunk over its budget, and most visits never open it
const TileDialog = lazy(async () => ({
  default: (await import('./storefront-tile-dialog')).TileDialog,
}));

function DeleteTileDialog({ tile, onDone }: { tile: StorefrontTile; onDone: () => void }) {
  const { t } = useLocale();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const remove = useMutation({
    mutationFn: () =>
      call(routes.storefrontAppearance.deleteTile, {
        params: { id: tile.id },
        query: { version: tile.version },
      }),
    onSuccess: async () => {
      updateCache((current) => ({
        ...current,
        tiles: current.tiles.filter((item) => item.id !== tile.id),
      }));
      toast(t('storefront.appearance.tiles.deleted', { headline: tile.headline }));
      await refresh();
      onDone();
    },
  });
  return (
    <DialogContent
      title={t('storefront.appearance.tiles.confirmDelete', { headline: tile.headline })}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate();
            }}
          >
            {t('storefront.appearance.tiles.delete')}
          </Button>
        </>
      }
    >
      {remove.error && (
        <FormAlert
          message={remove.error instanceof ApiRequestError ? remove.error.code : 'unknown_error'}
        />
      )}
      <p className="text-body-sm text-ink-2">{t('storefront.appearance.tiles.deleteBody')}</p>
    </DialogContent>
  );
}

function TilesCard({ tiles, shown }: { tiles: readonly StorefrontTile[]; shown: number }) {
  const { t, format } = useLocale();
  const planOn = usePlanFeature('feature.storefront');
  // The dialog: a tile to change, 'new', or closed; and the tile waiting for "Delete?"
  const [editing, setEditing] = useState<StorefrontTile | 'new' | null>(null);
  const [deleting, setDeleting] = useState<StorefrontTile | null>(null);
  const full = tiles.length >= STOREFRONT_TILES_MAX;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 pr-5">
        <CardHeader
          title={t('storefront.appearance.tiles.title')}
          subtitle={t('storefront.appearance.tiles.description')}
        />
        <span className="mt-[21px] shrink-0 text-caption font-normal text-ink-3 tabular-nums">
          {t('storefront.appearance.tiles.count', {
            count: format.number(tiles.length),
            max: format.number(STOREFRONT_TILES_MAX),
          })}
        </span>
      </div>
      <div className="grid gap-4 p-5">
        {/* A shop keeps four, a design draws its first few (SHOP_DESIGNS[id].limits.tiles) */}
        <p className="flex items-center gap-2 text-caption font-normal text-ink-3">
          <HugeiconsIcon icon={InformationCircleIcon} size={14} strokeWidth={1.5} />
          {t('storefront.appearance.tiles.shownRule', {
            count: shown,
            formatted: format.number(shown),
          })}
        </p>
        {tiles.length === 0 ? (
          <EmptyState
            icon={LayoutGridIcon}
            title={t('storefront.appearance.tiles.emptyTitle')}
            description={t('storefront.appearance.tiles.emptyBody')}
          />
        ) : (
          <ol className="rounded-control border border-line">
            {tiles.map((tile, index) => (
              <li
                key={tile.id}
                className="flex min-h-16 items-center gap-3 border-t border-line py-2.5 pr-2.5 pl-3 first:border-t-0"
              >
                {/* The tile drawn small: its color, which no token can name, and its picture */}
                <span
                  aria-hidden="true"
                  className="size-10 shrink-0 overflow-hidden rounded-md border border-line max-sm:hidden"
                  style={{ background: tile.backgroundColor }}
                >
                  {tile.image !== null && (
                    <img src={tile.image.url} alt="" className="size-full object-contain" />
                  )}
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(tile);
                    }}
                    className="truncate text-left text-body-sm font-medium text-ink underline-offset-3 hover:underline"
                  >
                    {tile.headline}
                  </button>
                  <span className="truncate text-caption font-normal text-ink-3">
                    {index < shown
                      ? t('storefront.appearance.tiles.shownLine', { href: tile.href })
                      : t('storefront.appearance.tiles.hiddenLine')}
                  </span>
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton
                      icon={MoreHorizontalIcon}
                      label={t('storefront.appearance.tiles.actions', {
                        headline: tile.headline,
                      })}
                    />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      icon={Edit02Icon}
                      onSelect={() => {
                        setEditing(tile);
                      }}
                    >
                      {t('storefront.appearance.home.edit')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      icon={Delete02Icon}
                      onSelect={() => {
                        setDeleting(tile);
                      }}
                    >
                      {t('storefront.appearance.home.delete')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ol>
        )}
        {/* Like a picture banner: a new tile is closed without the shop in the plan (createTile
            is gated), the ones there are still changed and deleted */}
        {planOn && (
          <div className="grid gap-2">
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={full}
                onClick={() => {
                  setEditing('new');
                }}
              >
                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
                {t('storefront.appearance.tiles.add')}
              </Button>
            </div>
            {full && (
              <p className="text-label text-ink-3">
                {t('storefront.appearance.tiles.full', {
                  max: format.number(STOREFRONT_TILES_MAX),
                })}
              </p>
            )}
          </div>
        )}
      </div>
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {editing !== null && (
          <Suspense fallback={null}>
            <TileDialog
              key={editing === 'new' ? 'new' : editing.id}
              tile={editing === 'new' ? null : editing}
              onDone={() => {
                setEditing(null);
              }}
              onDelete={(tile) => {
                setEditing(null);
                setDeleting(tile);
              }}
            />
          </Suspense>
        )}
      </Dialog>
      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        {deleting !== null && (
          <DeleteTileDialog
            tile={deleting}
            onDone={() => {
              setDeleting(null);
            }}
          />
        )}
      </Dialog>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The spotlight

const SPOTLIGHT_FORM = 'storefront-spotlight';

function SpotlightCard({ spotlight }: { spotlight: StorefrontSpotlight }) {
  const { t } = useLocale();
  const tenantId = useTenantId();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const money = useShopMoney();
  const [search, setSearch] = useState('');
  const settled = useDebounced(search.trim(), 250);
  const matches = useQuery(storefrontListingSearchQuery(tenantId, settled));
  // The listings the box can name: the saved one and every one picked since
  const [known, setKnown] = useState<ReadonlyMap<string, StorefrontListingSummary>>(
    () => new Map(spotlight.listing === null ? [] : [[spotlight.listing.id, spotlight.listing]]),
  );

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(saveStorefrontSpotlightInputSchema, { error: contractErrorMap }),
    defaultValues: spotlightFormValues(spotlight),
  });
  const listingId = useWatch({ control, name: 'listingId' }) ?? '';
  const chosen = listingId === '' ? null : (known.get(listingId) ?? null);
  const options = useMemo<ComboboxOption[]>(
    () =>
      (matches.data ?? []).map((listing) => ({
        value: listing.id,
        label: listing.name,
        detail: [
          listing.sku,
          listing.price === null ? null : money(listing.price),
          listing.status === 'draft' ? t('storefront.statuses.draft') : null,
        ]
          .filter((part) => part !== null)
          .join(' · '),
      })),
    [matches.data, money, t],
  );

  const onSubmit = handleSubmit(async (values: SaveStorefrontSpotlightInput) => {
    try {
      const next = await call(routes.storefrontAppearance.saveSpotlight, {
        body: {
          // The settings row's version as the page knows it now, not the one the form started
          // with: the logo and the colors save on the same version and move it
          version: spotlight.version,
          listingId: values.listingId ?? '',
          eyebrow: values.eyebrow ?? '',
        },
      });
      updateCache((current) => ({
        ...current,
        spotlight: next,
        theme: { ...current.theme, version: next.version },
      }));
      reset(spotlightFormValues(next));
      toast(t('storefront.appearance.spotlight.saved'));
      await refresh();
    } catch (error) {
      applyApiError(error, ['listingId', 'eyebrow'], setError);
    }
  });

  return (
    <Card>
      <CardHeader
        title={t('storefront.appearance.spotlight.title')}
        subtitle={t('storefront.appearance.spotlight.description')}
      />
      <form id={SPOTLIGHT_FORM} noValidate onSubmit={(event) => void onSubmit(event)}>
        <div className="grid gap-[18px] p-5">
          {errors.root?.server?.message !== undefined && (
            <FormAlert message={errors.root.server.message} />
          )}
          <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-[minmax(0,1fr)_240px] sm:gap-x-4">
            <Controller
              control={control}
              name="listingId"
              render={({ field, fieldState }) => (
                <Field
                  id="spotlight-listing"
                  label={t('storefront.appearance.spotlight.product')}
                  optional
                  hint={t('storefront.appearance.spotlight.productHint')}
                  error={fieldState.error?.message}
                >
                  <Combobox
                    id="spotlight-listing"
                    value={field.value ?? ''}
                    selectedLabel={chosen?.name ?? null}
                    options={options}
                    search={search}
                    onSearchChange={setSearch}
                    onChange={(value) => {
                      const listing = matches.data?.find((item) => item.id === value);
                      if (listing !== undefined) {
                        setKnown((current) => new Map(current).set(listing.id, listing));
                      }
                      field.onChange(value);
                    }}
                    loading={matches.isFetching}
                    icon={Store04Icon}
                    placeholder={t('storefront.appearance.spotlight.productPlaceholder')}
                    searchPlaceholder={t('storefront.collection.searchLabel')}
                    emptyText={t('storefront.appearance.spotlight.noMatch')}
                  />
                </Field>
              )}
            />
            <TextField
              label={t('storefront.appearance.spotlight.eyebrow')}
              optional
              placeholder={t('storefront.appearance.spotlight.eyebrowPlaceholder')}
              hint={t('storefront.appearance.spotlight.eyebrowHint')}
              {...register('eyebrow')}
              error={errors.eyebrow?.message}
            />
          </div>
          {chosen !== null && (
            <div className="flex flex-wrap items-center gap-3">
              <ListingStatusPill status={chosen.status} />
              <Controller
                control={control}
                name="listingId"
                render={({ field }) => (
                  <button
                    type="button"
                    onClick={() => {
                      field.onChange('');
                    }}
                    className="text-body-sm font-medium text-brand underline-offset-3 hover:underline"
                  >
                    {t('storefront.appearance.spotlight.clear')}
                  </button>
                )}
              />
            </div>
          )}
          {chosen?.status === 'draft' && (
            <DocumentNotice tone="neutral">
              {t('storefront.appearance.spotlight.draftNotice', { name: chosen.name })}
            </DocumentNotice>
          )}
        </div>
        {/* Its own footer, like Logo and colors: the card saves apart from the rest */}
        {isDirty && (
          <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-5 py-4">
            <Button
              variant="secondary"
              onClick={() => {
                reset();
              }}
            >
              {t('storefront.discard')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// A design's own options

const PROMISES_FORM = 'storefront-promises';

// Bento's four cards above its footer (8.8). No card = the shop's own facts, so the card says
// what shows until one is typed
function PromisesCard({
  settings,
}: {
  settings: Extract<StorefrontDesignSettings, { design: 'bento' }>;
}) {
  const { t, format } = useLocale();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(bentoSettingsSchema, { error: contractErrorMap }),
    defaultValues: settings.settings,
  });
  const cards = useFieldArray({ control, name: 'promises' });

  const onSubmit = handleSubmit(async (values: BentoSettings) => {
    try {
      const next = await call(routes.storefrontAppearance.saveDesignSettings, {
        // version null makes the shop's row for this design (its first save)
        body: { design: 'bento', version: settings.version, settings: values },
      });
      updateCache((current) => ({ ...current, designSettings: next }));
      // The answer is this design's (the request named it); the union says so only after a check
      if (next.design === 'bento') reset(next.settings);
      toast(t('storefront.appearance.promises.saved'));
      await refresh();
    } catch (error) {
      // The resolver checked every box with the route's own schema, so what the API can still
      // refuse names no box (version_conflict, storefront_not_set_up): it goes to the top
      applyApiError(error, [], setError);
    }
  });

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 pr-5">
        <CardHeader
          title={t('storefront.appearance.promises.title')}
          subtitle={t('storefront.appearance.promises.description')}
        />
        <span className="mt-[21px] shrink-0 text-caption font-normal text-ink-3 tabular-nums">
          {t('storefront.appearance.promises.count', {
            count: format.number(cards.fields.length),
            max: format.number(SHOP_PROMISES_MAX),
          })}
        </span>
      </div>
      <form id={PROMISES_FORM} noValidate onSubmit={(event) => void onSubmit(event)}>
        <div className="grid gap-4 p-5">
          {errors.root?.server?.message !== undefined && (
            <FormAlert message={errors.root.server.message} />
          )}
          {cards.fields.length === 0 && (
            <DocumentNotice tone="neutral">
              {t('storefront.appearance.promises.none')}
            </DocumentNotice>
          )}
          {cards.fields.map((card, index) => {
            // watch() of an array row may be undefined for a moment after a remove; the row's own
            // field value is the fallback
            const icon = watch(rowPath('promises', index, 'icon')) ?? card.icon;
            const number = format.number(index + 1);
            return (
              <div
                key={card.id}
                role="group"
                aria-label={t('storefront.appearance.promises.card', { number })}
                className="grid gap-4 rounded-control border border-line p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-label font-medium text-ink-2">
                    {t('storefront.appearance.promises.card', { number })}
                  </span>
                  <IconButton
                    icon={Delete02Icon}
                    label={t('storefront.appearance.promises.remove', { number })}
                    onClick={() => {
                      cards.remove(index);
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-x-4">
                  <SelectField
                    label={t('storefront.appearance.promises.icon')}
                    icon={PROMISE_ICON_GLYPHS[icon]}
                    options={SHOP_PROMISE_ICONS.map((key) => ({
                      value: key,
                      label: t(`storefront.appearance.promises.icons.${key}`),
                    }))}
                    {...register(rowPath('promises', index, 'icon'))}
                    error={errors.promises?.[index]?.icon?.message}
                  />
                  <TextField
                    label={t('storefront.appearance.promises.cardTitle')}
                    placeholder={t('storefront.appearance.promises.cardTitlePlaceholder')}
                    {...register(rowPath('promises', index, 'title'))}
                    error={errors.promises?.[index]?.title?.message}
                  />
                </div>
                <TextField
                  label={t('storefront.appearance.promises.line')}
                  optional
                  placeholder={t('storefront.appearance.promises.linePlaceholder')}
                  {...register(rowPath('promises', index, 'line'))}
                  error={errors.promises?.[index]?.line?.message}
                />
              </div>
            );
          })}
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={cards.fields.length >= SHOP_PROMISES_MAX}
              onClick={() => {
                cards.append({ icon: 'delivery', title: '', line: '' });
              }}
            >
              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
              {t('storefront.appearance.promises.add')}
            </Button>
          </div>
        </div>
        {isDirty && (
          <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-5 py-4">
            <Button
              variant="secondary"
              onClick={() => {
                reset();
              }}
            >
              {t('storefront.discard')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

// One card per design with options of its own; a design with none (Classic) has no card. A switch
// on the answer's design, like the shop's dispatchers: each member has its own settings type, and
// a design added to the union without a case here fails the type check
function DesignSettingsCard({ settings }: { settings: StorefrontDesignSettings }) {
  switch (settings.design) {
    case 'classic':
      return null;
    case 'bento':
      // key: a save in another tab (a new version) starts the form again from it
      return <PromisesCard key={settings.version ?? 'new'} settings={settings} />;
  }
}

// ---------------------------------------------------------------------------------------------
// The chunk's one export

export function DesignCards({ appearance }: { appearance: StorefrontAppearance }) {
  const design = useShopDesign();
  const showTiles = useDesignHas('tiles');
  const showSpotlight = useDesignHas('spotlight');
  return (
    <>
      {showTiles && design !== null && (
        <TilesCard tiles={appearance.tiles} shown={SHOP_DESIGNS[design].limits.tiles} />
      )}
      {showSpotlight && (
        <SpotlightCard
          key={`${appearance.spotlight.listing?.id ?? 'none'}-${appearance.spotlight.eyebrow ?? ''}`}
          spotlight={appearance.spotlight}
        />
      )}
      <DesignSettingsCard settings={appearance.designSettings} />
    </>
  );
}
```

```tsx
import { Delete02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  CONTRAST_TEXT,
  type CreateStorefrontTileInput,
  routes,
  type StorefrontTile,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  DialogClose,
  DialogContent,
  FormAlert,
  FormField,
  TextField,
  toast,
} from '@omnivo/ui';
import { useCallback, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';

import { call } from '../lib/api';
import { applyApiError } from '../lib/field-errors';
import type { PhotoState } from '../lib/storefront';
import { tileFormValues, tileResolver, useAppearanceCache } from '../lib/storefront-appearance';
import { ColorInput, ContrastList } from './storefront-color';
import { LinkPicker } from './storefront-link';
import { useStorefrontRefresh } from './storefront-parts';
import { PictureField } from './storefront-picture';

// Step 29b (8.5): add or change a tile, in the Tiles card's dialog (storefront-design-cards.tsx).
// A lazy chunk of its own, loaded when Add tile or Edit is clicked: the link picker, the picture box
// and the color boxes are most of its weight, and the card's own chunk stays inside its budget.

const TILE_FORM = 'storefront-tile';

export function TileDialog({
  tile,
  onDone,
  onDelete,
}: {
  // null = a new tile
  tile: StorefrontTile | null;
  onDone: () => void;
  onDelete: (tile: StorefrontTile) => void;
}) {
  const { t } = useLocale();
  const refresh = useStorefrontRefresh();
  const updateCache = useAppearanceCache();
  const [pictures, setPictures] = useState<ReadonlyMap<string, PhotoState>>(
    () =>
      new Map(
        tile?.image ? [[tile.image.id, { status: 'ready', url: tile.image.url } as const]] : [],
      ),
  );
  const onPictureState = useCallback((id: string, next: PhotoState) => {
    setPictures((current) => new Map(current).set(id, next));
  }, []);

  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: tileResolver, defaultValues: tileFormValues(tile) });
  const [imageId, backgroundColor, textColor] = useWatch({
    control,
    name: ['image.id', 'backgroundColor', 'textColor'],
  });
  const pictureId = imageId;
  // Save waits for the picture's job, like a picture banner's
  const busy = pictureId !== '' && pictures.get(pictureId)?.status !== 'ready';

  const onSubmit = handleSubmit(async (values: CreateStorefrontTileInput) => {
    // The schema turned an empty eyebrow into null; the body is its input, which takes ''
    const body = { ...values, eyebrow: values.eyebrow ?? '' };
    try {
      if (tile === null) {
        const next = await call(routes.storefrontAppearance.createTile, { body });
        updateCache((current) => ({ ...current, tiles: [...current.tiles, next] }));
        toast(t('storefront.appearance.tiles.added'));
      } else {
        const next = await call(routes.storefrontAppearance.updateTile, {
          params: { id: tile.id },
          body: { ...body, version: tile.version },
        });
        updateCache((current) => ({
          ...current,
          tiles: current.tiles.map((item) => (item.id === next.id ? next : item)),
        }));
        toast(t('storefront.appearance.tiles.saved'));
      }
      await refresh();
      onDone();
    } catch (error) {
      applyApiError(
        error,
        [
          'href',
          'eyebrow',
          'headline',
          'backgroundColor',
          'textColor',
          'image',
          'image.id',
          'image.alt',
        ],
        setError,
      );
    }
  });

  return (
    <DialogContent
      className="sm:max-w-140"
      title={
        tile === null
          ? t('storefront.appearance.tiles.newTitle')
          : t('storefront.appearance.tiles.editTitle', { headline: tile.headline })
      }
      description={t('storefront.appearance.tiles.dialogDescription')}
      footer={
        <>
          {tile !== null && (
            <Button
              variant="secondary"
              className="sm:mr-auto"
              onClick={() => {
                onDelete(tile);
              }}
            >
              <HugeiconsIcon icon={Delete02Icon} size={17} strokeWidth={1.5} />
              {t('storefront.appearance.tiles.delete')}
            </Button>
          )}
          <DialogClose asChild>
            <Button variant="secondary">{t('common.cancel')}</Button>
          </DialogClose>
          <Button type="submit" form={TILE_FORM} disabled={isSubmitting || busy}>
            {isSubmitting
              ? t('common.saving')
              : tile === null
                ? t('storefront.appearance.tiles.submit')
                : t('common.save')}
          </Button>
        </>
      }
    >
      <form
        id={TILE_FORM}
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-[18px]"
      >
        {errors.root?.server?.message !== undefined && (
          <FormAlert message={errors.root.server.message} />
        )}
        <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 sm:gap-x-4">
          <TextField
            label={t('storefront.appearance.tiles.eyebrow')}
            optional
            placeholder={t('storefront.appearance.tiles.eyebrowPlaceholder')}
            {...register('eyebrow')}
            error={errors.eyebrow?.message}
          />
          <TextField
            label={t('storefront.appearance.tiles.headline')}
            placeholder={t('storefront.appearance.tiles.headlinePlaceholder')}
            {...register('headline')}
            error={errors.headline?.message}
          />
          {(['backgroundColor', 'textColor'] as const).map((name) => (
            <FormField
              key={name}
              control={control}
              name={name}
              label={t(`storefront.appearance.tiles.${name}`)}
            >
              {(field) => (
                <ColorInput {...field} label={t(`storefront.appearance.tiles.${name}`)} />
              )}
            </FormField>
          ))}
        </div>
        <ContrastList
          lines={[
            {
              label: t('storefront.appearance.tiles.contrast'),
              first: backgroundColor,
              second: textColor,
              // The eyebrow is small text, so the pair keeps 4.5:1 (the contract's check)
              min: CONTRAST_TEXT,
            },
          ]}
        />
        <PictureField
          label={t('storefront.appearance.tiles.image')}
          hint={t('storefront.appearance.tiles.imageHint')}
          aspectClass="aspect-square"
          value={pictureId}
          state={pictures.get(pictureId)}
          onPicked={(id) => {
            setValue('image.id', id, { shouldDirty: true });
          }}
          onState={onPictureState}
          alt={register('image.alt')}
          altPlaceholder={t('storefront.appearance.tiles.altPlaceholder')}
          altError={errors.image?.alt?.message}
          idError={errors.image?.id?.message ?? errors.image?.message}
        />
        <Controller
          control={control}
          name="href"
          render={({ field, fieldState }) => (
            <LinkPicker
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
              ref={field.ref}
            />
          )}
        />
      </form>
    </DialogContent>
  );
}
```

- **Two lazy chunks.** The three cards are one file, loaded with `React.lazy` only when the page needs one of them:
  when the design has `tiles` or `spotlight`, or when the design's settings object has keys (Classic's has none). A
  Classic shop never downloads this code, and the Appearance page's own chunk stays inside its budget (164.5 KB of
  165 KB gz: it is at the limit now, so the next thing on this page must be lazy too).
- The tile dialog is a second lazy chunk, loaded when Add tile or Edit is clicked. The bundle check counts a lazy
  chunk with everything it imports, and with the dialog's link picker, picture box and color boxes inside, the cards'
  chunk was 170.6 KB gz, over the 165 KB budget. Split, the cards are 160.5 KB and the dialog 139.0 KB. Splitting comes
  before raising the budget: each raise in `check-bundle-size.ts` is the owner's choice.
- `useAppearanceCache()` moved from the page into `lib/storefront-appearance.ts`. The page, the cards and the dialog
  all use it, and a lazy chunk can't import it from another lazy chunk without loading that chunk too.
- **The design settings card is chosen by the data, not by a design id.** `DesignSettingsCard` switches on
  `settings.design`, the answer's discriminant. The switch is exhaustive: a third design with settings fails the type
  check until it gets its card. `key={settings.version ?? 'new'}` makes a fresh form after each save, so the form's
  defaults are always the saved values.
- **Tiles card:**
  - "1 of 4 tiles": the API keeps up to 4. The line under the title says how many the design draws
    (`SHOP_DESIGNS[design].limits.tiles`, 2 for Bento). Each row says "In the shop" or "Not shown: this design draws
    fewer tiles", so a third tile is never a surprise.
  - Tiles have no Move up or Move down: the API orders them by `created_at, id` (29b.3). A `position` column can come
    later if a client asks.
  - "Add tile" shows only with the `feature.storefront` plan flag, like the API's gate on `createTile`. At 4 it is
    disabled, with the line that says why.
  - The tile dialog uses `tileResolver`, the same empty-picture step as the hero. The eyebrow goes as `''` when empty:
    the contract's input takes `''` and turns it into `null`.
- **Spotlight card:**
  - The product box is the server-searched `Combobox`, like the collection page's. `known` keeps the summary of a
    product picked from a search, so its name and status pill still show after the search box is cleared.
  - It has its own footer (Discard, Save changes) that shows only with changes, like Logo and colors: the card saves
    apart from the rest of the page.
  - **The shared version.** The spotlight is two columns of the settings row, so it takes the same version as the logo
    and the colors. Each save sends the version it has now and, after the save, writes the new version into the cached
    answer for the other card too. Without that, saving the spotlight and then the colors would answer
    `version_conflict` for no reason. The theme card's save changed the same way (it sends `theme.version` from the
    cache, not the version the form started with). The Bento e2e test saves the spotlight and then the colors.
  - A draft product gets a neutral notice: the shop shows its own pick until the product is in the shop (the public
    API reads only shown listings).
- **Promise cards (Bento's design settings):**
  - A `useFieldArray` of up to `SHOP_PROMISES_MAX` (4) cards: icon, title and the line under it. `SHOP_PROMISES_MAX` is
    new in the contracts, and `bentoSettingsSchema` uses it, so the button's limit and the schema's limit are one
    number.
  - The first save sends `version: null` (no row yet), and the answer's version is used from then on. Two tabs that
    both make the first save: the second one gets `version_conflict`.
  - Errors from the API go to the top of the card (`applyApiError(error, [], setError)`): the API names array paths
    (`settings.promises.0.title`), which are not the form's own paths, and the form checks every box with the same
    schema before it sends.
  - The icon select reads `watch(rowPath(...)) ?? card.icon`: just after a remove, `watch()` of a row can be
    `undefined` for one render. `rowPath()` is the app's typed path helper (`lib/products.ts`); a template string with
    a number fails lint (`restrict-template-expressions`).

##### The contracts and the words

```diff
@@ -102,6 +102,8 @@ export const SHOP_PROMISE_ICONS = [
   'support',
 ] as const;
 export type ShopPromiseIcon = (typeof SHOP_PROMISE_ICONS)[number];
+// Step 29b.5b: the most promise cards Bento draws, for the schema and the ERP's "Add card"
+export const SHOP_PROMISES_MAX = 4;
 
 // Classic has no options of its own. An object (not "no schema"), so every design is read the same
 // way, and z.object strips any key a newer version may have written
@@ -118,7 +120,7 @@ export const bentoSettingsSchema = z.object({
         line: z.string().trim().max(90),
       }),
     )
-    .max(4)
+    .max(SHOP_PROMISES_MAX)
     .default([]),
 });
 
```

```diff
@@ -6003,6 +6003,56 @@ export const en = {
       emptyBody:
         'Add the groups shoppers look for, like Skin care, Baby care and Diabetic corner, then put listings in them.',
       loadFailed: "Couldn't load the shop categories. Refresh the page to try again.",
+      // Step 29b: the boxes only some designs show (alt_names, category_icons)
+      altName: 'Second name',
+      altNamePlaceholder: 'ত্বকের যত্ন',
+      altNameHint: 'Shown after the name, for example in Bangla.',
+      icon: 'Icon',
+      iconNone: 'No icon',
+      iconHint: 'Beside the name in the shop’s category row.',
+      tint: 'Color',
+      // No tint: the shop gives one by the category's place in the menu
+      tintAuto: 'By its place in the menu',
+      tintHint: 'The soft color behind the icon and the product photos.',
+      icons: {
+        honey: 'Honey',
+        oil: 'Oil',
+        rice: 'Rice',
+        spice: 'Spices',
+        tea: 'Tea',
+        nut: 'Nuts',
+        fruit: 'Fruit',
+        milk: 'Milk',
+        bakery: 'Bakery',
+        meat: 'Meat',
+        fish: 'Fish',
+        baby: 'Baby care',
+        beauty: 'Beauty',
+        medicine: 'Medicine',
+        cleaning: 'Cleaning',
+        phone: 'Phones',
+        clothes: 'Clothes',
+        shoes: 'Shoes',
+        books: 'Books',
+        toys: 'Toys',
+        gifts: 'Gifts',
+        leaf: 'Leaf',
+        jar: 'Jar',
+        bottle: 'Bottle',
+        sack: 'Sack',
+        all: 'All products',
+      },
+      tints: {
+        green: 'Green',
+        honey: 'Honey',
+        amber: 'Amber',
+        clay: 'Clay',
+        olive: 'Olive',
+        date: 'Date',
+        spice: 'Spice',
+        mint: 'Mint',
+        walnut: 'Walnut',
+      },
     },
     catalog: {
       title: 'Catalog',
@@ -6098,6 +6148,10 @@ export const en = {
       packSize: 'Pack size',
       packSizePlaceholder: '150 ml',
       packSizeHint: 'Under the name on the shop’s card.',
+      // Step 29b: only for a design that draws it (alt_names)
+      altName: 'Second name',
+      altNamePlaceholder: 'নিম ফেস ওয়াশ',
+      altNameHint: 'Shown under the name, for example in Bangla.',
       category: 'Shop category',
       badges: 'Badges',
       badgesHint: 'On the photo’s corner in the shop.',
@@ -6255,6 +6309,19 @@ export const en = {
         confirmDelete: 'Delete the hero banner?',
         deleteBody: 'The home page then starts with its products. You can add a new one later.',
         deleted: 'Hero banner deleted',
+        // Step 29b: what a tile layout draws (the spotlight feature), on its own card
+        tileTitle: 'Tile layout',
+        tileDescription: 'This design draws the hero as a large square tile beside the others',
+        headlineHighlight: 'Highlighted words',
+        headlineHighlightPlaceholder: 'cash-back',
+        headlineHighlightHint: 'Words from the headline, typed exactly as there, drawn in a color.',
+        highlightColor: 'Highlight color',
+        highlightColorHint: 'Used only while there are highlighted words.',
+        contrastHighlight: 'Highlighted words on the panel',
+        tileImage: 'Tile picture',
+        tileImageHint:
+          'A square picture in the tile, about 1,000 × 1,000 pixels. Without one the tile has words only.',
+        tileAltPlaceholder: 'A jar of honey on a wooden table',
       },
       // The blocks under the product grid (decision 2: every banner and collection is on it)
       home: {
@@ -6305,6 +6372,82 @@ export const en = {
         // A banner's name in the list and in labels: the words of its computer picture
         name: 'Picture banner: {{alt}}',
       },
+      // Step 29b (tiles): small blocks some designs draw beside the hero
+      tiles: {
+        title: 'Tiles',
+        description: 'Small blocks beside the hero banner: words on a color, a picture, a link',
+        count: '{{count}} of {{max}} tiles',
+        // count = how many the design draws (SHOP_DESIGNS[id].limits.tiles)
+        shownRule_one: 'This design shows the first tile. The others wait.',
+        shownRule_other: 'This design shows the first {{formatted}} tiles. The others wait.',
+        emptyTitle: 'No tiles yet',
+        emptyBody: 'Add one for a week’s offer, like Honey week, or a group like Organic staples.',
+        shownLine: 'In the shop · Goes to {{href}}',
+        hiddenLine: 'Not shown: this design draws fewer tiles',
+        actions: 'Actions for {{headline}}',
+        add: 'Add tile',
+        full: 'The shop has {{max}} tiles, the most it can keep. Delete one to add another.',
+        newTitle: 'Add a tile',
+        editTitle: 'Edit {{headline}}',
+        dialogDescription: 'Short words on a color, with an optional picture, beside the hero.',
+        eyebrow: 'Small word above',
+        eyebrowPlaceholder: 'This week',
+        headline: 'Headline',
+        headlinePlaceholder: 'Honey week',
+        backgroundColor: 'Tile color',
+        textColor: 'Words color',
+        contrast: 'Words on the tile',
+        image: 'Picture (optional)',
+        imageHint: 'A square picture with a plain background, about 800 × 800 pixels.',
+        altPlaceholder: 'Jars of mustard flower honey',
+        submit: 'Add tile',
+        added: 'Tile added',
+        saved: 'Tile saved',
+        delete: 'Delete tile',
+        confirmDelete: 'Delete {{headline}}?',
+        deleteBody: 'It leaves the shop, with its picture and link.',
+        deleted: '{{headline}} deleted',
+      },
+      // Step 29b (spotlight): one listing some designs show large on the home page
+      spotlight: {
+        title: 'Spotlight',
+        description: 'One product shown large beside the hero banner',
+        product: 'Product',
+        productHint: 'Empty: the first product of the first collection.',
+        productPlaceholder: 'Pick a product',
+        noMatch: 'No listing matches.',
+        eyebrow: 'Word above it',
+        eyebrowPlaceholder: 'Best seller',
+        eyebrowHint: 'Empty: “Best seller”.',
+        clear: 'Remove the product',
+        draftNotice: '{{name}} is a draft, so the shop shows its own pick until it is in the shop.',
+        saved: 'Spotlight saved',
+      },
+      // Step 29b (8.8): Bento's own options, the cards above its footer
+      promises: {
+        title: 'Promise cards',
+        description: 'Up to four short promises above the shop’s footer',
+        count: '{{count}} of {{max}} cards',
+        none: 'No cards yet, so the shop shows its own facts: where it delivers, free delivery, how to pay and order tracking.',
+        // number in the page's language
+        card: 'Card {{number}}',
+        remove: 'Remove card {{number}}',
+        icon: 'Icon',
+        icons: {
+          origin: 'Where it comes from',
+          delivery: 'Delivery',
+          payment: 'Payment',
+          returns: 'Returns',
+          quality: 'Quality',
+          support: 'Help',
+        },
+        cardTitle: 'Title',
+        cardTitlePlaceholder: 'Straight from the farm',
+        line: 'Line under it',
+        linePlaceholder: 'Honey from our own hives in Sundarbans',
+        add: 'Add card',
+        saved: 'Promise cards saved',
+      },
     },
     // Step 26h: a collection's page (/storefront/collections/$id, and .../new)
     collection: {
@@ -6314,6 +6457,10 @@ export const en = {
       title: 'Title',
       titlePlaceholder: 'Hot & Trending Right Now',
       fire: 'Show a flame after the title',
+      // Step 29b: only for a design that draws it (collection_subtitles)
+      subtitle: 'Subtitle',
+      subtitlePlaceholder: 'Most loved this week',
+      subtitleHint: 'A short line beside the title.',
       products: 'Products',
       // max = STOREFRONT_COLLECTION_ITEMS_MAX
       productsHint: 'Up to {{max}}, in the order the row shows them.',
```

```diff
@@ -5543,6 +5543,54 @@ export const bn: Messages = {
       emptyBody:
         'ক্রেতারা যে দলগুলো খোঁজেন সেগুলো যোগ করুন, যেমন ত্বকের যত্ন, শিশুর যত্ন, ডায়াবেটিক কর্নার, তারপর তাতে লিস্টিং রাখুন।',
       loadFailed: 'শপের ক্যাটাগরি আনা যায়নি। পেজটা রিফ্রেশ করে আবার চেষ্টা করুন।',
+      altName: 'দ্বিতীয় নাম',
+      altNamePlaceholder: 'ত্বকের যত্ন',
+      altNameHint: 'নামের পরে দেখায়, যেমন বাংলায়।',
+      icon: 'আইকন',
+      iconNone: 'কোনো আইকন নেই',
+      iconHint: 'শপের ক্যাটাগরির সারিতে নামের পাশে।',
+      tint: 'রং',
+      tintAuto: 'মেনুতে এর জায়গা অনুযায়ী',
+      tintHint: 'আইকন আর প্রোডাক্টের ছবির পেছনের হালকা রং।',
+      icons: {
+        honey: 'মধু',
+        oil: 'তেল',
+        rice: 'চাল',
+        spice: 'মসলা',
+        tea: 'চা',
+        nut: 'বাদাম',
+        fruit: 'ফল',
+        milk: 'দুধ',
+        bakery: 'বেকারি',
+        meat: 'মাংস',
+        fish: 'মাছ',
+        baby: 'শিশুর যত্ন',
+        beauty: 'রূপচর্চা',
+        medicine: 'ওষুধ',
+        cleaning: 'পরিষ্কার',
+        phone: 'ফোন',
+        clothes: 'কাপড়',
+        shoes: 'জুতা',
+        books: 'বই',
+        toys: 'খেলনা',
+        gifts: 'উপহার',
+        leaf: 'পাতা',
+        jar: 'বয়াম',
+        bottle: 'বোতল',
+        sack: 'বস্তা',
+        all: 'সব প্রোডাক্ট',
+      },
+      tints: {
+        green: 'সবুজ',
+        honey: 'মধু',
+        amber: 'অ্যাম্বার',
+        clay: 'মাটি',
+        olive: 'জলপাই',
+        date: 'খেজুর',
+        spice: 'মসলা',
+        mint: 'পুদিনা',
+        walnut: 'আখরোট',
+      },
     },
     catalog: {
       title: 'ক্যাটালগ',
@@ -5627,6 +5675,9 @@ export const bn: Messages = {
       packSize: 'প্যাকের সাইজ',
       packSizePlaceholder: '150 ml',
       packSizeHint: 'শপের কার্ডে নামের নিচে।',
+      altName: 'দ্বিতীয় নাম',
+      altNamePlaceholder: 'নিম ফেস ওয়াশ',
+      altNameHint: 'নামের নিচে দেখায়, যেমন বাংলায়।',
       category: 'শপের ক্যাটাগরি',
       badges: 'ব্যাজ',
       badgesHint: 'শপে ছবির কোণে দেখা যায়।',
@@ -5762,6 +5813,18 @@ export const bn: Messages = {
         confirmDelete: 'হিরো ব্যানার মুছবেন?',
         deleteBody: 'তখন হোম পেজ প্রোডাক্ট দিয়ে শুরু হবে। পরে নতুন একটা যোগ করতে পারবেন।',
         deleted: 'হিরো ব্যানার মোছা হয়েছে',
+        tileTitle: 'টাইল লেআউট',
+        tileDescription: 'এই ডিজাইন হিরোকে অন্যগুলোর পাশে একটা বড় বর্গাকার টাইল হিসেবে দেখায়',
+        headlineHighlight: 'রঙিন শব্দ',
+        headlineHighlightPlaceholder: 'cash-back',
+        headlineHighlightHint: 'শিরোনামের কিছু শব্দ, ঠিক যেভাবে সেখানে লেখা, একটা রঙে দেখায়।',
+        highlightColor: 'রঙিন শব্দের রং',
+        highlightColorHint: 'শুধু রঙিন শব্দ থাকলে কাজে লাগে।',
+        contrastHighlight: 'প্যানেলের ওপর রঙিন শব্দ',
+        tileImage: 'টাইলের ছবি',
+        tileImageHint:
+          'টাইলের ভেতরে একটা বর্গাকার ছবি, মোটামুটি ১,০০০ × ১,০০০ পিক্সেল। না দিলে টাইলে শুধু লেখা থাকে।',
+        tileAltPlaceholder: 'কাঠের টেবিলে এক বয়াম মধু',
       },
       home: {
         title: 'হোম পেজ',
@@ -5806,6 +5869,78 @@ export const bn: Messages = {
         deleted: 'ছবির ব্যানার মোছা হয়েছে',
         name: 'ছবির ব্যানার: {{alt}}',
       },
+      tiles: {
+        title: 'টাইল',
+        description: 'হিরো ব্যানারের পাশে ছোট ব্লক: রঙের ওপর লেখা, একটা ছবি, একটা লিংক',
+        count: '{{max}}টার মধ্যে {{count}}টা টাইল',
+        shownRule_one: 'এই ডিজাইন প্রথম টাইলটা দেখায়। বাকিগুলো অপেক্ষায় থাকে।',
+        shownRule_other: 'এই ডিজাইন প্রথম {{formatted}}টা টাইল দেখায়। বাকিগুলো অপেক্ষায় থাকে।',
+        emptyTitle: 'এখনো কোনো টাইল নেই',
+        emptyBody:
+          'সপ্তাহের অফারের জন্য একটা যোগ করুন, যেমন Honey week, বা Organic staples-এর মতো একটা দল।',
+        shownLine: 'শপে আছে · {{href}}-এ যায়',
+        hiddenLine: 'দেখানো হচ্ছে না: এই ডিজাইন কম টাইল দেখায়',
+        actions: '{{headline}}-এর কাজ',
+        add: 'টাইল যোগ করুন',
+        full: 'শপে {{max}}টা টাইল আছে, এর বেশি রাখা যায় না। আরেকটা যোগ করতে একটা মুছুন।',
+        newTitle: 'টাইল যোগ করুন',
+        editTitle: '{{headline}} এডিট করুন',
+        dialogDescription: 'হিরোর পাশে রঙের ওপর ছোট লেখা, চাইলে একটা ছবিসহ।',
+        eyebrow: 'ওপরের ছোট শব্দ',
+        eyebrowPlaceholder: 'এই সপ্তাহে',
+        headline: 'শিরোনাম',
+        headlinePlaceholder: 'মধু সপ্তাহ',
+        backgroundColor: 'টাইলের রং',
+        textColor: 'লেখার রং',
+        contrast: 'টাইলের ওপর লেখা',
+        image: 'ছবি (ঐচ্ছিক)',
+        imageHint: 'সাদামাটা পটভূমির একটা বর্গাকার ছবি, মোটামুটি ৮০০ × ৮০০ পিক্সেল।',
+        altPlaceholder: 'সরিষা ফুলের মধুর বয়াম',
+        submit: 'টাইল যোগ করুন',
+        added: 'টাইল যোগ হয়েছে',
+        saved: 'টাইল সেভ হয়েছে',
+        delete: 'টাইল মুছুন',
+        confirmDelete: '{{headline}} মুছবেন?',
+        deleteBody: 'এটা ছবি আর লিংকসহ শপ থেকে চলে যাবে।',
+        deleted: '{{headline}} মোছা হয়েছে',
+      },
+      spotlight: {
+        title: 'স্পটলাইট',
+        description: 'হিরো ব্যানারের পাশে বড় করে দেখানো একটা প্রোডাক্ট',
+        product: 'প্রোডাক্ট',
+        productHint: 'খালি রাখলে: প্রথম কালেকশনের প্রথম প্রোডাক্ট।',
+        productPlaceholder: 'একটা প্রোডাক্ট বাছুন',
+        noMatch: 'কোনো লিস্টিং মেলেনি।',
+        eyebrow: 'ওপরের শব্দ',
+        eyebrowPlaceholder: 'সবচেয়ে বেশি বিক্রি',
+        eyebrowHint: 'খালি রাখলে: “Best seller”।',
+        clear: 'প্রোডাক্টটা সরান',
+        draftNotice: '{{name}} এখনো ড্রাফট, তাই এটা শপে না আসা পর্যন্ত শপ নিজের পছন্দেরটা দেখায়।',
+        saved: 'স্পটলাইট সেভ হয়েছে',
+      },
+      promises: {
+        title: 'প্রতিশ্রুতির কার্ড',
+        description: 'শপের ফুটারের ওপরে চারটা পর্যন্ত ছোট প্রতিশ্রুতি',
+        count: '{{max}}টার মধ্যে {{count}}টা কার্ড',
+        none: 'এখনো কোনো কার্ড নেই, তাই শপ নিজের তথ্য দেখায়: কোথায় ডেলিভারি দেয়, ফ্রি ডেলিভারি, কীভাবে পেমেন্ট আর অর্ডার ট্র্যাকিং।',
+        card: 'কার্ড {{number}}',
+        remove: 'কার্ড {{number}} সরান',
+        icon: 'আইকন',
+        icons: {
+          origin: 'কোথা থেকে আসে',
+          delivery: 'ডেলিভারি',
+          payment: 'পেমেন্ট',
+          returns: 'ফেরত',
+          quality: 'মান',
+          support: 'সাহায্য',
+        },
+        cardTitle: 'শিরোনাম',
+        cardTitlePlaceholder: 'সরাসরি খামার থেকে',
+        line: 'নিচের লাইন',
+        linePlaceholder: 'সুন্দরবনে আমাদের নিজেদের মৌচাকের মধু',
+        add: 'কার্ড যোগ করুন',
+        saved: 'প্রতিশ্রুতির কার্ড সেভ হয়েছে',
+      },
     },
     collection: {
       back: 'শপের চেহারা',
@@ -5814,6 +5949,9 @@ export const bn: Messages = {
       title: 'শিরোনাম',
       titlePlaceholder: 'Hot & Trending Right Now',
       fire: 'শিরোনামের পরে আগুনের চিহ্ন দেখান',
+      subtitle: 'সাবটাইটেল',
+      subtitlePlaceholder: 'এই সপ্তাহের সবচেয়ে প্রিয়',
+      subtitleHint: 'শিরোনামের পাশে একটা ছোট লাইন।',
       products: 'প্রোডাক্ট',
       productsHint: 'সর্বোচ্চ {{max}}টা, সারিতে যে ক্রমে দেখাবে সেই ক্রমে।',
       count: '{{max}}টার মধ্যে {{count}}টা',
```

Every word is in `en.ts` first, then in `bn.ts` (the type check fails when `bn.ts` misses a key). `shownRule` has `_one`
and `_other`, and gets the number twice: `count` for the plural rule and `formatted` for the text, so the Bangla page
shows Bangla digits. The placeholders show real examples ("মধু সপ্তাহ", "সরাসরি খামার থেকে").

##### The mock API and the e2e tests

```diff
@@ -1,20 +1,25 @@
 import {
   type CreateStorefrontBannerInput,
   type CreateStorefrontCollectionInput,
+  type CreateStorefrontTileInput,
   type ErrorCode,
   shopDesignIdOf,
   type MoveStorefrontHomeBlockInput,
+  type SaveStorefrontDesignSettingsInput,
   type SaveStorefrontHeroInput,
   type SaveStorefrontPageInput,
+  type SaveStorefrontSpotlightInput,
   SHOP_TEXT_PAGES,
   type ShopTextPageSlug,
   STOREFRONT_BANNERS_MAX,
   STOREFRONT_COLLECTIONS_MAX,
   STOREFRONT_HOME_BLOCKS_MAX,
+  STOREFRONT_TILES_MAX,
   type StorefrontAppearance,
   type StorefrontBanner,
   type StorefrontCollection,
   type StorefrontCollectionSummary,
+  type StorefrontDesignSettings,
   storefrontDesignSettingsSchema,
   type StorefrontHero,
   type StorefrontHomeBlock,
@@ -22,11 +27,13 @@ import {
   type StorefrontPage,
   type StorefrontPageSummary,
   type StorefrontSection,
+  type StorefrontSpotlight,
   type StorefrontTheme,
   type StorefrontTile,
   type UpdateStorefrontBannerInput,
   type UpdateStorefrontCollectionInput,
   type UpdateStorefrontThemeInput,
+  type UpdateStorefrontTileInput,
 } from '@omnivo/contracts';
 
 import { MockProblem } from './mock';
@@ -128,6 +135,21 @@ function bannerSnapshot(kind: 'hero' | 'image', banner: MockBanner | MockHero) {
   };
 }
 
+// Step 29b: a tile's view, with the same names as the API's bannerSnapshot() of a tile row (its
+// desktop and phone pictures are NULL there, so they say null here too)
+function tileSnapshot(tile: MockTile) {
+  return {
+    kind: 'tile',
+    href: tile.href,
+    eyebrow: tile.eyebrow,
+    headline: tile.headline,
+    backgroundColor: tile.backgroundColor,
+    textColor: tile.textColor,
+    tileImage: tile.image?.id ?? null,
+    tileAlt: tile.image?.alt ?? null,
+  };
+}
+
 // Every field to null, the kind too, so a deleted hero reads as the hero
 function gone(snapshot: Record<string, string | null>): Record<string, null> {
   return Object.fromEntries(Object.keys(snapshot).map((key) => [key, null]));
@@ -483,6 +505,161 @@ export function deleteBanner(data: WorkspaceData, id: string, version: number):
   );
 }
 
+// ---------------------------------------------------------------------------------------------
+// Step 29b: tiles, the spotlight and the design's own options (the API's createTile(),
+// updateTile(), deleteTile(), saveSpotlight() and StorefrontDesignSettingsService.save())
+
+function findTile(data: WorkspaceData, id: string): MockTile {
+  const found = data.storefront.tiles.find((tile) => tile.id === id);
+  if (!found) throw notFound();
+  return found;
+}
+
+// A tile's picture is optional: only a picture that is there and new is asked about, on its box
+function checkTileImage(
+  data: WorkspaceData,
+  image: StorefrontImage | null,
+  before: MockTile | null,
+) {
+  if (image === null || image.id === before?.image?.id) return;
+  if (!isReady(data, image.id)) throw imagesNotReady(['image']);
+}
+
+// After the others, and not a home block: only the four of its own kind are counted
+export function createTile(data: WorkspaceData, input: CreateStorefrontTileInput): StorefrontTile {
+  requireShop(data);
+  if (data.storefront.tiles.length >= STOREFRONT_TILES_MAX) throw full('storefront_tiles_full');
+  checkTileImage(data, input.image, null);
+  const tile: MockTile = {
+    id: crypto.randomUUID(),
+    href: input.href,
+    eyebrow: input.eyebrow,
+    headline: input.headline,
+    backgroundColor: input.backgroundColor,
+    textColor: input.textColor,
+    image: input.image,
+    version: 1,
+    updatedAt: now(),
+  };
+  data.storefront.tiles.push(tile);
+  record(
+    data,
+    'storefront_banner.created',
+    'storefront_banner',
+    tile.id,
+    diff({}, tileSnapshot(tile)),
+  );
+  return toTile(data, tile);
+}
+
+export function updateTile(
+  data: WorkspaceData,
+  id: string,
+  input: UpdateStorefrontTileInput,
+): StorefrontTile {
+  const before = findTile(data, id);
+  checkVersion(before.version, input.version);
+  checkTileImage(data, input.image, before);
+  const after: MockTile = {
+    ...before,
+    href: input.href,
+    eyebrow: input.eyebrow,
+    headline: input.headline,
+    backgroundColor: input.backgroundColor,
+    textColor: input.textColor,
+    image: input.image,
+    version: before.version + 1,
+    updatedAt: now(),
+  };
+  data.storefront.tiles = data.storefront.tiles.map((tile) => (tile.id === id ? after : tile));
+  record(
+    data,
+    'storefront_banner.updated',
+    'storefront_banner',
+    id,
+    diff(tileSnapshot(before), tileSnapshot(after)),
+  );
+  return toTile(data, after);
+}
+
+export function deleteTile(data: WorkspaceData, id: string, version: number): void {
+  const before = findTile(data, id);
+  checkVersion(before.version, version);
+  data.storefront.tiles = data.storefront.tiles.filter((tile) => tile.id !== id);
+  const snapshot = tileSnapshot(before);
+  record(
+    data,
+    'storefront_banner.deleted',
+    'storefront_banner',
+    id,
+    diff(snapshot, gone(snapshot)),
+  );
+}
+
+// Two columns of the settings row, on its one version, like the logo and the colors. A listing of
+// this workspace, drafts too; the saved one is not asked again
+export function saveSpotlight(
+  data: WorkspaceData,
+  tenantId: string,
+  input: SaveStorefrontSpotlightInput,
+): StorefrontSpotlight {
+  const shop = requireShop(data);
+  checkVersion(shop.version, input.version);
+  const before = data.storefront.spotlight;
+  if (
+    input.listingId !== null &&
+    input.listingId !== before.listingId &&
+    !data.storefront.listings.some((listing) => listing.id === input.listingId)
+  ) {
+    throw new MockProblem(409, 'storefront_listing_invalid', {
+      listingId: ['storefront_listing_invalid'],
+    });
+  }
+  const after = { listingId: input.listingId, eyebrow: input.eyebrow };
+  data.storefront.spotlight = after;
+  const updated: MockShop = { ...shop, version: shop.version + 1, updatedAt: now() };
+  data.storefront.shop = updated;
+  record(
+    data,
+    'storefront.spotlight_updated',
+    'storefront',
+    tenantId,
+    diff(
+      { spotlightListingId: before.listingId, spotlightEyebrow: before.eyebrow },
+      { spotlightListingId: after.listingId, spotlightEyebrow: after.eyebrow },
+    ),
+  );
+  return spotlightOf(data, updated);
+}
+
+// version null makes the row, a number changes it (the hero's rule). The settings arrive already
+// in the design's shape: the contract's union checked them
+export function saveDesignSettings(
+  data: WorkspaceData,
+  tenantId: string,
+  input: SaveStorefrontDesignSettingsInput,
+): StorefrontDesignSettings {
+  requireShop(data);
+  const before = data.storefront.designSettings.get(input.design);
+  if ((before === undefined) !== (input.version === null)) {
+    throw new MockProblem(409, 'version_conflict');
+  }
+  if (before !== undefined && input.version !== null) checkVersion(before.version, input.version);
+  const after = {
+    settings: input.settings,
+    version: before === undefined ? 1 : before.version + 1,
+    updatedAt: now(),
+  };
+  data.storefront.designSettings.set(input.design, after);
+  const changed =
+    before === undefined || JSON.stringify(before.settings) !== JSON.stringify(after.settings);
+  record(data, 'storefront.design_settings_saved', 'storefront', tenantId, {
+    design: { from: null, to: input.design },
+    ...(changed && { settings: { from: null, to: 'changed' } }),
+  });
+  return storefrontDesignSettingsSchema.parse({ design: input.design, ...after });
+}
+
 // ---------------------------------------------------------------------------------------------
 // Collections
 
```

```diff
@@ -198,18 +198,23 @@ import {
   collectionOf,
   createBanner,
   createCollection,
+  createTile,
   deleteBanner,
   deleteCollection,
   deleteHero,
   deletePage,
+  deleteTile,
   moveBlock,
   pageList,
+  saveDesignSettings,
   saveHero,
   savePage,
+  saveSpotlight,
   textPageOf,
   updateBanner,
   updateCollection,
   updateTheme,
+  updateTile,
 } from './storefront-appearance-data';
 import {
   couponOf,
@@ -6209,6 +6214,61 @@ export const handlers = [
     }),
   ),
 
+  // Step 29b: the tiles, the spotlight and the design's own options
+  mock(
+    routes.storefrontAppearance.createTile,
+    guarded(async ({ request }) => {
+      const data = shopData();
+      const body = await readBody(routes.storefrontAppearance.createTile.body, request);
+      return reply(routes.storefrontAppearance.createTile, createTile(data, body));
+    }),
+  ),
+
+  mock(
+    routes.storefrontAppearance.updateTile,
+    guarded(async ({ request, params }) => {
+      const data = shopData();
+      const { id } = routes.storefrontAppearance.updateTile.params.parse(params);
+      const body = await readBody(routes.storefrontAppearance.updateTile.body, request);
+      return reply(routes.storefrontAppearance.updateTile, updateTile(data, id, body));
+    }),
+  ),
+
+  mock(
+    routes.storefrontAppearance.deleteTile,
+    guarded(({ request, params }) => {
+      const data = shopData();
+      const { id } = routes.storefrontAppearance.deleteTile.params.parse(params);
+      const { version } = readQuery(routes.storefrontAppearance.deleteTile.query, request);
+      deleteTile(data, id, version);
+      return reply(routes.storefrontAppearance.deleteTile, undefined);
+    }),
+  ),
+
+  mock(
+    routes.storefrontAppearance.saveSpotlight,
+    guarded(async ({ request }) => {
+      const data = shopData();
+      const body = await readBody(routes.storefrontAppearance.saveSpotlight.body, request);
+      return reply(
+        routes.storefrontAppearance.saveSpotlight,
+        saveSpotlight(data, workspace.tenantId, body),
+      );
+    }),
+  ),
+
+  mock(
+    routes.storefrontAppearance.saveDesignSettings,
+    guarded(async ({ request }) => {
+      const data = shopData();
+      const body = await readBody(routes.storefrontAppearance.saveDesignSettings.body, request);
+      return reply(
+        routes.storefrontAppearance.saveDesignSettings,
+        saveDesignSettings(data, workspace.tenantId, body),
+      );
+    }),
+  ),
+
   mock(
     routes.storefrontAppearance.getCollection,
     guarded(async ({ params }) => {
```

- The five writers follow the API's rules: 4 tiles at most (`storefront_tiles_full`); a tile's picture is asked only
  when it is there and new; the spotlight on the settings row's version, a listing of this workspace (drafts too),
  `storefront_listing_invalid` on `listingId`; the design settings with `version: null` for the first save; and the
  same audit actions and views as the API.
- The handlers are one line each, like the other appearance routes.

```diff
@@ -6,6 +6,8 @@ import {
   PLAN_LIMIT_KEYS,
   type Preferences,
   type SetupStatus,
+  shopDesignIdOf,
+  type ShopDesignId,
   SUBSCRIPTION_PERIOD_KINDS,
 } from '@omnivo/contracts';
 import { z } from 'zod';
@@ -124,6 +126,20 @@ export function seedsShopPayouts(): boolean {
   }
 }
 
+// Step 29b: the demo shop's design. Without a key it is Classic, as every shop is until it picks
+// another one, so the earlier tests see the Storefront pages they always saw. A test of the design
+// editors leaves `bento` here before the app starts (e2e/helpers.ts → withShopDesign); the seed
+// reads it once, when it makes the shop. An id the registry does not know is Classic, like the API's
+export const MOCK_SHOP_DESIGN_KEY = 'omnivo.mock.shopDesign';
+
+export function mockShopDesign(): ShopDesignId {
+  try {
+    return shopDesignIdOf(localStorage.getItem(MOCK_SHOP_DESIGN_KEY) ?? '');
+  } catch {
+    return shopDesignIdOf('');
+  }
+}
+
 // Step 24c: the workspace's plan. Without a key every workspace is in its trial with 12 days left:
 // everything is on and no banner shows, so the tests of the earlier steps (and `pnpm dev:mock`) see
 // the app as they did before step 24. A test leaves the plan it needs under this key before the app
```

```diff
@@ -17,6 +17,8 @@ import {
   slugFromName,
   STOREFRONT_DEFAULT_THEME,
   STOREFRONT_HERO_DEFAULT_COLORS,
+  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+  STOREFRONT_TILE_DEFAULT_COLORS,
   type StorefrontBanner,
   type StorefrontCategory,
   type StorefrontCollectionSummary,
@@ -31,6 +33,7 @@ import {
   type StorefrontUpload,
 } from '@omnivo/contracts';
 
+import { mockShopDesign } from './fixtures';
 import { findVariant } from './stock-data';
 import type { MockPayouts } from './storefront-payout-data';
 import type { WorkspaceData } from './workspace-data';
@@ -462,8 +465,9 @@ export function seedStorefront(data: WorkspaceData, garments: boolean): void {
     paymentMethods: payments,
     deliveryVariantId: null,
     launchedAt: daysAgo(12),
-    // Step 29a: the demo shop draws Classic, like every shop until it picks another design
-    design: 'classic',
+    // Step 29a: the demo shop draws Classic, like every shop until it picks another design.
+    // Step 29b: a test of the design editors asks for Bento (fixtures.ts → MOCK_SHOP_DESIGN_KEY)
+    design: mockShopDesign(),
     version: 4,
     updatedAt: daysAgo(3),
   };
@@ -497,6 +501,12 @@ export function seedStorefront(data: WorkspaceData, garments: boolean): void {
   const tees = category('T-shirts', 't-shirts', 2, men.id);
   category('Women', 'women', 2);
   const kids = category('Kids', 'kids', 3);
+  // Step 29b: one of each design-only value, whatever the shop's design. Classic shows no box for
+  // them, so its tests see nothing new, and a save there must send them back unchanged (the
+  // design e2e test checks the bodies); Bento's editors start from them
+  kids.altName = 'বাচ্চাদের';
+  kids.icon = 'clothes';
+  kids.tint = 'mint';
 
   const byCode = (code: string) => data.catalog.products.find((product) => product.code === code);
   const polo = byCode('ST-118');
@@ -580,7 +590,9 @@ export function seedStorefront(data: WorkspaceData, garments: boolean): void {
       categoryId: tees.id,
       packSize: '160 GSM cotton',
       priceOverride: '299.0000',
-      badges: ['new'],
+      // Step 29b: a second name and an extra badge, both Bento's only
+      altName: 'বেসিক টি-শার্ট',
+      badges: ['new', 'seasonal'],
       images: [seedPhoto(data, 'Crew-neck T-shirt', '#8A94A6', 'Grey crew-neck T-shirt')],
     },
     90,
@@ -633,8 +645,9 @@ function seedAppearance(data: WorkspaceData, place: { polos: string; kids: strin
       'A navy pique polo shirt, folded',
     ),
     ...STOREFRONT_HERO_DEFAULT_COLORS,
-    headlineHighlight: null,
-    highlightColor: null,
+    // Step 29b: what a tile layout draws (seeded on every design, see the categories)
+    headlineHighlight: '20% off',
+    highlightColor: STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
     tileImage: null,
     version: 2,
     updatedAt: daysAgo(5),
@@ -695,6 +708,19 @@ function seedAppearance(data: WorkspaceData, place: { polos: string; kids: strin
     kids.map((listing) => listing.id),
   );
   const coming = collection('Coming soon', null, ids('pique-polo-white-m'));
+  // Step 29b: a subtitle, one tile and the spotlight (seeded on every design, see the categories)
+  forKids.subtitle = 'Ready for Eid';
+  store.tiles.push({
+    id: crypto.randomUUID(),
+    href: '/c/all?offer=1',
+    eyebrow: 'This week',
+    headline: 'Winter week',
+    ...STOREFRONT_TILE_DEFAULT_COLORS,
+    image: null,
+    version: 1,
+    updatedAt: daysAgo(4),
+  });
+  store.spotlight = { listingId: ids('pique-polo-navy-m')[0] ?? null, eyebrow: 'Eid pick' };
   store.home = [
     { kind: 'collection', id: trending.id },
     { kind: 'banner', id: sale.id },
```

```diff
@@ -1,6 +1,6 @@
 import { crc32, deflateSync } from 'node:zlib';
 
-import { syncPullSchema } from '@omnivo/contracts';
+import { type ShopDesignId, syncPullSchema } from '@omnivo/contracts';
 import { newDeviceId, saveDevice } from '@omnivo/sync';
 import { test as base, expect, type Locator, type Page, type Response } from '@playwright/test';
 
@@ -12,6 +12,7 @@ import {
   MOCK_NO_VAT_MONTH_KEY,
   MOCK_PLAN_KEY,
   MOCK_ROLE_KEY,
+  MOCK_SHOP_DESIGN_KEY,
   type MockPlan,
   type MockRole,
   OWNER,
@@ -373,6 +374,17 @@ export async function withPlan(page: Page, plan: MockPlan): Promise<void> {
   );
 }
 
+// Step 29b: the demo shop's design for this test (fixtures.ts → MOCK_SHOP_DESIGN_KEY), left before
+// the app starts like the plan. Without it the shop is Classic
+export async function withShopDesign(page: Page, design: ShopDesignId): Promise<void> {
+  await page.addInitScript(
+    ([key, value]) => {
+      localStorage.setItem(key, value);
+    },
+    [MOCK_SHOP_DESIGN_KEY, design] as const,
+  );
+}
+
 // A real PNG of one grey colour, for a photo or picture upload (step 26g; shared with 26h's
 // pictures). The mock decodes it in the browser like the
 // image job does with sharp, so its size decides: 200 pixels or more on each side is a photo the
```

- **`MOCK_SHOP_DESIGN_KEY`**: a test leaves `bento` in localStorage before the app starts (`withShopDesign()`, like
  `withPlan()`). Without the key the demo shop is Classic, so every earlier test sees the pages it always saw. An id the
  registry does not know is Classic, like the API's `shopDesignIdOf()`.
- **The seed has one of each Bento value on every design**: Kids has a second name, the Clothes icon and the Mint color;
  Basic crew-neck T-shirt has a second name and the Seasonal badge; For the kids has a subtitle; the hero highlights
  "20% off"; there is one tile and a spotlight. Classic shows none of them, so its tests do not change. They give the
  Classic test something to keep, and the Bento editors something to start from. The mock's data lives in memory and is
  made again on every reload, so the values must be in the seed: they cannot be typed on Bento and then read on
  Classic.

```diff
@@ -1,14 +1,26 @@
 import {
+  createStorefrontTileInputSchema,
   saveStorefrontHeroInputSchema,
   STOREFRONT_HERO_DEFAULT_COLORS,
+  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
+  STOREFRONT_TILE_DEFAULT_COLORS,
   type StorefrontBanner,
   type StorefrontCollectionSummary,
   type StorefrontHero,
   type StorefrontHomeBlock,
+  type StorefrontTile,
 } from '@omnivo/contracts';
 import { describe, expect, it } from 'vitest';
 
-import { bannerFormValues, heroFormValues, homeRoom } from './storefront-appearance';
+import {
+  bannerFormValues,
+  heroFormInput,
+  heroFormValues,
+  homeRoom,
+  spotlightFormValues,
+  tileFormInput,
+  tileFormValues,
+} from './storefront-appearance';
 
 const IMAGE = {
   id: '0199a3f0-0000-7000-8000-000000000001',
@@ -73,7 +85,13 @@ describe('heroFormValues', () => {
     expect(values).toMatchObject({ line: '', eyebrow: '', version: 4 });
     // The picture's address stays out of the form: the API takes {id, alt}
     expect(values.desktopImage).toEqual({ id: IMAGE.id, alt: IMAGE.alt });
-    expect(saveStorefrontHeroInputSchema.safeParse(values).success).toBe(true);
+    // Step 29b: the empty tile picture is a box with nothing in it, and the highlight's color box
+    // starts on the default, so the color picker has a color to show
+    expect(values.tileImage).toEqual({ id: '', alt: '' });
+    expect(values.highlightColor).toBe(STOREFRONT_HIGHLIGHT_DEFAULT_COLOR);
+    // heroFormInput() turns the empty box into the null the contract wants (the resolver's step)
+    const parsed = saveStorefrontHeroInputSchema.safeParse(heroFormInput(values));
+    expect(parsed.success && parsed.data).toMatchObject({ tileImage: null, highlightColor: null });
   });
 
   // Step 29b: Classic shows no box for these, so the form must carry them, or a save from a
@@ -95,7 +113,7 @@ describe('heroFormValues', () => {
       version: 2,
       updatedAt: NOW,
     };
-    const parsed = saveStorefrontHeroInputSchema.safeParse(heroFormValues(hero));
+    const parsed = saveStorefrontHeroInputSchema.safeParse(heroFormInput(heroFormValues(hero)));
     expect(parsed.success && parsed.data).toMatchObject({
       headlineHighlight: 'straight from the hive',
       highlightColor: '#f2b35a',
@@ -104,6 +122,46 @@ describe('heroFormValues', () => {
   });
 });
 
+// Step 29b
+describe('tileFormValues', () => {
+  it('starts a new tile on the default colors with no picture', () => {
+    const values = tileFormValues(null);
+    expect(values).toMatchObject({ ...STOREFRONT_TILE_DEFAULT_COLORS, image: { id: '', alt: '' } });
+    // Empty words are refused; the empty picture is not: it is optional
+    const parsed = createStorefrontTileInputSchema.safeParse(
+      tileFormInput({ ...values, href: '/c/honey', headline: 'Honey week' }),
+    );
+    expect(parsed.success && parsed.data).toMatchObject({ image: null, eyebrow: null });
+  });
+
+  // The version is not a box: the dialog sends the tile's own version with the update
+  it("keeps a saved tile's words and picture", () => {
+    const tile: StorefrontTile = {
+      id: '0199a3f0-0000-7000-8000-000000000401',
+      href: '/c/honey',
+      eyebrow: 'This week',
+      headline: 'Honey week',
+      ...STOREFRONT_TILE_DEFAULT_COLORS,
+      image: IMAGE,
+      version: 3,
+      updatedAt: NOW,
+    };
+    const values = tileFormValues(tile);
+    expect(values).toMatchObject({ href: '/c/honey', eyebrow: 'This week' });
+    expect(values.image).toEqual({ id: IMAGE.id, alt: IMAGE.alt });
+  });
+});
+
+describe('spotlightFormValues', () => {
+  it('puts no product and no word back as empty boxes', () => {
+    expect(spotlightFormValues({ listing: null, eyebrow: null, version: 7 })).toEqual({
+      version: 7,
+      listingId: '',
+      eyebrow: '',
+    });
+  });
+});
+
 describe('bannerFormValues', () => {
   it('has empty pictures for a new banner', () => {
     expect(bannerFormValues(null)).toEqual({
```

The unit tests: an empty tile picture is `{ id: '', alt: '' }` in the form and `null` after `heroFormInput()`; a new
tile starts on the default colors; the spotlight's empty values are empty boxes.

```ts
import type { Page, Request } from '@playwright/test';

import {
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  test,
  toastShown,
  waitForCopy,
  withShopDesign,
} from './helpers.js';

// Step 29b: the Storefront editors that only some designs need (lib/storefront-design.ts →
// useDesignHas). Rahman Fashion's shop has one of each design-only value whatever its design
// (mocks/storefront-seed.ts): Kids has a second name, the Clothes icon and the Mint color; Basic
// crew-neck T-shirt a second name and the Seasonal badge; For the kids the subtitle "Ready for
// Eid"; the hero the highlight "20% off"; one tile, Winter week; and the navy polo as the
// spotlight. Without a key the shop is Classic; withShopDesign() makes it Bento.

async function start(page: Page): Promise<void> {
  await page.goto('/');
  await waitForCopy(page);
}

// The next PUT to a path, for the body the page sends (a path's `:id` is any one segment)
function nextPut(page: Page, path: string): Promise<Request> {
  const pattern = new RegExp(`${path.replace(/:id/g, '[^/]+')}$`);
  return page.waitForRequest(
    (request) => request.method() === 'PUT' && pattern.test(new URL(request.url()).pathname),
  );
}

async function openListing(page: Page, name: string): Promise<void> {
  await openFromNav(page, 'Catalog');
  await listItem(page, new RegExp(name)).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

function card(page: Page, title: string) {
  return page.locator('section').filter({ has: page.getByRole('heading', { name: title }) });
}

test('a Classic shop shows no design box, and its saves keep what Bento typed', async ({
  page,
}) => {
  await start(page);

  // The listing: no second name, and only Figma's three badges. Its save sends both back
  await openListing(page, 'Basic crew-neck T-shirt');
  await expect(page.getByLabel('Second name')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'New' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Seasonal' })).toHaveCount(0);
  await page.getByLabel('Pack size').fill('180 GSM cotton');
  const listing = nextPut(page, '/storefront/listings/:id');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await listing).postDataJSON()).toMatchObject({
    altName: 'বেসিক টি-শার্ট',
    badges: ['new', 'seasonal'],
  });
  await toastShown(page, 'Changes to Basic crew-neck T-shirt saved');

  // The category: no second name, icon or color
  await openFromNav(page, 'Shop categories');
  await page
    .getByRole('list', { name: 'Shop categories' })
    .getByRole('button', { name: 'Kids', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Edit Kids' });
  await expect(dialog.getByLabel('Second name')).toHaveCount(0);
  await expect(dialog.getByLabel('Icon')).toHaveCount(0);
  await expect(dialog.getByLabel('Color')).toHaveCount(0);
  const category = nextPut(page, '/storefront/categories/:id');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  expect((await category).postDataJSON()).toMatchObject({
    altName: 'বাচ্চাদের',
    icon: 'clothes',
    tint: 'mint',
  });
  await toastShown(page, 'Kids saved');

  // The Appearance page: no Tiles, Spotlight or Promise cards, and none of their code loads
  await openFromNav(page, 'Shop appearance');
  await expect(page.getByRole('heading', { name: 'Home page' })).toBeVisible();
  for (const title of ['Tiles', 'Spotlight', 'Promise cards']) {
    await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
  }

  // The collection: no subtitle
  await page.getByRole('link', { name: 'For the kids' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'For the kids' })).toBeVisible();
  await expect(page.getByLabel('Subtitle')).toHaveCount(0);
  await page.getByLabel('Title', { exact: true }).fill('For the little ones');
  const collection = nextPut(page, '/storefront/appearance/collections/:id');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await collection).postDataJSON()).toMatchObject({ subtitle: 'Ready for Eid' });
  await toastShown(page, 'For the little ones saved');

  // The hero: no Tile layout card; the highlight and its color go back as they were
  await openFromNav(page, 'Shop appearance');
  await page.getByRole('link', { name: 'Edit hero banner' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit the hero banner' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tile layout' })).toHaveCount(0);
  await page.getByLabel('Line under the headline').fill('Combed cotton, knitted in Gazipur.');
  const hero = nextPut(page, '/storefront/appearance/hero');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await hero).postDataJSON()).toMatchObject({
    headlineHighlight: '20% off',
    highlightColor: '#f2b35a',
    tileImage: null,
  });
  await toastShown(page, 'Hero banner saved');
});

test('a Bento shop edits second names, icons, badges, subtitles and the highlight', async ({
  page,
}) => {
  await withShopDesign(page, 'bento');
  await start(page);

  await openListing(page, 'Basic crew-neck T-shirt');
  await expectNoSideScroll(page);
  await expect(page.getByLabel('Second name')).toHaveValue('বেসিক টি-শার্ট');
  await expect(page.getByRole('checkbox', { name: 'Seasonal' })).toBeChecked();
  await page.getByRole('checkbox', { name: 'Organic' }).check();
  await page.getByLabel('Second name').fill('টি-শার্ট');
  const listing = nextPut(page, '/storefront/listings/:id');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await listing).postDataJSON()).toMatchObject({
    altName: 'টি-শার্ট',
    badges: ['new', 'organic', 'seasonal'],
  });
  await toastShown(page, 'Changes to Basic crew-neck T-shirt saved');

  await openFromNav(page, 'Shop categories');
  await page
    .getByRole('list', { name: 'Shop categories' })
    .getByRole('button', { name: 'Kids', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Edit Kids' });
  await expect(dialog.getByLabel('Second name')).toHaveValue('বাচ্চাদের');
  await expect(dialog.getByLabel('Icon')).toHaveValue('clothes');
  await dialog.getByLabel('Icon').selectOption({ label: 'Baby care' });
  // Empty = the shop gives one by the category's place in the menu
  await dialog.getByLabel('Color').selectOption({ label: 'By its place in the menu' });
  const category = nextPut(page, '/storefront/categories/:id');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  expect((await category).postDataJSON()).toMatchObject({ icon: 'baby', tint: null });
  await toastShown(page, 'Kids saved');

  await openFromNav(page, 'Shop appearance');
  await page.getByRole('link', { name: 'For the kids' }).click();
  await expect(page.getByLabel('Subtitle')).toHaveValue('Ready for Eid');
  await page.getByLabel('Subtitle').fill('Little ones, big Eid');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'For the kids saved');

  // The hero's Tile layout: a highlight not in the headline is refused on its box
  await openFromNav(page, 'Shop appearance');
  await page.getByRole('link', { name: 'Edit hero banner' }).click();
  const tile = card(page, 'Tile layout');
  await expect(tile.getByLabel('Highlighted words')).toHaveValue('20% off');
  await expect(tile.getByText('Highlighted words on the panel')).toBeVisible();
  await tile.getByLabel('Highlighted words').fill('half price');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(tile.getByLabel('Highlighted words')).toHaveAttribute('aria-invalid', 'true');
  await tile.getByLabel('Highlighted words').fill('polo shirts');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Hero banner saved');
});

async function openBentoAppearance(page: Page): Promise<void> {
  await withShopDesign(page, 'bento');
  await start(page);
  await openFromNav(page, 'Shop appearance');
}

test('a Bento shop adds, changes and deletes tiles', async ({ page }) => {
  await openBentoAppearance(page);
  await expectNoSideScroll(page);

  // Bento draws two; the seeded one is in the shop
  const tiles = card(page, 'Tiles');
  await expect(tiles.getByText('1 of 4 tiles')).toBeVisible();
  await expect(
    tiles.getByText('This design shows the first 2 tiles. The others wait.'),
  ).toBeVisible();
  await expect(tiles.getByText('In the shop · Goes to /c/all?offer=1')).toBeVisible();

  await tiles.getByRole('button', { name: 'Add tile' }).click();
  const add = page.getByRole('dialog', { name: 'Add a tile' });
  await add.getByLabel('Headline').fill('Honey week');
  await add.getByLabel('Links to').selectOption({ label: 'All products' });
  await add.getByRole('button', { name: 'Add tile' }).click();
  await toastShown(page, 'Tile added');
  await expect(tiles.getByText('2 of 4 tiles')).toBeVisible();
  await expect(tiles.getByText('In the shop · Goes to /c/all', { exact: true })).toBeVisible();

  await tiles.getByRole('button', { name: 'Actions for Honey week' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Honey week' });
  await edit.getByLabel('Headline').fill('Honey fortnight');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Tile saved');

  await tiles.getByRole('button', { name: 'Actions for Winter week' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete Winter week?' })
    .getByRole('button', { name: 'Delete tile' })
    .click();
  await toastShown(page, 'Winter week deleted');
  await expect(tiles.getByRole('button', { name: 'Honey fortnight', exact: true })).toBeVisible();
  await expect(tiles.getByText('1 of 4 tiles')).toBeVisible();
});

// The spotlight shares the settings row's version with the colors, so the colors save after it
// with no conflict
test('a Bento shop changes its spotlight, and the colors still save', async ({ page }) => {
  await openBentoAppearance(page);
  const spotlight = card(page, 'Spotlight');
  await expect(spotlight.getByLabel('Word above it')).toHaveValue('Eid pick');
  await expect(spotlight.getByText('Pique polo shirt · Navy blue · M')).toBeVisible();
  await spotlight.getByRole('button', { name: 'Remove the product' }).click();
  await spotlight.getByLabel('Word above it').fill('Top pick');
  await spotlight.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Spotlight saved');
  await expect(spotlight.getByText('Pick a product')).toBeVisible();

  await page.getByLabel('Accent color', { exact: true }).fill('#FFD166');
  await card(page, 'Logo and colors').getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Logo and colors saved');
});

// None yet, so the shop shows its own facts. The first save makes the row, the second changes it
// (its version came back with the first)
test('a Bento shop writes its promise cards', async ({ page }) => {
  await openBentoAppearance(page);
  const promises = card(page, 'Promise cards');
  await expect(promises.getByText(/^No cards yet/)).toBeVisible();
  await promises.getByRole('button', { name: 'Add card' }).click();
  const first = promises.getByRole('group', { name: 'Card 1' });
  await first.getByLabel('Title').fill('Straight from the farm');
  await promises.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Promise cards saved');
  await expect(promises.getByText('1 of 4 cards')).toBeVisible();

  await promises.getByRole('button', { name: 'Add card' }).click();
  const second = promises.getByRole('group', { name: 'Card 2' });
  await second.getByLabel('Icon').selectOption({ label: 'Payment' });
  await second.getByLabel('Title').fill('Cash on Delivery');
  await second.getByLabel('Line under it').fill('Pay the rider when it arrives');
  await promises.getByRole('button', { name: 'Save changes' }).click();
  await toastShown(page, 'Promise cards saved');
  await expect(promises.getByText('2 of 4 cards')).toBeVisible();
});
```

- **Classic** (one test): the listing, the category dialog, the collection, the hero and the Appearance page show none
  of the new boxes or cards. Each save's request body still holds the seeded Bento values (`nextPut()` waits for the
  PUT and reads its JSON). This is the test for the trap 29b.5a closed.
- **Bento** (four tests, kept short so each stays inside the 30-second limit on a busy machine): the second names,
  badges, icon, color, subtitle and highlight (a highlight not in the headline is refused on its box); tiles added,
  changed and deleted; the spotlight emptied, then the colors saved after it with no conflict; two saves of the promise
  cards (the first makes the row, the second uses its version).

#### 29b.6: the shop

> Built and checked on 2026-12-06 on top of 29b.5b. Checked: the shop's type check (`astro check`, `e2e`, `scripts`);
> ESLint and Prettier on the changed files; the shop's unit tests (289); the shop's whole e2e suite (55: the Classic
> projects unchanged, plus the new `bento` project's 3 tests; one `/track` phone test timed out while the machine's load
> was 56–90 and passed on its own rerun); the Classic guard before (18/18 on `045c409`) and after (18/18); and three
> breaks on purpose (reading `?badge=` on every design, and taking stock or the sale out of the face rule), each
> caught by a unit test. Not run: the API's, the ERP's and the contracts' tests (no file outside `apps/shop` changed).

The API has answered `badge=` and `group=product` since 29b.3 and 29b.4, and a product page has had its sizes in
`options`. Until now the shop sent neither and drew none of it. This part makes the shop ask for them, but only when
the shop's design uses them:

- **`?badge=organic`** in a list's address is read only for a design with `extra_badges`, and the list's links keep it.
- **Grouped cards** (`group=product`) are asked for only by a design with `variant_chips`, on the home page and on
  every list. The address never says it: the design does.
- **The canonical link**: with `variant_chips`, each size's product page names the product's first size as the page
  search engines should keep.
- **The mock** answers like the API: it groups, filters by badge and searches second names, so a Bento mock server
  can be tested.
- **A `bento` Playwright project** (moved here from 29c's plan, 9.5) runs the same build with
  `SHOP_MOCK_DESIGN=bento`.

No new words: the badge and chip words (`shop.card.badge.*`, `shop.home.organic`, `shop.home.seasonal`) came in 29b.2.
Bento still draws Classic's parts (way A), so a Bento page looks like a Classic page with grouped cards. Its chips are
drawn in 29c.

##### Reading the address by design

```diff
@@ -1,6 +1,10 @@
 import {
+  designHas,
+  SHOP_BADGES,
   SHOP_SEARCH_MAX_LENGTH,
   SHOP_SORTS,
+  type ShopBadge,
+  type ShopDesignId,
   type ShopListingQuery,
   type ShopSort,
 } from '@omnivo/contracts';
@@ -18,10 +22,13 @@ export const ALL_SLUG = 'all';
 // The address is typed by people and kept in old links, so it is read leniently: a value that
 // makes no sense is dropped (or put right), never an error page. The query that comes out always
 // passes shopListingQuerySchema. `category` is the slug from the path, already checked by the page
-// against the shop's categories; null for /c/all and /search
+// against the shop's categories; null for /c/all and /search.
+// Step 29b.6: `design` is the shop's. Required, not a default: a page that forgot it would quietly
+// read every shop as Classic, and a Bento shop would lose its chips with no error anywhere
 export function readListingQuery(
   category: string | null,
   params: URLSearchParams,
+  design: ShopDesignId,
 ): ShopListingQuery {
   let minPrice = readPrice(params.get('min'));
   let maxPrice = readPrice(params.get('max'));
@@ -39,10 +46,13 @@ export function readListingQuery(
     // has one way to write it
     inStock: params.get('stock') === '1',
     offer: params.get('offer') === '1',
-    // Step 29b: no design reads a badge from the address yet (29b.6 does), and grouping is the
-    // design's choice, never the address's
-    badge: null,
-    group: false,
+    // Step 29b.6: ?badge=organic only for a design with the badge chips (extra_badges). A Classic
+    // shop has no such chip, so a typed ?badge= must not filter its list: its answers stay exactly
+    // what they were before step 29
+    badge: designHas(design, 'extra_badges') ? readBadge(params.get('badge')) : null,
+    // Grouping is the design's choice, never the address's: a Classic shop must never get grouped
+    // cards from a hand-made link, and a Bento shop always groups
+    group: designHas(design, 'variant_chips'),
     cursor: readCursor(params.get('cursor')),
   };
 }
@@ -52,6 +62,12 @@ function readSort(value: string | null): ShopSort {
   return SHOP_SORTS.find((sort) => sort === value) ?? 'newest';
 }
 
+// Step 29b.6: an unknown badge ("organik", or one a newer API knows) is no filter, like an unknown
+// sort. find(), not `includes` and a cast: it narrows the string to ShopBadge by itself
+function readBadge(value: string | null): ShopBadge | null {
+  return SHOP_BADGES.find((badge) => badge === value) ?? null;
+}
+
 // A Bangla keyboard types ০–৯ (the same rule as the cart and the phone code), and a shopper may
 // type the grouping they see on the cards ("1,000"). What is left must be whole taka, at most nine
 // digits like the schema; then String(Number()) drops leading zeros, so "0500" and "500" are one
@@ -109,6 +125,9 @@ export function listingHref(
   if (next.maxPrice !== null) params.set('max', next.maxPrice);
   if (next.inStock) params.set('stock', '1');
   if (next.offer) params.set('offer', '1');
+  // Step 29b.6: the badge chip's choice. `group` is never written: the page works it out from the
+  // shop's design every time, so one list keeps one address
+  if (next.badge !== null) params.set('badge', next.badge);
   if (next.cursor !== null) params.set('cursor', next.cursor);
   const search = params.toString();
   return `${listingPath(next.category, next.q)}${search === '' ? '' : `?${search}`}`;
```

- **`design` is a required parameter**, not a default of Classic. A page that forgot it would read every shop as
  Classic, and a Bento shop would quietly lose its chips with no error anywhere. Required, the type check finds the
  page.
- **The badge only with `extra_badges`.** Classic has no badge chip. If Classic read `?badge=`, anyone could type
  `?badge=organic` on nirvorshop and get a filtered list, a change in an answer that step 29 promised to keep. So
  Classic ignores it, and its answers stay those of before step 29.
- **`readBadge()` uses `find()`**, not `includes()` and a cast: `find()` gives back the value from `SHOP_BADGES`, so
  the result is already typed `ShopBadge`. An unknown badge (a typo, an old link) is no filter, like an unknown sort.
- **`group` comes from the design, never from the address.** A Classic shop must never get grouped cards from a link
  someone made by hand, and a Bento shop must always group. So `listingHref` never writes it: one list keeps one
  address, which matters for the browser's history and for caches.
- **`listingHref` writes `badge`** after `offer` and before `cursor`, so the keys keep one fixed order. A sort chip or
  Load More on a badge list keeps the badge.

##### One loader for the four list pages

```diff
@@ -1,4 +1,9 @@
-import type { ShopCategory, ShopListingPage, ShopListingQuery } from '@omnivo/contracts';
+import type {
+  PublicShop,
+  ShopCategory,
+  ShopListingPage,
+  ShopListingQuery,
+} from '@omnivo/contracts';
 
 import type { ShopSource } from '../data/types';
 import { ALL_SLUG, listingHref, readListingQuery } from './listing-query';
@@ -14,6 +19,9 @@ export type ListingLoad =
   | { kind: 'restart'; href: string }
   | {
       kind: 'found';
+      // Step 29b.6: the shop, read here because the query needs its design (the badge, the
+      // grouping). The page draws its frame with it, so it does not ask again
+      shop: PublicShop;
       query: ShopListingQuery;
       page: ShopListingPage;
       // null on /c/all and /search
@@ -24,20 +32,23 @@ export type ListingLoad =
 
 // `slug` is the path's: a category's slug, 'all' for every listing, or null on /search.
 // Step 26f.5: the source is the request's (Astro.locals.source), so it has no default any more;
-// the tests pass a mock source of their own
+// the tests pass a mock source of their own.
+// Step 29b.6: the shop is read here, not by the pages, so the page and its Load More partial read
+// the address with the same design. Asking for it again costs nothing: the middleware asked first,
+// so the API source answers from its cache and the mock at once
 export async function loadListing(
   slug: string | null,
   params: URLSearchParams,
   source: ShopSource,
 ): Promise<ListingLoad> {
-  const categories = await source.categories();
+  const [shop, categories] = await Promise.all([source.shop(), source.categories()]);
   let category: ShopCategory | null = null;
   if (slug !== null && slug !== ALL_SLUG) {
     category = categories.find((candidate) => candidate.slug === slug) ?? null;
     if (category === null) return { kind: 'missing' };
   }
 
-  const query = readListingQuery(category?.slug ?? null, params);
+  const query = readListingQuery(category?.slug ?? null, params, shop.design.id);
   // /search with no words (an empty box, or "q=   "): every listing, with the other choices kept.
   // listingHref writes /c/all for a query with no category and no search
   if (slug === null && query.q === null) return { kind: 'restart', href: listingHref(query) };
@@ -51,5 +62,5 @@ export async function loadListing(
     return { kind: 'restart', href: listingHref(query) };
   }
 
-  return { kind: 'found', query, page, category, categories };
+  return { kind: 'found', shop, query, page, category, categories };
 }
```

The query now needs the shop's design before it is read. The four list pages (a category, a search, and their two
Load More partials) used to ask for the shop and for the list side by side. Now `loadListing()` reads the shop itself
and hands it back in its `found` answer:

- The page and its Load More partial read the address with the **same** design, because both go through this one
  function. If a partial forgot the design, the cards added by Load More would be ungrouped under grouped ones.
- Asking for the shop here costs nothing: the middleware asked for it first, so the API source answers from its
  30-second cache, and the mock answers at once.

```diff
@@ -11,19 +11,17 @@ const { source } = Astro.locals;
 // Step 26d.3: a category's products, with those of the categories under it (/c/cosmetics), or
 // every product (/c/all). The address holds the search, the filters, the sort and the page
 // (decision 2); lib/listing-page.ts reads it
-const [shop, load] = await Promise.all([
-  source.shop(),
-  loadListing(Astro.params.slug ?? '', Astro.url.searchParams, source),
-]);
+// Step 29b.6: loadListing reads the shop too (its design decides the badge and the grouping)
+const load = await loadListing(Astro.params.slug ?? '', Astro.url.searchParams, source);
 
 // No category has this slug: Astro's 404 page, with the 404 status, like an unknown product
 if (load.kind === 'missing') return Astro.rewrite('/404');
 // The same list from its first page (decision 17)
 if (load.kind === 'restart') return Astro.redirect(load.href);
 
+const { shop, query, page, category, categories } = load;
 const locale = await shopLocale(shop.language);
 const { t } = locale;
-const { query, page, category, categories } = load;
 
 // A search inside a category (/c/skin-care?q=neem, after a chip on the search page) is still a
 // search, so it says so
```

```diff
@@ -11,10 +11,8 @@ const { source } = Astro.locals;
 // page's link would show
 export const partial = true;
 
-const [shop, load] = await Promise.all([
-  source.shop(),
-  loadListing(Astro.params.slug ?? '', Astro.url.searchParams, source),
-]);
+// Step 29b.6: loadListing reads the shop too, so these cards are grouped like the page's
+const load = await loadListing(Astro.params.slug ?? '', Astro.url.searchParams, source);
 
 // No redirect here: fetch() would follow it to the first page and the script would add those
 // cards a second time. A status the script reads as "follow the link" instead, and the page itself
@@ -24,7 +22,7 @@ if (load.kind === 'restart') return new Response(null, { status: 409 });
 
 // A piece of a page, not a page: search engines skip it
 Astro.response.headers.set('X-Robots-Tag', 'noindex');
-const locale = await shopLocale(shop.language);
+const locale = await shopLocale(load.shop.language);
 ---
 
 <ListingGrid query={load.query} page={load.page} locale={locale} />
```

```diff
@@ -9,18 +9,16 @@ const { source } = Astro.locals;
 
 // Step 26d.3: the header's search (/search?q=neem), across every category (decision 8). The words
 // go to the source; the page draws the answer like a category's
-const [shop, load] = await Promise.all([
-  source.shop(),
-  loadListing(null, Astro.url.searchParams, source),
-]);
+// Step 29b.6: loadListing reads the shop too (its design decides the badge and the grouping)
+const load = await loadListing(null, Astro.url.searchParams, source);
 
 // No words (an empty box): /c/all. A cursor the source did not make: the first page. A search has
 // no slug, so it is never 'missing'
 if (load.kind !== 'found') return Astro.redirect(load.kind === 'restart' ? load.href : '/c/all');
 
+const { shop, query, page, categories } = load;
 const locale = await shopLocale(shop.language);
 const { t } = locale;
-const { query, page, categories } = load;
 const title = t('shop.listing.searchTitle', { q: query.q ?? '' });
 ---
 
```

```diff
@@ -9,15 +9,13 @@ const { source } = Astro.locals;
 // Step 26d.3: Load More's cards for the search page, like /c/<slug>/more
 export const partial = true;
 
-const [shop, load] = await Promise.all([
-  source.shop(),
-  loadListing(null, Astro.url.searchParams, source),
-]);
+// Step 29b.6: loadListing reads the shop too, so these cards are grouped like the page's
+const load = await loadListing(null, Astro.url.searchParams, source);
 
 if (load.kind !== 'found') return new Response(null, { status: 409 });
 
 Astro.response.headers.set('X-Robots-Tag', 'noindex');
-const locale = await shopLocale(shop.language);
+const locale = await shopLocale(load.shop.language);
 ---
 
 <ListingGrid query={load.query} page={load.page} locale={locale} />
```

The pages lose their own `source.shop()` call and take `shop` from `load`. In the two full pages the line that takes
`shop` out of `load` moves above `shopLocale()`, which needs the shop's language. The partials use `load.shop` after
the `load.kind` checks, where TypeScript knows `load` is `found`.

##### The home page

```diff
@@ -94,7 +94,10 @@ export interface ShopTestTracking {
 export interface ShopSource {
   shop(): Promise<PublicShop>;
   categories(): Promise<ShopCategory[]>;
-  home(): Promise<ShopHome>;
+  // Step 29b.6: `group` is true for a design with variant_chips: the grid's and the collections'
+  // cards come one per product, with their sizes in `options`. false gives the answer of before
+  // step 29, so a Classic shop's home page does not change
+  home(params: { group: boolean }): Promise<ShopHome>;
   // Step 26b: one product's page. null: no published listing has this slug, so the page answers
   // 404. Not an error: an old link or a typo is normal traffic
   product(slug: string): Promise<ShopProductPage | null>;
```

```diff
@@ -51,7 +51,10 @@ export function createApiSource(api: ShopApi): ShopSource {
   return {
     shop: async () => must(await api.get(routes.shop), 'shop'),
     categories: async () => must(await api.get(routes.categories), 'categories'),
-    home: async () => must(await api.get(routes.home), 'home'),
+    // Step 29b.6: group=product only when asked. A Classic shop sends the plain address, so its
+    // home page stays one cache entry with the answer it always had (decision 13)
+    home: async ({ group }) =>
+      must(await api.get(routes.home, { query: group ? { group: 'product' } : {} }), 'home'),
 
     async product(slug) {
       // An address the ERP could never have made ("Neem", "a b") is not asked for: it can only be
```

```diff
@@ -1,4 +1,6 @@
 ---
+import { designHas } from '@omnivo/contracts';
+
 import HomeBody from '../designs/HomeBody.astro';
 import ShopLayout from '../layouts/ShopLayout.astro';
 import { readListingQuery } from '../lib/listing-query';
@@ -13,11 +15,12 @@ const shop = await source.shop();
 const [locale, categories, home] = await Promise.all([
   shopLocale(shop.language),
   source.categories(),
-  source.home(),
+  // Step 29b.6: a design with size chips gets one card per product, as on its other pages
+  source.home({ group: designHas(shop.design.id, 'variant_chips') }),
 ]);
 const { t } = locale;
 // Step 26d.3: the filter row works from the defaults here, so every chip leads to /c/all
-const query = readListingQuery(null, new URLSearchParams());
+const query = readListingQuery(null, new URLSearchParams(), shop.design.id);
 ---
 
 <ShopLayout
```

- **`home({ group })`, not `home()`**: every source must take the parameter, so a source that ignored grouping would
  fail the type check rather than quietly send Classic cards to Bento.
- **The API source sends `group=product` only when it is `true`.** A Classic shop asks for the plain
  `/public/v1/home`, so its home page stays the same cache entry, with the answer it always had.
- The home page reads its (default) filter query with the design too, because `readListingQuery()` needs it now.
- `product(slug)` does not change: the product page's answer has `options` for every design (29b.4), and Classic
  does not draw them.

##### The canonical link

```diff
@@ -25,6 +25,12 @@ export interface LayoutProps {
   // An empty one is left out: it would say nothing, and without the tag a search engine writes its
   // own line from the page's text
   description?: string;
+  // Step 29b.6: the whole address (https://…) search engines should keep for this page. Only the
+  // product page of a design with size chips sends one: each size has its own page, and they point
+  // to the product's first one (decision 2). Left out, the page has no canonical link, as before.
+  // `| undefined` because exactOptionalPropertyTypes is on: the product page passes the value it
+  // worked out, which is undefined for a Classic shop, rather than leaving the attribute out
+  canonical?: string | undefined;
   // Step 26d.3: the words of the search on screen, which the header's box shows again
   search?: string | null;
   // Step 26d.4: every category, for the category drawer. Required, not fetched here: the layout
```

```diff
@@ -18,6 +18,7 @@ const {
   locale,
   title,
   description = '',
+  canonical,
   search = null,
   categories,
   currentList = null,
@@ -37,6 +38,8 @@ const theme = `--brand: ${shop.theme.brand}; --accent: ${shop.theme.accent}`;
     <meta name="theme-color" content={shop.theme.brand} />
     <title>{title}</title>
     {description !== '' && <meta name="description" content={description} />}
+    {/* Step 29b.6: only when the page sends one, so a Classic page's <head> is unchanged */}
+    {canonical !== undefined && <link rel="canonical" href={canonical} />}
   </head>
   <body>
     <a
```

```diff
@@ -1,4 +1,6 @@
 ---
+import { designHas } from '@omnivo/contracts';
+
 import ProductBody from '../../designs/ProductBody.astro';
 import ShopLayout from '../../layouts/ShopLayout.astro';
 import { shopLocale } from '../../lib/locale';
@@ -30,6 +32,18 @@ const saleEnd = product.saleUntil === null ? null : new Date(product.saleUntil);
 const saleUntil = saleEnd !== null && saleEnd.getTime() > Date.now() ? saleEnd : null;
 
 const category = categories.find((candidate) => candidate.id === product.categoryId);
+
+// Step 29b.6 (decision 2): with size chips, each size keeps its own page, and every one of them
+// names the product's first published listing as the page to keep, so a search engine does not
+// list "250 g" and "1 kg" as two products. options[0] is that listing: the API keeps the variants'
+// order and never drops the first. No options = one listing, no canonical (as before). A whole
+// address from Astro.url: behind Caddy it is the shopper's own https host (astro.config.ts trusts
+// the proxy's X-Forwarded-Host and -Proto)
+const first = product.options[0];
+const canonical =
+  designHas(shop.design.id, 'variant_chips') && first !== undefined
+    ? new URL(`/p/${first.slug}`, Astro.url).href
+    : undefined;
 ---
 
 <ShopLayout
@@ -37,6 +51,7 @@ const category = categories.find((candidate) => candidate.id === product.categor
   locale={locale}
   title={t('shop.product.title', { name: product.seo.title, shop: shop.name })}
   description={product.seo.description}
+  canonical={canonical}
   categories={categories}
 >
   <ProductBody
```

- **`canonical?: string | undefined`**: the repository has `exactOptionalPropertyTypes` on. With a plain
  `canonical?: string`, the product page could not pass `canonical={canonical}` when its value is `undefined` (the
  Classic case); it would have to leave the attribute out with a spread. The `| undefined` keeps the page simple.
- **Classic's layout draws the tag only when a page sends one**, so every Classic page's `<head>` is unchanged (the
  guard checks it). Bento uses Classic's layout until 29c, so the tag already shows on Bento.
- **`options[0]` is the product's first published listing.** The API keeps the variants' order and, when a product has
  more than 8 sizes, drops only later ones, never the first (`optionsFor()` in 29b.4). With no options the product has
  one listing, and the page has no canonical link, as before.
- **A whole address** (`https://shop…/p/…`), because search engines want one. It is built from `Astro.url`, which is
  safe here: Caddy keeps cloudflared's `X-Forwarded-Proto: https` (`trusted_proxies` in the Caddyfile), and Astro
  trusts Caddy's forwarded host and protocol (`security.allowedDomains` in `astro.config.ts`). So the address is the
  shopper's own `https` host, not the server's inner `http` address.
- The first size's own page names itself. That is normal ("self-canonical") and tells a search engine nothing is
  wrong with it.

##### The mock: sizes, faces and chips

The contract's cards have no product id (only listings travel to the cart, the quote and the order). The API knows
which listings belong to one product from its tables; the mock needs its own list of that.

```ts
import {
  SHOP_LISTING_OPTIONS_MAX,
  type ShopListing,
  type ShopListingOption,
} from '@omnivo/contracts';

// Step 29b.6: the mock's size chips (variant_chips), worked out the way the API does them in
// 29b.4 (apps/api/src/storefront/listing-sql.ts). A card in the mock has no product id (the
// contract has none: the cart, the quote and the order only know listings), so the mock keeps here
// which of its listings are sizes of one product. Only the grouped answers read it, so a Classic
// shop's mock answers do not change.

// The sizes of one product, by slug, in the order of the product's variants (the API's variant
// `position`). Only listings the catalog already has: a new listing would change Classic's pages
// and the Classic guard's pictures. A twin pack, a gift box or a bag of tea bags is a product of
// its own, as a shop would set it up in the ERP. A listing in no list is a product of its own too
export const mockProductSizes: readonly (readonly string[])[] = [
  [
    'sprite-cold-drink-250ml',
    'sprite-cold-drink-500ml',
    'sprite-cold-drink-1-25ltr',
    'sprite-cold-drink-2-25ltr',
  ],
  ['domex-lime-fresh-500ml', 'domex-lime-fresh-750ml', 'domex-lime-fresh-1ltr'],
  [
    'tresemme-hair-fall-defense-340ml',
    'tresemme-hair-fall-defense-580ml',
    'tresemme-hair-fall-defense-1ltr',
  ],
  [
    'aci-pure-turmeric-100gm',
    'aci-pure-turmeric-200gm',
    'aci-pure-turmeric-500gm',
    'aci-pure-turmeric-1kg',
  ],
  [
    'himalaya-vitamin-c-face-wash-50ml',
    'himalaya-vitamin-c-face-wash-100ml',
    'himalaya-vitamin-c-face-wash-150ml',
  ],
  [
    'himalaya-anti-dandruff-shampoo-80ml',
    'himalaya-anti-dandruff-shampoo-180ml',
    'himalaya-anti-dandruff-shampoo-400ml',
  ],
  [
    'himalaya-oil-control-lemon-face-wash-50ml',
    'himalaya-oil-control-lemon-face-wash-100ml',
    'himalaya-oil-control-lemon-face-wash-150ml',
  ],
  [
    'himalaya-anti-hair-fall-shampoo-80ml',
    'himalaya-anti-hair-fall-shampoo-180ml',
    'himalaya-anti-hair-fall-shampoo-400ml',
  ],
  // The 200ml has a Bangla name: a product's listings may be named differently, and a chip still
  // shows only the pack size
  [
    'himalaya-purifying-neem-face-wash-50ml',
    'himalaya-purifying-neem-face-wash-100ml',
    'himalaya-purifying-neem-face-wash-150ml',
    'himalaya-purifying-neem-face-wash-200ml',
  ],
  [
    'ispahani-mirzapore-bestleaf-100gm',
    'ispahani-mirzapore-bestleaf-200gm',
    'ispahani-mirzapore-bestleaf-400gm',
    'ispahani-mirzapore-bestleaf-1kg',
  ],
  ['seylon-family-blend-tea-200gm', 'seylon-family-blend-tea-400gm', 'seylon-family-blend-tea-1kg'],
  [
    'pusti-plus-full-cream-milk-500gm',
    'pusti-plus-full-cream-milk-1kg',
    'pusti-plus-full-cream-milk-2-5kg',
  ],
  ['dano-daily-pushti-milk-500gm', 'dano-daily-pushti-milk-1kg', 'dano-daily-pushti-milk-2kg'],
  ['cyprina-apple-juice-250ml', 'cyprina-apple-juice-1ltr'],
  ['cyprina-mango-orange-apple-juice-250ml', 'cyprina-mango-orange-apple-juice-1ltr'],
  ['zero-cal-stevia-30-sachets', 'zero-cal-stevia-100-sachets', 'zero-cal-stevia-200-sachets'],
  ['sis-low-gi-sugar-350gm', 'sis-low-gi-sugar-700gm'],
];

// What the grouped answers ask about a listing. Made once from the catalog (createGrouping), so a
// page of cards costs map lookups, not a scan of the catalog per card
export interface Grouping {
  // The sizes of the listing's product in the variants' order, itself included. One listing (a
  // product with one size) is a list of one
  siblingsOf(listing: ShopListing): readonly ShopListing[];
  // Where the listing is in that list: the API's variant `position`
  positionOf(listing: ShopListing): number;
}

// `sizes` by slug, as above. A slug the catalog does not have is skipped, so a size taken out of
// the catalog does not break the rest of its product. The tests check that every slug above is
// there (mock.spec.ts), so a typo does not quietly make two products of one
export function createGrouping(
  catalog: readonly ShopListing[],
  sizes: readonly (readonly string[])[],
): Grouping {
  const bySlug = new Map(catalog.map((listing) => [listing.slug, listing]));
  const siblings = new Map<string, readonly ShopListing[]>();
  for (const slugs of sizes) {
    const group = slugs.flatMap((slug) => bySlug.get(slug) ?? []);
    for (const listing of group) siblings.set(listing.id, group);
  }
  const siblingsOf = (listing: ShopListing) => siblings.get(listing.id) ?? [listing];
  return {
    siblingsOf,
    // indexOf by id, not by object: a product page's listing is a copy of the card (products.ts)
    positionOf: (listing) => siblingsOf(listing).findIndex((size) => size.id === listing.id),
  };
}

// On sale, as the offer filter and the API's on_sale count it: a ribbon or a struck-out price
function onSale(listing: ShopListing): boolean {
  return listing.discount !== null || listing.compareAtPrice !== null;
}

// The face rule of 29b.4: in stock before out of stock, then on sale before not, then the first
// size. The id last, as in the API, so two equal sizes always give the same face
function faceOrder(grouping: Grouping): (a: ShopListing, b: ShopListing) => number {
  return (a, b) =>
    Number(b.inStock) - Number(a.inStock) ||
    Number(onSale(b)) - Number(onSale(a)) ||
    grouping.positionOf(a) - grouping.positionOf(b) ||
    a.id.localeCompare(b.id);
}

// One card per product among `matching` (the listings a filter kept): the best of each product's
// matching sizes by the face rule. The faces keep the order they had in `matching`, so the caller's
// own sort still decides the page's order, as the API sorts after it picks the faces. A product's
// face is picked among the sizes that match only: a price filter of ৳100–৳500 on a tea sold at
// ৳650 (1 kg) and ৳340 (500 g) shows the 500 g card
export function facesOf(matching: readonly ShopListing[], grouping: Grouping): ShopListing[] {
  const order = faceOrder(grouping);
  const best = new Map<ShopListing, ShopListing>();
  for (const listing of matching) {
    // The product's first size stands for the product: every size of it has the same one
    const product = grouping.siblingsOf(listing)[0] ?? listing;
    const kept = best.get(product);
    if (kept === undefined || order(listing, kept) < 0) best.set(product, listing);
  }
  const faces = new Set(best.values());
  return matching.filter((listing) => faces.has(listing));
}

// The chip's words: the pack size, else the name. The API's second choice, a variant's option
// values ("Red / XL"), does not exist in the mock: every mock listing has a pack size
function chipLabel(listing: ShopListing): string {
  const pack = listing.packSize.trim();
  return pack !== '' ? pack : listing.name;
}

// The card's chips, as the API's optionsFor(): none for a product with one size; else every size
// in the variants' order, at most SHOP_LISTING_OPTIONS_MAX, always with the card's own (a card
// whose own size is not among its chips could not show which one is picked). Every size, also
// those the filter dropped, so a shopper who filtered by price can still pick the 1 kg
export function optionsOf(card: ShopListing, grouping: Grouping): ShopListingOption[] {
  const siblings = grouping.siblingsOf(card);
  if (siblings.length < 2) return [];
  const others = siblings
    .filter((size) => size.id !== card.id)
    .slice(0, SHOP_LISTING_OPTIONS_MAX - 1)
    .map((size) => size.id);
  const kept = new Set([card.id, ...others]);
  return siblings
    .filter((size) => kept.has(size.id))
    .map((size) => ({
      listingId: size.id,
      slug: size.slug,
      label: chipLabel(size),
      price: size.price,
      compareAtPrice: size.compareAtPrice,
      discount: size.discount,
      inStock: size.inStock,
    }));
}

// A card with its chips. A new object: the catalog's cards keep `options: []`, which the ungrouped
// answers send
export function withOptions(card: ShopListing, grouping: Grouping): ShopListing {
  return { ...card, options: optionsOf(card, grouping) };
}
```

- **`mockProductSizes` uses only listings the catalog already has.** The mock already sold several sizes of most
  products (four Sprite bottles, four packs of Mirzapore tea). A new listing would have changed Classic's lists, its
  e2e tests and the guard's pictures. A twin pack, a gift box and the tea bags stay products of their own, as a shop
  would set them up in the ERP.
- **The order of a list is the variants' order** (the API's `position`). Chips follow it, and the face rule uses it
  last.
- **`createGrouping()`** makes the lookups once, so a page of cards costs map lookups, not a scan of the catalog for
  every card. A slug the catalog does not have is skipped, so one removed size does not break the rest; a unit test
  checks that every slug is real, so a typo cannot quietly split a product in two.
- **`positionOf()` compares ids, not objects**: the product page's listing is a copy of the card (`products.ts`), so
  `indexOf()` on the object would answer `-1`.
- **`facesOf()` is the API's face rule**: in stock first, then on sale, then the first size, then the id (so two equal
  sizes always give the same face). It picks the face among the sizes that **match the filter** only, and keeps the
  faces in the order they came in, so the caller's sort still decides the page's order, as the API sorts after it picks
  the faces.
- **`optionsOf()` is the API's `optionsFor()`**: no chips for a product with one size; else every size (also those the
  filter dropped, so a shopper who filtered by price can still pick another size), at most 8, always with the card's
  own, because a card whose own size is not among its chips could not show which one is picked.
- **`chipLabel()`**: the pack size, else the name. The API's middle choice, a variant's option values, does not exist in
  the mock: every mock listing has a pack size.
- **`withOptions()` returns a new object**, so the catalog's own cards keep `options: []`, which the plain answers send.

```diff
@@ -8,6 +8,8 @@ import {
   type ShopSort,
 } from '@omnivo/contracts';
 
+import { facesOf, withOptions, type Grouping } from './groups';
+
 // Step 26d: the mock's category and search pages, worked out the way the real API will: filter,
 // sort, then cut one page. What the mock reads, in one object like QuoteContext, so a test can give
 // it a small catalog of its own
@@ -17,6 +19,8 @@ export interface BrowseContext {
   categories: ShopCategory[];
   // SKUs by listing id: a card has no SKU, but the search looks in it
   skus: ReadonlyMap<string, string>;
+  // Step 29b.6: which listings are sizes of one product, for group=product (groups.ts)
+  grouping: Grouping;
 }
 
 // The mock's cursor is the number of cards already shown, in base64url like the API's cursors. The
@@ -115,13 +119,19 @@ function matches(
   // compareMoney, never Number or a string compare: a price may have paisa ("339.50")
   if (query.minPrice !== null && compareMoney(listing.price, query.minPrice) < 0) return false;
   if (query.maxPrice !== null && compareMoney(listing.price, query.maxPrice) > 0) return false;
+  // Step 29b.6: the badge chip ("Organic"), as the API's `= ANY(badges)` (29b.3)
+  if (query.badge !== null && !listing.badges.includes(query.badge)) return false;
   if (words !== null) {
-    // The name, the category trail and the SKU, joined with a line break: no word holds one after
-    // the split, so a word never matches across two fields
+    // The name, the second name (step 29b.6: the API searches it since 29b.3), the category trail
+    // and the SKU, joined with a line break: no word holds one after the split, so a word never
+    // matches across two fields
     const text = fold(
-      [listing.name, ...(trails.get(listing.categoryId) ?? []), skus.get(listing.id) ?? ''].join(
-        '\n',
-      ),
+      [
+        listing.name,
+        listing.altName ?? '',
+        ...(trails.get(listing.categoryId) ?? []),
+        skus.get(listing.id) ?? '',
+      ].join('\n'),
     );
     if (!words.every((word) => text.includes(word))) return false;
   }
@@ -155,14 +165,24 @@ export function listListings(
   const words = searchWords(query.q);
   const trails = categoryTrails(context.categories);
   // filter() makes a new array, so sort() never reorders the catalog itself
-  const found = context.catalog
+  const matching = context.catalog
     .filter((listing) => ids === null || ids.has(listing.categoryId))
-    .filter((listing) => matches(listing, query, words, trails, context.skus))
-    .sort(ORDERS[query.sort]);
+    .filter((listing) => matches(listing, query, words, trails, context.skus));
+  // Step 29b.6: grouped, the faces first (filters on the sizes, then one card per product), and
+  // then the sort, so "Price: low to high" sorts by the price the card shows, as in the API. The
+  // faces keep catalog order, so "Newest" still needs no work. The cursor stays an offset into
+  // this list: unlike the API's, a grouped cursor is not refused on a plain page, because a mock
+  // server never changes its design while it runs
+  const found = (query.group ? facesOf(matching, context.grouping) : matching).sort(
+    ORDERS[query.sort],
+  );
 
   const end = offset + SHOP_PAGE_SIZE;
+  const items = found.slice(offset, end);
   return {
-    items: found.slice(offset, end),
+    // Chips only for the page's own cards, and only when grouped: a plain answer keeps the
+    // catalog's `options: []`, so Classic's cards are the objects they always were
+    items: query.group ? items.map((card) => withOptions(card, context.grouping)) : items,
     nextCursor: end < found.length ? encodeCursor(end) : null,
   };
 }
```

- **The badge filter and the second name in the search** were left out of the mock in 29b.3; the API has had both
  since then. They are here now, so the mock never teaches a page something the API would not do.
- **Grouped, the faces come before the sort**, so "Price: low to high" sorts by the price the card shows, as in the API.
- **The mock's cursor stays an offset** into the list it pages. The API's grouped cursor has its own shape and is
  refused on a plain list; the mock does not copy that, because a mock server never changes its design while it runs.
- **Chips only for the page's own cards, and only when grouped**: a plain answer is still made of the catalog's own
  objects, so Classic's cards are exactly what they were.

```diff
@@ -1,5 +1,6 @@
 import type { ShopListing, ShopProduct, ShopProductPage } from '@omnivo/contracts';
 
+import { createGrouping, mockProductSizes, optionsOf } from './groups';
 import {
   diabeticListings,
   featuredListings,
@@ -135,6 +136,9 @@ export const mockCatalog: ShopListing[] = [
 // shows it), so the mock keeps them beside the catalog; only the design's product has one
 export const mockSkus: ReadonlyMap<string, string> = new Map([[neemListing.id, NEEM_SKU]]);
 
+// Step 29b.6: the catalog's sizes, for the grouped answers and the product page's chips
+export const mockGrouping = createGrouping(mockCatalog, mockProductSizes);
+
 const RELATED_MAX = 12;
 
 // `now` is a parameter so a test can fix the clock. The mock's sale always ends 1 day 12 hours
@@ -146,6 +150,9 @@ export function mockProductPage(slug: string, now: Date): ShopProductPage | null
       product: {
         ...neemProduct,
         saleUntil: new Date(now.getTime() + SALE_LEFT_MS).toISOString(),
+        // Step 29b.6: a product page always has its sizes, whatever the design, as the API's
+        // (29b.4). Classic does not draw them
+        options: optionsOf(neemListing, mockGrouping),
       },
       // The design's "Related Products" row is the Himalaya shelf of the home page, then the rest
       // of the category: Figma's row has more than its five cards (the right arrow is on), and
@@ -173,6 +180,8 @@ export function mockProductPage(slug: string, now: Date): ShopProductPage | null
       unitName: 'Piece',
       descriptionHtml: '',
       seo: { title: found.name, description: '' },
+      // Step 29b.6: its sizes, as on the design's product page above
+      options: optionsOf(found, mockGrouping),
     },
     // The same category, as the real API will choose them, without the product itself
     related: mockCatalog
```

The product pages get their sizes for every design, as the API's do (29b.4). Classic does not draw them, so its pages
do not change. The related row stays plain, like the API's.

```diff
@@ -1,5 +1,7 @@
-import type { ShopHome } from '@omnivo/contracts';
+import type { ShopHome, ShopListing } from '@omnivo/contracts';
 
+import { listListings, type BrowseContext } from './browse';
+import { withOptions, type Grouping } from './groups';
 import { diabeticListings, featuredListings, himalayaListings, trendingListings } from './listings';
 
 // Step 26a: the home page of the Figma design, top to bottom
@@ -65,3 +67,61 @@ export const mockHome = {
   tiles: [],
   spotlight: null,
 } satisfies ShopHome;
+
+// Step 29b.6: a collection row, grouped as the API does it (29b.4): the tenant's picks stay the
+// cards (a collection is the tenant's choice, so no face rule here), a second pick of a product
+// already in the row is dropped, and each card gets its chips
+function groupedRow(listings: readonly ShopListing[], grouping: Grouping): ShopListing[] {
+  const products = new Set<string>();
+  return listings
+    .filter((listing) => {
+      // The product's first size stands for the product, as in groups.ts
+      const product = (grouping.siblingsOf(listing)[0] ?? listing).id;
+      if (products.has(product)) return false;
+      products.add(product);
+      return true;
+    })
+    .map((listing) => withOptions(listing, grouping));
+}
+
+// Step 29b.6: the home page for ShopSource.home({ group }). Plain: the design's page above, the
+// same object as before step 29. Grouped (a design with variant_chips): the grid is the start of
+// /c/all grouped, as the API makes its grid from /c/all's first page (decision 18), cut to the
+// design's five cards; and the collections are grouped rows. The mock has no spotlight to group
+export function mockHomeOf(group: boolean, context: BrowseContext): ShopHome {
+  if (!group) return mockHome;
+  // No cursor, so the mock never answers null here; `?? []` only satisfies the type
+  const grid =
+    listListings(
+      {
+        category: null,
+        q: null,
+        sort: 'newest',
+        minPrice: null,
+        maxPrice: null,
+        inStock: false,
+        offer: false,
+        badge: null,
+        group: true,
+        cursor: null,
+      },
+      context,
+    )?.items ?? [];
+  const featured = grid.slice(0, mockHome.featured.length);
+  return {
+    ...mockHome,
+    featured,
+    hasMoreFeatured: grid.length > featured.length,
+    blocks: mockHome.blocks.map((block) =>
+      block.kind === 'collection'
+        ? {
+            ...block,
+            collection: {
+              ...block.collection,
+              listings: groupedRow(block.collection.listings, context.grouping),
+            },
+          }
+        : block,
+    ),
+  };
+}
```

- **Plain, `mockHomeOf()` answers the same `mockHome` object** as before step 29.
- **Grouped, the grid is the start of `/c/all` grouped**, as the API builds its grid from the first page of `/c/all`
  (26f's decision 18), cut to the mock's five cards.
- **A collection keeps the tenant's picks as its cards** (no face rule: the row is the tenant's choice), drops a second
  pick of a product already in the row, and gives each card its chips, as the API does in 29b.4.

```diff
@@ -10,10 +10,10 @@ import type { ShopSource } from '../types';
 import { listListings, type BrowseContext } from './browse';
 import { mockCheckoutSettings, mockCoupons } from './checkout';
 import { mockDemoOrders } from './demo-orders';
-import { mockHome } from './home';
+import { mockHomeOf } from './home';
 import { createOrderBook, MOCK_CODE, type MockDemoOrder } from './orders';
 import { mockTextPages } from './pages';
-import { mockCatalog, mockProductPage, mockSkus } from './products';
+import { mockCatalog, mockGrouping, mockProductPage, mockSkus } from './products';
 import { quoteCart, type QuoteContext } from './quote';
 import { createRateLimiter } from './rate-limit';
 import { mockCategories, mockShop } from './shop';
@@ -40,6 +40,8 @@ export const mockBrowseContext: BrowseContext = {
   catalog: mockCatalog,
   categories: mockCategories,
   skus: mockSkus,
+  // Step 29b.6
+  grouping: mockGrouping,
 };
 
 // Step 26c: a mock source with its own order book and clock. The shop uses one (mockSource below);
@@ -66,7 +68,7 @@ export function createMockSource(
   return {
     shop: () => Promise.resolve(mockShop),
     categories: () => Promise.resolve(mockCategories),
-    home: () => Promise.resolve(mockHome),
+    home: ({ group }) => Promise.resolve(mockHomeOf(group, mockBrowseContext)),
     product: (slug) => Promise.resolve(mockProductPage(slug, now())),
     quote: (request) => Promise.resolve(quoteCart(request, context())),
     listings: (query) => Promise.resolve(listListings(query, mockBrowseContext)),
```

```diff
@@ -26,7 +26,8 @@ export function listing(product: MockProduct): ShopListing {
     id: `lst-${product.slug}`,
     slug: product.slug,
     name: product.name,
-    // Step 29b: the mock's cards have no second name and no sizes; 29b.6 gives Bento's mock its own
+    // Step 29b: the mock's cards have no second name (29c gives Bento's mock its own), and no
+    // chips here: the grouped answers add them (groups.ts, step 29b.6)
     altName: null,
     packSize: product.packSize,
     images: [{ url: `/mock/products/${product.photo ?? product.slug}.png`, alt: product.name }],
```

The mock source passes the grouping to the browse context and answers `home({ group })`. The comment in `listings.ts`
now says that the second names come with 29c's Bento mock.

##### Tests

```diff
@@ -1,4 +1,8 @@
-import { shopListingQuerySchema, type ShopListingQuery } from '@omnivo/contracts';
+import {
+  shopListingQuerySchema,
+  type ShopDesignId,
+  type ShopListingQuery,
+} from '@omnivo/contracts';
 import { describe, expect, it } from 'vitest';
 
 import {
@@ -9,8 +13,13 @@ import {
   readListingQuery,
 } from './listing-query';
 
-function read(search: string, category: string | null = 'cosmetics'): ShopListingQuery {
-  return readListingQuery(category, new URLSearchParams(search));
+// Classic unless a test says otherwise: most rules here are the same for every design
+function read(
+  search: string,
+  category: string | null = 'cosmetics',
+  design: ShopDesignId = 'classic',
+): ShopListingQuery {
+  return readListingQuery(category, new URLSearchParams(search), design);
 }
 
 const PLAIN: ShopListingQuery = {
@@ -136,7 +145,38 @@ describe('listingHref', () => {
     const query = read('q=হলুদ গুঁড়া&sort=price_asc&min=10&stock=1');
     const href = listingHref(query);
     const url = new URL(href, 'https://shop.example');
-    expect(readListingQuery('cosmetics', url.searchParams)).toEqual(query);
+    expect(readListingQuery('cosmetics', url.searchParams, 'classic')).toEqual(query);
+  });
+});
+
+// Step 29b.6: what the shop's design changes in the query
+describe('readListingQuery by design', () => {
+  it('keeps a Classic shop on the plain list, whatever the address says', () => {
+    // No badge chip and no size chips in Classic: a typed ?badge= or ?group= changes nothing, so
+    // its answers stay those of before step 29
+    expect(read('badge=most_picked&group=product')).toEqual(PLAIN);
+  });
+
+  it('groups a Bento shop and reads its badge chip', () => {
+    expect(read('badge=organic', 'cosmetics', 'bento')).toEqual({
+      ...PLAIN,
+      badge: 'organic',
+      group: true,
+    });
+    // A badge this shop does not know is no filter, like an unknown sort
+    expect(read('badge=organik', 'cosmetics', 'bento').badge).toBeNull();
+  });
+
+  it('writes the badge into the address, never the grouping', () => {
+    const query = read('badge=seasonal&sort=name', 'cosmetics', 'bento');
+    const href = listingHref(query, { cursor: 'bW9jazoyMA' });
+    expect(href).toBe('/c/cosmetics?sort=name&badge=seasonal&cursor=bW9jazoyMA');
+    // And the link reads back as the same query, chips and all
+    const url = new URL(href, 'https://shop.example');
+    expect(readListingQuery('cosmetics', url.searchParams, 'bento')).toEqual({
+      ...query,
+      cursor: 'bW9jazoyMA',
+    });
   });
 });
 
```

```diff
@@ -1,7 +1,7 @@
 import { describe, expect, it } from 'vitest';
 
 import { encodeCursor } from '../data/mock/browse';
-import { createMockSource } from '../data/mock/mock-source';
+import { createMockSource, withMockDesign } from '../data/mock/mock-source';
 import { loadListing, type ListingLoad } from './listing-page';
 import { listingHref } from './listing-query';
 
@@ -65,4 +65,28 @@ describe('loadListing', () => {
     const firstIds = first.page.items.map((item) => item.id);
     expect(second.page.items.some((item) => firstIds.includes(item.id))).toBe(false);
   });
+
+  // Step 29b.6: the query is read with the shop's design, and the page gets the shop with it
+  it('reads the address with the shop it hands back', async () => {
+    const plain = await load('all');
+    const badged = await load('all', 'badge=most_picked');
+    if (plain.kind !== 'found' || badged.kind !== 'found') throw new Error('expected lists');
+    expect(plain.shop.design.id).toBe('classic');
+    // Classic ignores the badge: the same cards
+    expect(badged.page.items.map((card) => card.id)).toEqual(
+      plain.page.items.map((card) => card.id),
+    );
+
+    const bento = await loadListing(
+      'all',
+      new URLSearchParams('badge=most_picked'),
+      withMockDesign(createMockSource(), 'bento'),
+    );
+    if (bento.kind !== 'found') throw new Error(`expected a list, got ${bento.kind}`);
+    expect(bento.shop.design.id).toBe('bento');
+    expect(bento.query).toMatchObject({ badge: 'most_picked', group: true });
+    expect(bento.page.items.every((card) => card.badges.includes('most_picked'))).toBe(true);
+    // Grouped: one card per product, some with sizes to pick
+    expect(bento.page.items.some((card) => card.options.length > 1)).toBe(true);
+  });
 });
```

- A Classic shop reads `?badge=most_picked&group=product` as the plain query; Bento reads the badge, drops an unknown
  one and always groups; a Bento link keeps the badge, never writes the grouping, and reads back as the same query.
- `loadListing()` hands back the shop it read with: on Classic a badge in the address gives the same cards; on Bento
  only badged cards, grouped, some with sizes.

```diff
@@ -9,6 +9,7 @@ import {
 import { describe, expect, it } from 'vitest';
 
 import { decodeCursor, encodeCursor, listListings } from './browse';
+import { createGrouping, mockProductSizes } from './groups';
 import { mockHome } from './home';
 import { mockBrowseContext } from './mock-source';
 import { mockCatalog } from './products';
@@ -178,3 +179,96 @@ describe('the mock cursor', () => {
     expect(page({ cursor: encodeCursor(1000) })).toEqual({ items: [], nextCursor: null });
   });
 });
+
+// Step 29b.6: the badge chip and the second name, as the API answers them since 29b.3
+describe('the mock badge filter and second names', () => {
+  it('keeps only the cards with the badge', () => {
+    const picked = everything({ badge: 'most_picked' });
+    expect(picked.length).toBeGreaterThan(0);
+    expect(picked.length).toBeLessThan(mockCatalog.length);
+    expect(picked.every((card) => card.badges.includes('most_picked'))).toBe(true);
+    // No mock card is organic yet: an empty list, not an error
+    expect(everything({ badge: 'organic' })).toEqual([]);
+  });
+
+  it('finds a word in the second name', () => {
+    // A context of its own: the mock's cards have no second names (29c gives Bento's mock some)
+    const named = mockCatalog.map((card) =>
+      card.slug === 'aci-pure-turmeric-200gm' ? { ...card, altName: 'হলুদ গুঁড়া' } : card,
+    );
+    const answer = listListings({ ...ALL, q: 'হলুদ' }, { ...mockBrowseContext, catalog: named });
+    // The 50gm has হলুদ in its own name; the 200gm only in its second name
+    expect(slugs(answer?.items ?? [])).toEqual([
+      'aci-pure-turmeric-200gm',
+      'aci-pure-holud-gura-50gm',
+    ]);
+  });
+});
+
+// Step 29b.6: group=product, the rules of the API's 29b.4
+describe('the mock grouped cards', () => {
+  const sprites = new Set(mockProductSizes[0]);
+
+  it('shows each product once, with every size as a chip', () => {
+    const cards = everything({ group: true });
+    const spriteCards = cards.filter((card) => sprites.has(card.slug));
+    expect(spriteCards).toHaveLength(1);
+    expect(spriteCards[0]?.options.map((option) => option.label)).toEqual([
+      '250ml',
+      '500ml',
+      '1.25ltr',
+      '2.25ltr',
+    ]);
+    // One card per product: the sizes of every group are gone but one, the rest are untouched
+    const grouped = mockProductSizes.reduce((sum, slugs) => sum + slugs.length - 1, 0);
+    expect(cards).toHaveLength(mockCatalog.length - grouped);
+    expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
+    // A product with one size has no chips
+    expect(cards.find((card) => card.slug === 'davidoff-espresso-coffee')?.options).toEqual([]);
+  });
+
+  it('picks the face in stock, then on sale, then the first size', () => {
+    // Sprite 500ml is the only size with a ribbon (the home page's card), so it is the face,
+    // though 250ml comes first
+    const face = everything({ group: true }).find((card) => sprites.has(card.slug));
+    expect(face?.slug).toBe('sprite-cold-drink-500ml');
+    // Stock comes before the sale: with the 500ml sold out, the face is the first size in stock
+    const soldOut = mockCatalog.map((card) =>
+      card.slug === 'sprite-cold-drink-500ml' ? { ...card, inStock: false } : card,
+    );
+    const context = {
+      ...mockBrowseContext,
+      catalog: soldOut,
+      grouping: createGrouping(soldOut, mockProductSizes),
+    };
+    const items = listListings({ ...ALL, group: true, q: 'sprite' }, context)?.items ?? [];
+    expect(slugs(items)).toEqual(['sprite-cold-drink-250ml']);
+  });
+
+  it('filters on the sizes, and still offers every size', () => {
+    // Only the 2.25ltr costs ৳100 or more, so it is the face, out of stock as it is; the chips
+    // still name all four, so the shopper can pick a bottle that is in stock
+    const cards = everything({ group: true, minPrice: '100' }).filter((card) =>
+      sprites.has(card.slug),
+    );
+    expect(cards.map((card) => card.slug)).toEqual(['sprite-cold-drink-2-25ltr']);
+    expect(cards[0]?.options).toHaveLength(4);
+  });
+
+  it('sorts by the price the card shows, and pages over products', () => {
+    const cards = everything({ group: true, sort: 'price_asc' });
+    for (let index = 1; index < cards.length; index += 1) {
+      const [before, after] = [cards[index - 1], cards[index]];
+      if (before !== undefined && after !== undefined) {
+        expect(compareMoney(before.price, after.price)).toBeLessThanOrEqual(0);
+      }
+    }
+    expect(page({ group: true }).items).toHaveLength(SHOP_PAGE_SIZE);
+  });
+
+  it('leaves a plain list as it was', () => {
+    // The catalog's own objects, no chips: a Classic shop's answers do not change
+    expect(page().items.every((card) => card.options.length === 0)).toBe(true);
+    expect(page().items[0]).toBe(mockCatalog[0]);
+  });
+});
```

```diff
@@ -6,7 +6,9 @@ import {
 } from '@omnivo/contracts';
 import { describe, expect, it } from 'vitest';
 
-import { mockHome } from './home';
+import { mockProductSizes } from './groups';
+import { mockHome, mockHomeOf } from './home';
+import { mockBrowseContext } from './mock-source';
 import { mockCatalog, mockProductPage } from './products';
 import { mockCategories, mockShop } from './shop';
 
@@ -80,3 +82,40 @@ describe('the mock product pages', () => {
     expect(page?.product.images).toHaveLength(4);
   });
 });
+
+// Step 29b.6: the sizes the grouped answers and the product pages use (groups.ts)
+describe('the mock sizes', () => {
+  const now = new Date('2026-11-11T10:00:00+06:00');
+
+  it('names only listings the catalog has, each in one product', () => {
+    // A typo would quietly make two products of one, which no type check sees
+    const slugs = new Set(mockCatalog.map((listing) => listing.slug));
+    const named = mockProductSizes.flat();
+    for (const slug of named) expect(slugs).toContain(slug);
+    expect(new Set(named).size).toBe(named.length);
+  });
+
+  it('gives a product page its sizes, and a one-size product none', () => {
+    const page = mockProductPage('sprite-cold-drink-1-25ltr', now);
+    expect(page?.product.options.map((option) => option.slug)).toEqual(mockProductSizes[0]);
+    expect(mockProductPage('davidoff-espresso-coffee', now)?.product.options).toEqual([]);
+    // The related row stays plain, as the API's
+    expect(page?.related.every((card) => card.options.length === 0)).toBe(true);
+  });
+
+  it('groups the home page only when asked', () => {
+    expect(mockHomeOf(false, mockBrowseContext)).toBe(mockHome);
+    const grouped = mockHomeOf(true, mockBrowseContext);
+    expect(() => shopHomeSchema.parse(grouped)).not.toThrow();
+    expect(grouped.featured).toHaveLength(mockHome.featured.length);
+    expect(grouped.featured.some((card) => card.options.length > 1)).toBe(true);
+    for (const block of grouped.blocks) {
+      if (block.kind !== 'collection') continue;
+      // One card per product in a row: a chip list's first size stands for its product
+      const products = block.collection.listings.map(
+        (card) => card.options[0]?.listingId ?? card.id,
+      );
+      expect(new Set(products).size).toBe(products.length);
+    }
+  });
+});
```

- The badge filter; a word found only in a second name (a context of its own, because the mock's cards have none).
- Grouped: one card per product, with all its sizes as chips; the number of cards is the catalog minus the sizes
  folded away; a one-size product has no chips.
- The face rule: Sprite 500ml (the only size on sale) is the face; with it sold out (a catalog of the test's own), the
  first size in stock is. Without that second case, taking stock out of the rule was not caught: no mock product has
  an on-sale size that is out of stock.
- A price filter that only the 2.25ltr passes shows that bottle, with all four chips.
- A plain list is the catalog's own objects with no chips.
- Every slug in `mockProductSizes` is real and in one product only; a product page has its sizes and plain related
  cards; the grouped home page passes the contract and has one card per product in each row.

```diff
@@ -1,5 +1,6 @@
 import {
   listingQueryFromParams,
+  publicHomeParamsSchema,
   publicListingParamsSchema,
   SHOP_CLIENT_ADDRESS_HEADER,
   SHOP_HOST_HEADER,
@@ -96,7 +97,11 @@ function fakeApi(data: ShopSource = createMockSource()) {
     }
     if (path === '/shop') return Response.json(await data.shop());
     if (path === '/categories') return Response.json(await data.categories());
-    if (path === '/home') return Response.json(await data.home());
+    // Step 29b.6: the home page's one query, read with the route's own schema like /listings
+    if (path === '/home') {
+      const params = publicHomeParamsSchema.parse(Object.fromEntries(url.searchParams));
+      return Response.json(await data.home({ group: params.group === 'product' }));
+    }
     if (path === '/checkout-settings') return Response.json(await data.checkoutSettings());
     if (path === '/listings') {
       const params = publicListingParamsSchema.parse(Object.fromEntries(url.searchParams));
@@ -199,7 +204,7 @@ describe('the API source', () => {
     const { source, api } = setup();
     expect(await source.shop()).toEqual(mockShop);
     expect(await source.categories()).toEqual(mockCategories);
-    expect(await source.home()).toEqual(mockHome);
+    expect(await source.home({ group: false })).toEqual(mockHome);
     expect(api.paths()).toEqual(['/public/v1/shop', '/public/v1/categories', '/public/v1/home']);
     expect(api.requests.every((request) => request.headers.get(SHOP_HOST_HEADER) === HOST)).toBe(
       true,
@@ -240,6 +245,32 @@ describe('the API source', () => {
     ]);
   });
 
+  // Step 29b.6: what a design with variant_chips (or the badge chips) sends. A plain home page and
+  // a plain list keep their plain addresses (the tests above), so a Classic shop's cache entries
+  // are the ones it always had
+  it('asks for grouped cards and a badge only when the query says so', async () => {
+    const { source, api } = setup();
+    const home = await source.home({ group: true });
+    // The grid's cards came back with their sizes
+    expect(home.featured.some((card) => card.options.length > 1)).toBe(true);
+    await source.listings({
+      category: null,
+      q: null,
+      sort: 'newest',
+      minPrice: null,
+      maxPrice: null,
+      inStock: false,
+      offer: false,
+      badge: 'most_picked',
+      group: true,
+      cursor: null,
+    });
+    expect(api.paths()).toEqual([
+      '/public/v1/home?group=product',
+      '/public/v1/listings?badge=most_picked&group=product',
+    ]);
+  });
+
   it('starts a list again for a cursor the API did not make', async () => {
     const { source } = setup();
     const page = await source.listings({
@@ -346,7 +377,7 @@ describe('the API source', () => {
           });
         }),
     });
-    await expect(createApiSource(hung).home()).rejects.toBeInstanceOf(ShopApiError);
+    await expect(createApiSource(hung).home({ group: false })).rejects.toBeInstanceOf(ShopApiError);
   });
 });
 
```

The fake `/public/v1` reads the home page's query with the route's own schema, like `/listings`. The new test shows
the exact addresses the API source asks for: `/public/v1/home?group=product` and
`/public/v1/listings?badge=most_picked&group=product`. The tests above it still show that a plain home page and a plain
list keep their plain addresses.

##### The `bento` Playwright project

```diff
@@ -3,6 +3,9 @@ import { defineConfig, devices } from '@playwright/test';
 // Step 26e: the storefront's own Playwright tests, on the built server (decision 8). Its own port:
 // the shop's `pnpm dev` (4321) and the ERP app's tests (4173, 4174) can run at the same time.
 const PORT = 4331;
+// Step 29b.6: the same build started again with SHOP_MOCK_DESIGN=bento, for the tests in e2e/bento/
+// (docs/step-29-storefront-designs.en.md, 9.5, moved here from 29c)
+const BENTO_PORT = 4332;
 
 export default defineConfig({
   testDir: '.',
@@ -20,24 +23,55 @@ export default defineConfig({
   },
   // The two widths the storefront is drawn for (CLAUDE.md → Storefront shape and layout): Figma's
   // 1440px desktop, and a 390px phone, below `md`, where the phone layout applies
+  // Step 29b.6: the Classic projects leave e2e/bento/ out, so the Classic suite stays what it was
   projects: [
     {
       name: 'desktop',
+      testIgnore: 'bento/**',
       use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
     },
-    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
+    {
+      name: 'phone',
+      testIgnore: 'bento/**',
+      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
+    },
+    // Step 29b.6: a mock shop in the Bento design, at the desktop width. 29c adds its phone width
+    // when Bento draws its own pages
+    {
+      name: 'bento',
+      testDir: './bento',
+      use: {
+        ...devices['Desktop Chrome'],
+        viewport: { width: 1440, height: 900 },
+        baseURL: `http://127.0.0.1:${String(BENTO_PORT)}`,
+      },
+    },
   ],
   // The built server, as staging runs it (`node dist/server/entry.mjs`), not `astro dev`: the
   // cookies are Secure only in a build (src/server/cookies.ts), and `astro dev` adds its own
   // toolbar and scripts to every page. `astro build` without `astro check`: the type check is its
   // own CI step. The mock source answers, so no API, database or Docker is needed
-  webServer: {
-    command: 'pnpm exec astro build && node dist/server/entry.mjs',
-    cwd: '..',
-    env: { HOST: '127.0.0.1', PORT: String(PORT) },
-    url: `http://127.0.0.1:${String(PORT)}`,
-    // Room for the build on a slow CI runner: it takes a few seconds on a laptop
-    timeout: 180_000,
-    reuseExistingServer: !process.env.CI,
-  },
+  webServer: [
+    {
+      command: 'pnpm exec astro build && node dist/server/entry.mjs',
+      cwd: '..',
+      env: { HOST: '127.0.0.1', PORT: String(PORT) },
+      url: `http://127.0.0.1:${String(PORT)}`,
+      // Room for the build on a slow CI runner: it takes a few seconds on a laptop
+      timeout: 180_000,
+      reuseExistingServer: !process.env.CI,
+    },
+    // Step 29b.6: no build here. Playwright starts the servers one after the other, each once the
+    // one before answers, so the build above is done; a second `astro build` at the same time
+    // would write the same dist/ folder twice. SHOP_MOCK_DESIGN is read when the server starts
+    // (astro.config.ts), so one build serves both designs
+    {
+      command: 'node dist/server/entry.mjs',
+      cwd: '..',
+      env: { HOST: '127.0.0.1', PORT: String(BENTO_PORT), SHOP_MOCK_DESIGN: 'bento' },
+      url: `http://127.0.0.1:${String(BENTO_PORT)}`,
+      timeout: 60_000,
+      reuseExistingServer: !process.env.CI,
+    },
+  ],
 });
```

```diff
@@ -6,5 +6,5 @@
     "types": ["node"],
     "noEmit": true
   },
-  "include": ["*.ts"]
+  "include": ["*.ts", "bento/*.ts"]
 }
```

- **The Classic projects leave `e2e/bento/` out** (`testIgnore`), so the Classic suite runs exactly what it ran before.
- **The second server does not build.** Playwright starts the servers one after the other, each once the one before
  answers, so the first server's `astro build` is done when the second starts. Two builds at once would write the same
  `dist/` folder twice. `SHOP_MOCK_DESIGN` is read when the server starts (`astro.config.ts`), so one build serves both
  designs.
- **Desktop width only for now.** 29c adds the phone width when Bento draws its own pages.
- **No new CI step**: CI's `pnpm --filter @omnivo/shop test:e2e` runs every project of this config, `bento` included.
  9.5's separate `--project bento` step is not needed.
- `e2e/tsconfig.json` now includes `bento/*.ts`, so `pnpm --filter @omnivo/shop typecheck` checks the new folder too.

```ts
import { expect, test } from '@playwright/test';

// Step 29b.6: what the shop does with 29b's shared data before Bento draws its own pages (29c).
// These run on the `bento` project (SHOP_MOCK_DESIGN=bento, port 4332), where every page still
// draws Classic's parts. Each test also opens the Classic server (port 4331, started by the same
// config) with the same address, to show that a Classic shop answers as it did before step 29

const CLASSIC = 'http://127.0.0.1:4331';

test('a product with sizes names its first size as the page to keep', async ({ page, baseURL }) => {
  await page.goto('/p/sprite-cold-drink-1-25ltr');
  // A whole address on the shop's own host, never a path alone
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    `${baseURL ?? ''}/p/sprite-cold-drink-250ml`,
  );
  // A product with one size has no canonical link
  await page.goto('/p/davidoff-espresso-coffee');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  // Classic never adds one
  await page.goto(`${CLASSIC}/p/sprite-cold-drink-1-25ltr`);
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
});

test('a list shows one card per product', async ({ page }) => {
  await page.goto('/search?q=sprite');
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(1);
  // Classic: each of the four bottles is a card of its own
  await page.goto(`${CLASSIC}/search?q=sprite`);
  await expect(page.getByRole('main').getByRole('article')).toHaveCount(4);
});

test('the badge in the address filters the list and stays in its links', async ({ page }) => {
  await page.goto('/c/all?badge=most_picked');
  const cards = page.getByRole('main').getByRole('article');
  await expect(cards.first()).toBeVisible();
  for (const card of await cards.all()) await expect(card).toContainText('Most Picked');
  // A choice made on the page keeps the badge (listingHref)
  const filters = page.getByRole('navigation', { name: 'Filter the products' });
  await filters.getByRole('button', { name: 'Sort By' }).click();
  await page.getByRole('link', { name: 'Price: low to high' }).click();
  await expect(page).toHaveURL('/c/all?sort=price_asc&badge=most_picked');

  // Classic has no badge chip, so the address's badge changes nothing: the whole first page,
  // with cards that are not Most Picked
  await page.goto(`${CLASSIC}/c/all?badge=most_picked`);
  const classicCards = page.getByRole('main').getByRole('article');
  await expect(classicCards).toHaveCount(20);
  await expect(classicCards.filter({ hasNotText: 'Most Picked' }).first()).toBeVisible();
});
```

Each test opens the Bento server and then the Classic server (`http://127.0.0.1:4331`, started by the same config) with
the same address:

- `/p/sprite-cold-drink-1-25ltr` names `/p/sprite-cold-drink-250ml` as canonical, as a whole address on Bento; a
  one-size product has none; Classic has none.
- `/search?q=sprite` is one card on Bento and four on Classic.
- `/c/all?badge=most_picked` shows only Most Picked cards on Bento, and a sort chosen there keeps the badge; on Classic
  the same address is the whole first page of 20, with cards that are not Most Picked.

### 8.1 Variant chips (`variant_chips`)

**What:** a card shows one product with its sizes as chips ("250 g", "500 g", "1 kg"), each with its own price,
stock and sale. Picking a chip changes the price and what "Add" puts in the cart.

**Data:** no new column or table. Today a listing is one variant, and the sizes of one product are already several
listings with the same `product_id` (`storefront_listings_product_idx`). A chip is a sibling listing. One grant
(found while building 29b.4): `omnivo_public` reads only a column list of `product_variants` (0064), without
`position` (the chips' order) and `option_values` (a chip's words when there is no pack size), so 29b.4 adds
`0103_storefront-variant-chips.sql` with `GRANT SELECT (position, option_values) ON product_variants TO omnivo_public`.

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

- `0101_storefront-design-data.sql` (generated), `0102_storefront-design-data-rules.sql` (indexes, checks, RLS,
  grants) and, with 29b.4, `0103_storefront-variant-chips.sql` (two columns of `product_variants` for
  `omnivo_public`). All additive.
- Contract unit tests: each new default; tolerant enums; tile contrast; highlight must be a substring.
- API: grouped and ungrouped answers on the same data (ungrouped equals the 29a answer); the face rule; a filter that
  matches only one size; cursor paging over groups; spotlight with a draft listing; tiles never in `blocks`;
  `storefront.tenant-leak.int.spec.ts` covers the new table and the spotlight.
- ERP e2e (mock): a Classic shop shows none of the new editors.
- The Classic guard passes; the shop e2e suite passes unchanged.

**Finish run (2026-12-07):** every CI check ran once on the finished 29b code, and all passed: format, build, lint,
typecheck, unit tests, bundle size, OpenAPI, boundaries, the API's integration and tenant-leak tests, and the e2e
suites of the app, the PWA, the shop (Classic and `bento`), the admin console and the website. On the first app e2e
run, 12 of 551 tests timed out because the machine was very busy. All 12 passed when run again on their own.

---

## 9. Sub-step 29c: the Bento design in the shop

Since way A was chosen (8.0), `'bento'` is already in `SHOP_DESIGN_IDS`, with this registry entry and a
`case 'bento':` in every dispatcher (29b.2). Each of those cases returns Classic's part for now. 29c replaces them with
Bento's own layout and bodies. Do not add the entry again; it looks like this (shortened here, see 29b.2 for the
whole file):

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

**Parts built so far (2026-12-07):** 29c is built part by part in a copy of the repo on top of `0e66242`, and each
part's code is shown below as it was checked (copied by a script, not typed again). The plan of the parts is in
[step-29c-bento-pages.en.md](step-29c-bento-pages.en.md) and this section's 9.1–9.5 notes; the parts not shown yet
(29c.2–29c.8) are not built yet.

#### 29c.0: the Classic guard's pictures

> Done on 2026-12-07 in a copy of the repo on `0e66242` (29b). The pictures taken before 29b (on `492f9a5`) still
> matched all 18 pages, so they were kept: that also shows 29b changed nothing a Classic shopper sees. Two runs, 18 of
> 18 each.

Run the guard on your own machine before any 29c change, as in 16.4: `pnpm --filter @omnivo/shop test:guard`. If the
pictures are missing (a new machine), take them first with `--update-snapshots` on the commit before 29c, never
after a 29c change.

#### 29c.1: stale answers in the shop's answer cache (every shop)

> Built and checked on 2026-12-07 on top of `0e66242`. Checked: the shop's type check (`astro check` and the e2e and
> script projects); ESLint and Prettier on the changed files; the shop's unit tests (296, of which 13 are the cache's);
> the shop's e2e tests (53 passed, 2 skipped, as before); the Classic guard (18 of 18). Broken on purpose, one at a
> time, and each caught by a test: many stale reads each starting a request; a request still on the way served as
> stale; a late background answer put back for a key the full cache had dropped.

This is layer C of fast navigation (step-29c-bento-pages.en.md § 1.6), and the only part of 29c that runs for a
Classic shop too. It changes no HTML and nothing a shopper sees; it changes when the shop's server asks the API. Ship
it on its own pull request, so it reaches nirvorshop before the Bento parts.

Before, an answer was kept for 30 seconds and then the next page waited for the API. Each product has its own
address, so most product pages waited. Now an answer is **fresh** for 30 seconds (used as it is) and **stale** for 30
more: a stale answer is used at once, and one request in the background fetches a new one. Only after 60 seconds does
a page wait again. A price changed in the ERP still shows within a minute, as the ERP's pages promise.

##### The cache

`apps/shop/src/data/api/answer-cache.ts`:

```diff
@@ -2,6 +2,10 @@
 // says no-store, because a cache in front of it would key an answer by its address and could hand
 // one shop's page to another. This cache is inside the shop's server and keys every answer by the
 // shop's host too, so it cannot.
+// Step 29c.1 (fast navigation, layer C): an answer has two ages. While it is fresh (30 seconds) it
+// is used as it is. While it is stale (up to 60 seconds) it is still used at once, and one request
+// in the background fetches a new one. So a page that anyone opened in the last minute never waits
+// for the API, and the ERP's "Changes show in the shop within a minute" still holds.
 
 // What is kept: the status and the body as JSON, before the contract's parse. The client parses
 // each time it reads, so one cache holds every route's answer without a cast to each one's type
@@ -18,60 +22,121 @@ export interface AnswerCache {
 }
 
 interface Entry {
-  expiresAt: number;
+  // Until then the answer is used as it is
+  freshUntil: number;
+  // Until then a stale answer is still used while a new one is fetched; after it, a read waits
+  keptUntil: number;
   answer: Promise<ApiAnswer>;
+  // True once the answer arrived and is one to keep. A request still on the way is never served
+  // stale: if it hangs past freshUntil, the next read starts a new one (as before 29c)
+  ready: boolean;
+  // True while a background request for this key is on the way, so many stale reads start one
+  refreshing: boolean;
 }
 
 export function createAnswerCache({
-  ttlMs,
+  freshMs,
+  keptMs,
   maxEntries,
   now = () => Date.now(),
 }: {
-  ttlMs: number;
+  freshMs: number;
+  // At least freshMs. Equal to it turns the stale answers off (the cache before 29c)
+  keptMs: number;
   maxEntries: number;
   // For the tests, which move time
   now?: () => number;
 }): AnswerCache {
   // A Map keeps the order keys went in, so its first key is the oldest. Dropping that one when the
-  // map is full is enough here: every entry ends after ttlMs anyway
+  // map is full is enough here: every entry ends after keptMs anyway
   const entries = new Map<string, Entry>();
 
+  // Deleted before the set, so the key moves to the end of the order (the newest)
+  function put(key: string, entry: Entry) {
+    entries.delete(key);
+    entries.set(key, entry);
+    // The map's size is the only thing that grows with traffic. A crawler walking every filter of
+    // every shop makes new keys all day; without the limit they would fill the memory
+    for (const oldest of entries.keys()) {
+      if (entries.size <= maxEntries) break;
+      entries.delete(oldest);
+    }
+  }
+
   // Only the entry that failed: a newer one for the same key (asked after this one ended) stays
   function forget(key: string, entry: Entry) {
     if (entries.get(key) === entry) entries.delete(key);
   }
 
+  // A read that waits: nothing kept, the kept answer is past keptUntil, or still on the way
+  function start(key: string, load: () => Promise<ApiAnswer>, at: number): Entry {
+    const entry: Entry = {
+      freshUntil: at + freshMs,
+      keptUntil: at + keptMs,
+      answer: load(),
+      ready: false,
+      refreshing: false,
+    };
+    put(key, entry);
+    // A failure is never kept: no answer at all (the API down, a timeout) or a 5xx. The next page
+    // asks again instead of showing the error for 30 seconds. A 4xx is an answer ("no such
+    // product") and is kept like a 200, so a wrong link asked again and again costs one request.
+    // `void`: the caller awaits the same promise and handles its rejection; this branch only
+    // tidies up, and its own rejection handler stops an "unhandled rejection"
+    void entry.answer.then(
+      (answer) => {
+        if (answer.status >= 500) forget(key, entry);
+        else entry.ready = true;
+      },
+      () => {
+        forget(key, entry);
+      },
+    );
+    return entry;
+  }
+
+  // Step 29c.1: the background request for a stale entry. Its ages count from when it was asked
+  // (`at`), like start's, so no answer is ever served more than keptMs after it was fetched
+  function refresh(key: string, stale: Entry, load: () => Promise<ApiAnswer>, at: number) {
+    stale.refreshing = true;
+    void load().then(
+      (answer) => {
+        // A 5xx is not an answer: the stale one stays until its keptUntil, and the next stale read
+        // tries again. Never more than one request at a time, so an API that is down gets at most
+        // one request per read, never a burst
+        if (answer.status >= 500) {
+          stale.refreshing = false;
+          return;
+        }
+        // The stale entry was dropped (the map was full) or replaced while this was on the way:
+        // the newer entry wins, and this answer is not put back
+        if (entries.get(key) !== stale) return;
+        put(key, {
+          freshUntil: at + freshMs,
+          keptUntil: at + keptMs,
+          answer: Promise.resolve(answer),
+          ready: true,
+          refreshing: false,
+        });
+      },
+      () => {
+        stale.refreshing = false;
+      },
+    );
+  }
+
   return {
     read(key, load) {
       const at = now();
       const kept = entries.get(key);
-      if (kept !== undefined && kept.expiresAt > at) return kept.answer;
-      // Deleted before the set below, so the key moves to the end of the order (the newest)
-      entries.delete(key);
-
-      const entry: Entry = { expiresAt: at + ttlMs, answer: load() };
-      entries.set(key, entry);
-      // The map's size is the only thing that grows with traffic. A crawler walking every filter
-      // of every shop makes new keys all day; without the limit they would fill the memory
-      for (const oldest of entries.keys()) {
-        if (entries.size <= maxEntries) break;
-        entries.delete(oldest);
+      if (kept !== undefined) {
+        if (kept.freshUntil > at) return kept.answer;
+        if (kept.ready && kept.keptUntil > at) {
+          if (!kept.refreshing) refresh(key, kept, load, at);
+          return kept.answer;
+        }
       }
-
-      // A failure is never kept: no answer at all (the API down, a timeout) or a 5xx. The next
-      // page asks again instead of showing the error for 30 seconds. A 4xx is an answer ("no such
-      // product") and is kept like a 200, so a wrong link asked again and again costs one request.
-      // `void`: the caller awaits the same promise and handles its rejection; this branch only
-      // tidies up, and its own rejection handler stops an "unhandled rejection"
-      void entry.answer.then(
-        (answer) => {
-          if (answer.status >= 500) forget(key, entry);
-        },
-        () => {
-          forget(key, entry);
-        },
-      );
-      return entry.answer;
+      return start(key, load, at).answer;
     },
     get size() {
       return entries.size;
```

Why it is written this way:

- **Two times per entry, `freshUntil` and `keptUntil`, both counted from when the request was sent (`at`), not from
  when the answer came.** So "at most 60 seconds old" is about the data: an answer fetched at second 0 is never served
  at second 61, however slow the API was.
- **`ready`.** An entry starts as a promise of an answer. Only a promise that has come back with something to keep (a
  2xx or a 4xx) may be served stale. Without this check, a request that hung past its 30 seconds would be handed to
  every later reader, and they would all wait for a hung API (the test "never serves a request that is still on the
  way as stale" fails without it). With it, the next read starts a new request, as before 29c.
- **`refreshing`.** A busy page asks for the shop's header data on every request. Without the flag, every stale read
  in that second would start its own background request, a burst to the API exactly when it may be slow. With it,
  there is one request per key at a time (the test "starts one background request for many stale reads").
- **A failed background request keeps the stale answer and clears `refreshing`.** The page keeps working on the old
  answer until its 60 seconds end; the next stale read tries again. An API that is down gets at most one request per
  read, and after 60 seconds the pages fail as they did before (the user sees the 500 page, not data older than a
  minute).
- **`entries.get(key) !== stale`.** The map holds at most 1,000 answers. If the stale entry was dropped while its
  background request was on the way, putting the late answer back would push out a newer entry for nothing; and if a
  newer entry replaced it (a read after 60 seconds), the older answer must not win.
- **`put()`** is the old "delete, set, trim" code, now shared by the two places that add an entry, so the limit can
  never be forgotten in one of them.
- **`keptMs` equal to `freshMs` turns the stale answers off.** That is the way back if this ever causes trouble: one
  number in `source.ts`, no other change.
- **Why not `setTimeout` to refresh before an answer goes stale.** A timer per key would ask the API for pages nobody
  opens any more (every filter a crawler tried). Refreshing on read asks only for pages people still open.

##### The numbers

`apps/shop/src/data/source.ts`:

```diff
@@ -18,8 +18,9 @@ import type { ShopSource } from './types';
 const config = shopConfigOf(SHOP_SOURCE, SHOP_API_URL, SHOP_API_KEY);
 
 // One cache for the whole server, every shop's answers in it, keyed by host (decision 24):
-// 30 seconds, so a price changed in the ERP shows within half a minute, and at most 1,000 answers
-const cache = createAnswerCache({ ttlMs: 30_000, maxEntries: 1_000 });
+// fresh for 30 seconds, then (step 29c.1) used while a new one is fetched for 30 more, so a price
+// changed in the ERP shows within a minute, as the ERP's pages promise; at most 1,000 answers
+const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 1_000 });
 
 // Step 27a: no mock order books here any more (26f.5's decision b kept one per host). The API keeps
 // every shop's orders in its own tables, numbered per shop
```

30 and 60 seconds: 30 is the old number (fresh), and 60 keeps the ERP's promise. A bigger `keptMs` would make the
shop faster still but break "Changes show in the shop within a minute".

##### The tests

`apps/shop/src/data/api/answer-cache.spec.ts`:

```diff
@@ -2,10 +2,15 @@ import { describe, expect, it } from 'vitest';
 
 import { type ApiAnswer, createAnswerCache } from './answer-cache';
 
+// Lets the background request's answer reach the cache: its `.then` runs on a later turn
+function settle() {
+  return new Promise((resolve) => setTimeout(resolve, 0));
+}
+
 // A cache on a clock the test moves, and a loader that counts its calls
 function setup(maxEntries = 10) {
   let time = 0;
-  const cache = createAnswerCache({ ttlMs: 30_000, maxEntries, now: () => time });
+  const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries, now: () => time });
   let loads = 0;
   const load = (answer: ApiAnswer = { status: 200, body: { n: loads + 1 } }) => {
     return () => {
@@ -30,7 +35,11 @@ describe('createAnswerCache', () => {
     wait(29_999);
     expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
     expect(loads()).toBe(1);
+    // Step 29c.1: at 30 seconds the read still answers the kept one, and asks in the background
     wait(1);
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
+    expect(loads()).toBe(2);
+    await settle();
     expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
     expect(loads()).toBe(2);
   });
@@ -86,3 +95,106 @@ describe('createAnswerCache', () => {
     expect(loads()).toBe(4);
   });
 });
+
+// Step 29c.1: fresh for 30 seconds, stale (answered at once, fetched again in the background) up to
+// 60, then a read waits
+describe('createAnswerCache, stale answers', () => {
+  it('answers a stale answer at once and fetches a new one in the background', async () => {
+    const { cache, load, wait } = setup();
+    await cache.read('a', load());
+    wait(45_000);
+    // The background request is on the way and never answers here: the read must not wait for it
+    let answered = false;
+    const stale = cache.read('a', () => new Promise<ApiAnswer>(() => undefined));
+    void stale.then(() => (answered = true));
+    await settle();
+    expect(answered).toBe(true);
+    expect(await stale).toEqual({ status: 200, body: { n: 1 } });
+  });
+
+  it('starts one background request for many stale reads', async () => {
+    const { cache, load, loads, wait } = setup();
+    await cache.read('a', load());
+    wait(30_000);
+    let finish: (answer: ApiAnswer) => void = () => undefined;
+    let started = 0;
+    const slow = () => {
+      started += 1;
+      return new Promise<ApiAnswer>((resolve) => (finish = resolve));
+    };
+    await Promise.all([cache.read('a', slow), cache.read('a', slow), cache.read('a', slow)]);
+    expect(started).toBe(1);
+    finish({ status: 200, body: { n: 'new' } });
+    await settle();
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 'new' } });
+    expect(loads()).toBe(1);
+  });
+
+  it('counts the new answer as fresh for 30 seconds from when it was asked', async () => {
+    const { cache, load, loads, wait } = setup();
+    await cache.read('a', load());
+    wait(40_000);
+    await cache.read('a', load());
+    await settle();
+    // 29 seconds after the background request: still fresh, no new request
+    wait(29_000);
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
+    expect(loads()).toBe(2);
+    // 30 seconds after it: stale, so one more background request
+    wait(1_000);
+    await cache.read('a', load());
+    expect(loads()).toBe(3);
+  });
+
+  it('keeps the stale answer when the background request fails, and tries again', async () => {
+    const { cache, load, loads, wait } = setup();
+    await cache.read('a', load());
+    wait(30_000);
+    expect(await cache.read('a', load({ status: 503, body: null }))).toEqual({
+      status: 200,
+      body: { n: 1 },
+    });
+    await settle();
+    expect(await cache.read('a', () => Promise.reject(new Error('down')))).toEqual({
+      status: 200,
+      body: { n: 1 },
+    });
+    await settle();
+    // Each failure freed the way for the next try: this read starts a third request, which works
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
+    await settle();
+    expect(loads()).toBe(3);
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 3 } });
+  });
+
+  it('waits for a new answer after 60 seconds', async () => {
+    const { cache, load, loads, wait } = setup();
+    await cache.read('a', load());
+    wait(60_000);
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 2 } });
+    expect(loads()).toBe(2);
+  });
+
+  it('never serves a request that is still on the way as stale', async () => {
+    const { cache, load, loads, wait } = setup();
+    // The first request hangs past its 30 seconds: the next read does not wait for it
+    void cache.read('a', () => new Promise<ApiAnswer>(() => undefined));
+    wait(30_000);
+    expect(await cache.read('a', load())).toEqual({ status: 200, body: { n: 1 } });
+    expect(loads()).toBe(1);
+  });
+
+  it('does not put back a background answer for a key that was dropped meanwhile', async () => {
+    const { cache, load, wait } = setup(1);
+    await cache.read('a', load());
+    wait(30_000);
+    let finish: (answer: ApiAnswer) => void = () => undefined;
+    await cache.read('a', () => new Promise<ApiAnswer>((resolve) => (finish = resolve)));
+    // A second key fills the cache of one, so 'a' is dropped before its new answer comes
+    await cache.read('b', load());
+    finish({ status: 200, body: { n: 'late' } });
+    await settle();
+    expect(cache.size).toBe(1);
+    expect(await cache.read('b', load())).toEqual({ status: 200, body: { n: 2 } });
+  });
+});
```

- The first test changed: at 30 seconds the read now answers the kept answer and asks in the background, and only the
  read after that sees the new one.
- `settle()` waits one turn of the event loop, so the background request's `.then` has run before the test reads
  again. Without it, the test would read before the cache had the new answer and pass or fail by luck.
- "answers a stale answer at once" uses a background request that never answers: if the read waited for it, the test
  would hang. That is exactly what layer C exists to stop.
- "counts the new answer as fresh for 30 seconds from when it was asked" pins the timing rule above.

`apps/shop/src/data/api/api-source.spec.ts` builds its own caches; only their options change:

```diff
@@ -192,7 +192,7 @@ function fakeApi(data: ShopSource = createMockSource()) {
 
 // A shop source on the fake API, with its own cache, as data/source.ts makes one
 function setup({ host = HOST, api = fakeApi(), key = KEY } = {}) {
-  const cache = createAnswerCache({ ttlMs: 30_000, maxEntries: 100 });
+  const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 100 });
   const source = createApiSource(
     createShopApi({ apiUrl: API, host, key, cache, fetch: api.fetch }),
   );
@@ -307,7 +307,7 @@ describe('the API source', () => {
 
   it('keeps answers per host for 30 seconds, and never a quote', async () => {
     const api = fakeApi();
-    const cache = createAnswerCache({ ttlMs: 30_000, maxEntries: 100 });
+    const cache = createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 100 });
     const sourceOf = (host: string) =>
       createApiSource(createShopApi({ apiUrl: API, host, key: KEY, cache, fetch: api.fetch }));
     await sourceOf(HOST).shop();
@@ -355,7 +355,7 @@ describe('the API source', () => {
       apiUrl: API,
       host: HOST,
       key: KEY,
-      cache: createAnswerCache({ ttlMs: 30_000, maxEntries: 10 }),
+      cache: createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 10 }),
       fetch: () => Promise.reject(new TypeError('fetch failed')),
     });
     await expect(createApiSource(down).shop()).rejects.toMatchObject({
@@ -368,7 +368,7 @@ describe('the API source', () => {
       apiUrl: API,
       host: HOST,
       key: KEY,
-      cache: createAnswerCache({ ttlMs: 30_000, maxEntries: 10 }),
+      cache: createAnswerCache({ freshMs: 30_000, keptMs: 60_000, maxEntries: 10 }),
       timeoutMs: 20,
       fetch: (_input, init) =>
         new Promise((_resolve, reject) => {
```

##### 29c.1 checks

```sh
pnpm --filter @omnivo/shop typecheck
pnpm exec eslint apps/shop/src/data
pnpm --filter @omnivo/shop test
pnpm --filter @omnivo/shop test:e2e
pnpm --filter @omnivo/shop test:guard
```

The e2e tests run on the mock source, which has no answer cache, so they only show that nothing else broke. The
cache itself is tested by its unit tests.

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
order, track, text pages, 404, no shop) are drawn in the same style. Since 2026-12-07 they are specified in
[step-29c-bento-pages.en.md](step-29c-bento-pages.en.md) (a Markdown spec in place of canvas pictures, agreed), together
with fast navigation: a click inside a Bento shop swaps the page without a full load (Astro's `ClientRouter`, intent
prefetch, stale answers on the shop's server). Build 29c from that file.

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

- The Playwright project `bento` already exists (29b.6): the same built server started with
  `SHOP_MOCK_DESIGN=bento` on port 4332, desktop width only, tests in `apps/shop/e2e/bento/` (29b.6's
  `shared-data.e2e.ts`). 29c adds the phone width (390px) and Bento's own tests there: chips change the price and
  what is added; stepper; cart bar progress; filters by badge; the bento grid with and without hero, spotlight and
  tiles; checkout to phone code to confirmed; no sideways scroll at 390px.
- CI: no new step. `pnpm --filter @omnivo/shop test:e2e` already runs every project of the config, `bento` included.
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
| 29b shared data | Built on the Mac on 2026-12-06 (section 8, parts 29b.0–29b.6), in the repo's working tree on 2026-12-07 for the owner to commit. Migrations `0101`–`0103` |
| 29c Bento in the shop | Bento's other pages and fast navigation are specified and agreed in [step-29c-bento-pages.en.md](step-29c-bento-pages.en.md) (2026-12-07). 29c.0 and 29c.1 (the stale-answer cache, every shop) built and in the repo's working tree on 2026-12-07, for the owner to commit as their own pull request; 29c.2–29c.8 not started |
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

Done on 2026-12-07 as a Markdown spec, not pictures: [step-29c-bento-pages.en.md](step-29c-bento-pages.en.md). The
text below is the plan it replaced.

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

29b is built (section 8). This list was the order planned on 2026-12-04; the order used is 8.0's table.

Section 8, in this order, one pull request each or one for all, as you prefer:

1. 8.8 design settings (the table, `SHOP_DESIGNS[id].settings`, the discriminated `publicShopSchema.design`): the
   others lean on the registry being complete.
2. 8.2 second name, 8.3 category icon and tint, 8.4 new badges, 8.7 collection subtitle: small columns.
3. 8.5 tiles and 8.6 spotlight and hero additions.
4. 8.1 variant chips (`group=product`): the biggest, with the most SQL.
5. 8.9 the ERP editors behind `designHas()`. While the shop's design is Classic, none of them may show: Classic's
   feature list is empty.

Run the Classic guard after each one.
