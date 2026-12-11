# Step 33: A hero banner that is one full picture

Status: built on 2026-12-11 (decisions P1–P10 as below). Still to do: P9's look checked with Sunan Mart, and the
checks in § 15 that were left to CI.

## 1. The problem

Today a shop's hero banner (the big banner at the top of the home page) has one layout, the one from nirvorshop's
Figma: a slanted panel on the left with the headline and a button, and a product picture on the right. The panel
and the words are drawn by the shop.

Many owners make their banner in Canva or Photoshop: one picture with the words, the offer and the products already
in it. They can't use it as the hero today:

- The hero's computer picture goes into a 522 × 313 box on the right, so a full banner is shrunk and covered by the
  panel.
- The full-picture banners that do exist ("Picture banner", `kind = 'image'`) are home blocks. They always come
  **under** the product grid, never at the top (CLAUDE.md: "The hero banner and the product grid always come
  first").

Both nirvorshop (Classic) and Sunan Mart (Bento) need it.

## 2. What we build

1. The hero gets a **layout**: `panel` (today's look, the default) or `picture` (one full picture).
2. **Classic, picture layout:** the computer picture fills the whole banner from 768px, the phone picture below
   768px. No panel, no scrim, no words, no button. The whole banner is one link.
3. **Bento, picture layout:** the same full picture, across the whole width, **above** the bento grid. The spotlight
   and the tiles then fill the grid's whole width under it.
4. **ERP → Shop appearance → Hero banner:** a "Banner type" choice at the top with two cards: "Words beside a
   picture" and "One full picture". The picture layout asks only for:
   - the two pictures,
   - "What the banner says" (the words a screen reader reads),
   - and "Links to".
5. The Appearance page's hero card and the editor's "In the shop" drawing show the full picture.

Nothing changes for a shop that does nothing: every hero saved today is `panel`.

## 3. Decisions

| #   | Decision                                                                                                                                                                                                                   | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P1  | A new column `storefront_banners.layout`, `'panel' \| 'picture'`, default `'panel'`. Only a hero may be `'picture'`.                                                                                                       | A shop that does nothing keeps its look. nirvorshop must never notice the step. A picture banner (`kind = 'image'`) is already only a picture, and a tile has no picture to fill, so the value means nothing for them.                                                                                                                                                                                                                                         |
| P2  | `storefront_banners_kind_check` does **not** change. A picture hero still keeps its headline, button label and four colors (NOT NULL).                                                                                    | During a deploy, the new API and the old shop run together for a few minutes. The old shop's `heroBannerSchema` needs `headline` and `buttonLabel` with at least one letter. A `null` there fails the parse, and one failed parse takes down **every** shop on that server (CLAUDE.md, "Tolerant enums"). With the values kept, the old shop draws the panel layout over the picture for a few minutes at worst. Ugly, never broken.                          |
| P3  | In the picture layout, the **headline box** becomes "What the banner says": required, not drawn, used as the link's accessible name and as the hero's name on the Appearance page.                                         | A link made of a picture needs a name for screen readers. The headline is required already (P2), so it does that job. It also keeps the words if the owner later switches back to the panel layout.                                                                                                                                                                                                                                                           |
| P4  | In the picture layout, the pictures' own alt text boxes are hidden. The form copies the headline into both alt texts, and the shop draws the `<img>` with `alt=""`.                                                       | One `<picture>` element draws either picture with one `alt`, so the two alt texts could never both be read. Three boxes for the same words would confuse the owner. The alt texts must still be saved (`storefrontImageSchema` requires them), so they take the headline.                                                                                                                                                                                     |
| P5  | The button label and the colors are hidden in the picture layout, but the form keeps them and sends them back. An empty button label is filled with "Shop now" (in the owner's language) when the owner picks the picture. | P2 needs them NOT NULL. The same rule as step 29b: every form sends back the saved values it does not show. A hero made as a picture has no button label yet, so it needs one value.                                                                                                                                                                                                                                                                           |
| P6  | In the picture layout, the contrast check and the highlight check are skipped.                                                                                                                                             | Their boxes are hidden. An error on a hidden box would block Save with no visible reason.                                                                                                                                                                                                                                                                                                                                                                     |
| P7  | The picture layout keeps the pictures' own shape: `aspect-[361/220]` on a phone, `aspect-[1280/280]` from 768px, `object-cover`.                                                                                           | The words are inside the picture. A fixed height (the panel hero's 280px) would cut the picture's sides between 768px and 1280px and lose words. With the picture's own ratio, `object-cover` cuts nothing when the owner uploads the advised size.                                                                                                                                                                                                         |
| P8  | Both pictures stay required. There is no "use the computer picture on phones".                                                                                                                                             | A 1280 × 280 picture shown 361px wide has words about 4px high: nobody can read them. The phone needs its own picture with bigger words.                                                                                                                                                                                                                                                                                                                     |
| P9  | Bento draws the picture hero above its grid, across the whole width, and the grid's side block takes the whole width under it. The "Tile layout" card is hidden in the picture layout.                                    | Bento's 2 × 2 hero tile changes its shape with the screen (about 1.4:1, 2:1 and 1:1). Any full picture with words would be cut in one of them. A full-width row keeps the picture's own ratio. **Check this with Sunan Mart before the code starts**: it changes the look of Bento's top.                                                                                                                                                                      |
| P10 | Not a design feature: no `designHas()`. Every design draws both layouts.                                                                                                                                                   | It is shared data for every design (CLAUDE.md, "Shared data for every design"). Classic and Bento both need it.                                                                                                                                                                                                                                                                                                                                               |

Not changed now: the computer picture is served as the image job's `wide.webp`, which is at most 1600px wide. On a
2× screen a 1280px banner then looks a little soft. The picture banners have the same limit today. A bigger size
(2560px) is a change to the image job for every banner, so it is its own step if the owners ask for it.

## 4. Files touched

| Area             | File                                                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Migration        | `packages/db/migrations/0114_storefront-hero-layout.sql` (new; see § 5 about the number)                                                                                     |
| DB schema        | `packages/db/src/schema/storefront.ts` (`storefrontBanners`)                                                                                                                 |
| Contracts        | `packages/contracts/src/storefront.ts` (`heroBannerSchema`), `packages/contracts/src/storefront-appearance.ts` (`heroFieldsSchema`, the two checks, `storefrontHeroSchema`) |
| API              | `apps/api/src/storefront/admin/appearance.service.ts`, `apps/api/src/storefront/public-storefront.service.ts`                                                               |
| Shop             | `apps/shop/src/components/HeroPicture.astro` (new), `apps/shop/src/components/pages/ClassicHomeBody.astro`, `apps/shop/src/designs/bento/bento-grid.ts`, `apps/shop/src/designs/bento/BentoGrid.astro`, the mock (`src/data/mock/home.ts`, `mock-source.ts`), `src/data/source.ts`, `astro.config.ts` |
| App              | `apps/app/src/routes/storefront-hero.tsx`, `apps/app/src/routes/storefront-appearance.tsx`, `apps/app/src/lib/storefront-appearance.ts`, `apps/app/src/components/storefront-picture.tsx`, `apps/app/src/components/storefront-shop-preview.tsx`, the app's mock (`src/mocks/storefront-seed.ts`, `storefront-appearance-data.ts`) |
| Words            | `packages/i18n/src/locales/en.ts`, `bn.ts` (the editor's words, and `layout` among the audit log's field names)                                                              |
| Tests and config | `apps/shop/e2e/playwright.config.ts`, `apps/shop/e2e/hero-picture.e2e.ts` (new), specs listed in § 11                                                                         |
| Docs             | `CLAUDE.md` (§ 12)                                                                                                                                                           |

Nothing is removed.

## 5. Migration `0114_storefront-hero-layout.sql`

This step was built before step 32, so it took `0114`; step 32's guide moves to `0115`. The SQL is what
`drizzle-kit generate` wrote from the schema in § 6 (on a machine with no `.env`, give it any
`MIGRATOR_DATABASE_URL`: generating does not connect).

```sql
ALTER TABLE "storefront_banners" ADD COLUMN "layout" text DEFAULT 'panel' NOT NULL;--> statement-breakpoint
ALTER TABLE "storefront_banners" ADD CONSTRAINT "storefront_banners_layout_check" CHECK ("storefront_banners"."layout" IN ('panel', 'picture')
        AND ("storefront_banners"."kind" = 'hero' OR "storefront_banners"."layout" = 'panel'));
```

- **`DEFAULT 'panel' NOT NULL` in one line.** Since PostgreSQL 11, a new column with a constant default does not
  rewrite the table: every old row reads `'panel'` at once. So the migration is quick on production's real data and
  takes no long lock.
- **It works with the old code** (CLAUDE.md: migrations run while the old API still runs). The old API's insert
  names no `layout`, so the default fills it. The old API's reads list the columns they know, so a new column changes
  nothing for them.
- **The check has two parts.** The first keeps the value to the two words. A typo saved by a script would otherwise
  reach the shop, which would then draw Classic's panel (§ 7.1's `.catch`), so the mistake would be hidden. The second
  part says only a hero may be `'picture'`. A picture banner or a tile with `'picture'` would never be drawn
  differently, and the ERP could not show it, so the database refuses it.
- **No new grants.** `omnivo_public` has `SELECT` on the whole `storefront_banners` table (migration `0064`), not on
  a list of columns, so the shop's role reads `layout` with no change. The same is true for `omnivo_app`. Check this
  again with `\dp storefront_banners` on the dev database after `pnpm db:migrate`.
- **No other check changes** (P2). `storefront_banners_kind_check` and `storefront_banners_images_check` still need
  the words, the colors and both pictures on every hero.

## 6. DB schema (`packages/db/src/schema/storefront.ts`)

In `storefrontBanners`, after `kind`:

```ts
    // Step 33: how the shop draws a hero. 'panel' is Figma's slanted panel with the words beside a
    // product picture; 'picture' is one full picture with its words in it. Only a hero may be
    // 'picture' (the layout check below). A picture hero still keeps its words and colors (the kind
    // check is unchanged), so an old shop that does not know 'picture' still parses it
    layout: text('layout', { enum: ['panel', 'picture'] })
      .notNull()
      .default('panel'),
```

And in the table's checks:

```ts
    check(
      'storefront_banners_layout_check',
      sql`${table.layout} IN ('panel', 'picture')
        AND (${table.kind} = 'hero' OR ${table.layout} = 'panel')`,
    ),
```

- `{ enum: [...] }` is only a TypeScript type here, like `kind`: it makes `row.layout` the type
  `'panel' | 'picture'` and writes no DB enum. The real guard is the check.
- The contracts keep their own list (§ 7). The two lists meet in the API: `layout: input.layout` in § 8.1 assigns the
  contract's type to Drizzle's. If the contract ever gets a third value the table does not have, that line stops
  type checking. That is how the two lists stay the same without the `db` package importing the contracts.

## 7. Contracts

### 7.1 The shop's answer (`packages/contracts/src/storefront.ts`)

Above `heroBannerSchema`:

```ts
// Step 33: how a hero is drawn. 'panel': the words on a colored panel beside a product picture
// (Figma). 'picture': one full picture with the words in it, across the whole banner
export const SHOP_HERO_LAYOUTS = ['panel', 'picture'] as const;
export type ShopHeroLayout = (typeof SHOP_HERO_LAYOUTS)[number];
```

In `heroBannerSchema`, after `kind`:

```ts
  // Step 33. A value this shop does not know (a later layout) or none (an API from before step 33)
  // is the panel: never a failed parse, which would take down every shop on the server
  layout: z.enum(SHOP_HERO_LAYOUTS).catch('panel'),
```

- **`.catch('panel')`, not `.default('panel')`.** `.default` handles only a missing field. `.catch` also handles a
  value this shop does not know. That matters in the other direction of a deploy: a later step may add a third
  layout, and a shop built before it must still open. The same rule as the design id (CLAUDE.md, "Tolerant enums").
- The type `z.infer<typeof heroBannerSchema>['layout']` is `'panel' | 'picture'`, never `undefined`, so the shop's
  code needs no `??`.
- The mock's hero (`apps/shop/src/data/mock/home.ts`) ends with `satisfies ShopHome`, so it stops type checking until
  it gets `layout: 'panel'`. Add it next to `kind: 'hero'`.

### 7.2 The ERP's form and answer (`packages/contracts/src/storefront-appearance.ts`)

Import `SHOP_HERO_LAYOUTS` and `type ShopHeroLayout` from `./storefront`.

In `heroFieldsSchema`, first:

```ts
  // Step 33. Missing = 'panel': a request from an ERP tab opened before the step keeps today's
  // layout. A tab like that can't undo a picture hero by mistake: it holds an older version, and
  // the save answers version_conflict
  layout: z.enum(SHOP_HERO_LAYOUTS).default('panel'),
```

Then both checks return early for a picture:

```ts
function checkHeroContrast(
  value: {
    layout: ShopHeroLayout;
    panelColor: string;
    buttonColor: string;
    buttonTextColor: string;
  },
  ctx: z.RefinementCtx,
): void {
  // Step 33: a full picture draws no panel and no button. Their boxes are hidden, and an error on
  // a hidden box would block Save with nothing to fix on the screen
  if (value.layout === 'picture') return;
  // ... the two checks as today
}
```

```ts
function checkHeroHighlight(
  value: {
    layout: ShopHeroLayout;
    headline: string;
    headlineHighlight: string | null;
    highlightColor: string | null;
    panelColor: string;
  },
  ctx: z.RefinementCtx,
): void {
  // Step 33: the highlight colors words on the panel; a full picture has neither
  if (value.layout === 'picture' || value.headlineHighlight === null) return;
  // ... as today
}
```

- The value types of the two functions get `layout`. `superRefine` gives them the schema's output, where `layout`
  is already `'panel' | 'picture'` (the default has run), so the comparison is fully typed.
- The highlight is **not** wiped in the picture layout. It stays saved, and the public answer still checks it
  against the headline (`heroOf`). Bento draws it only on the panel tile, so a saved highlight is back when the
  owner switches to the panel again.

In `storefrontHeroSchema` (what the API answers the ERP), after `id`:

```ts
  layout: z.enum(SHOP_HERO_LAYOUTS),
```

No `.catch` here. The ERP and the API are deployed together (one `web` image, one `api` image), and an unknown
value from our own API is a bug that should fail loudly in the tests.

## 8. API

### 8.1 Admin (`apps/api/src/storefront/admin/appearance.service.ts`)

Three small changes.

1. **`bannerSnapshot()`**: add `layout: row.layout,` after `kind`. The audit log's diff then shows "layout: panel →
   picture" when the owner switches. Without it the switch would be an update with no visible change.
2. **`saveHero()`'s `columns`**: add `layout: input.layout,` first. This is the line that checks that the two value
   lists agree (§ 6).
3. **`toHero()`**: add `layout: row.layout,` to the object it returns.

Nothing else changes. The words, colors and pictures are still required and saved as today (P2). The image check
(`checkImages`) is the same for both layouts: both pictures belong to this workspace and are ready.

### 8.2 The shop's answer (`apps/api/src/storefront/public-storefront.service.ts`)

In `heroOf()`, after `kind: 'hero'`:

```ts
      layout: banner.layout,
```

Leave the guard above it as it is. A picture hero has its words and colors too, so the guard still lets it through.
The pictures stay at the same sizes: `wide` for the computer (the banner is up to 1280px wide) and `large` for the
phone (1200px; the phone banner is about 360px, 3× is 1080px).

After the API change, run the OpenAPI script so `openapi.json` gets the new field, and check the diff: it should add
`layout` to the hero and nothing else.

## 9. Shop

### 9.1 One component for both designs (`apps/shop/src/components/HeroPicture.astro`, new)

The picture layout is its own component. `HeroBanner.astro` (the panel) is **not touched at all**: the Classic guard
compares nirvorshop's pages pixel by pixel, and a branch inside that file would re-indent its markup for nothing.
Classic and Bento both draw the picture with this one file; only the shape and the motion differ.

```astro
---
import type { HeroBanner } from '@omnivo/contracts';

interface Props {
  hero: HeroBanner;
  // Each design's own shape and motion (whole class names, so Tailwind finds them in this file)
  design: 'classic' | 'bento';
}

const { hero, design } = Astro.props;
---

<a
  href={hero.href}
  aria-label={hero.headline}
  data-hero-picture
  style={`background-color: ${hero.colors.background}`}
  class:list={[
    'group/hero block aspect-[361/220] overflow-hidden md:aspect-[1280/280]',
    design === 'classic' && 'mt-4 rounded-2xl shadow-card',
    design === 'bento' &&
      'rounded-[30px] transition-[translate] duration-300 ease-shop hover:-translate-y-[5px]',
  ]}
>
  <picture>
    <source media="(min-width: 768px)" srcset={hero.desktopImage.url} />
    <img
      src={hero.phoneImage.url}
      alt=""
      fetchpriority="high"
      class="size-full object-cover transition-[scale] duration-500 ease-shop group-hover/hero:scale-[1.02]"
    />
  </picture>
</a>
```

Why each part is written this way:

- **A `design` prop with whole class names**, not a `class` string from the caller. Tailwind only finds class names
  it can read in a file, so each design's classes are written out here. Classic gets its 16px radius, its card shadow
  and the panel hero's 16px top gap (`mt-4`); Bento gets its 30px tile radius and the tile's 5px lift.
- **An `<a>`, not a `<section>` with a link inside.** The whole banner is the link on every screen size, so one
  element is one tab stop, and a click anywhere opens the offer. The panel layout needs a section because it has a
  real button inside.
- **`aria-label={hero.headline}` and `alt=""`** (P3, P4). The picture is part of the link, so the link's name would
  come from the image's alt. One `<picture>` has one `alt` for both sources. Naming the link itself is clearer,
  and `alt=""` stops a screen reader from reading the same words twice.
- **`data-hero-picture`** is only a hook for the e2e test, which measures the box. It changes nothing on screen.
- **`aspect-[361/220]` and `md:aspect-[1280/280]`** (P7). The box always has the picture's own shape, so
  `object-cover` cuts nothing when the owner uploads the advised size, and only a few pixels when the size is a
  little off. At 768px the banner is about 168px high, at 1280px it is 280px, the same as the panel hero.
- **`md:` (768px) for the switch**, the same as the panel layout and the picture banners, so a shop never shows two
  rules for "phone picture" on one page.
- **`fetchpriority="high"`** as in the panel hero: the hero is the largest thing on the first screen (LCP).
  `<picture>` lets the browser download only the source that matches, never both.
- **`background-color`** shows for a moment while the picture loads, so the box is not empty white. It is the
  hero's own saved background color (kept, P5).
- **The hover zoom is 102%** (`scale-[1.02]`), not the panel hero's 103%. The picture's words reach its edges, and
  a bigger zoom would push them out of the box. "Storefront elevation and motion" allows 102–104% for banners. The
  reduced-motion rule in the base layer turns it off.

Classic chooses between the two in `apps/shop/src/components/pages/ClassicHomeBody.astro`:

```astro
{
  home.hero &&
    (home.hero.layout === 'picture' ? (
      <HeroPicture hero={home.hero} design="classic" />
    ) : (
      <HeroBanner hero={home.hero} />
    ))
}
```

The section under it keeps its `md:mt-12` (there is a hero), so the page below sits where it sits today.

### 9.2 Bento's plan (`apps/shop/src/designs/bento/bento-grid.ts`)

Add the banner to the plan, so the grid's rules ("a missing part never leaves a hole") keep working when the hero
leaves the grid:

```ts
export interface BentoGridPlan {
  // Step 33: a hero drawn as one full picture (layout 'picture'). It goes above the grid, across
  // the whole width, at its own shape; the grid below then has no hero
  banner: HeroBanner | null;
  // A hero drawn as the 2 × 2 tile (layout 'panel')
  hero: HeroBanner | null;
  side: { … as today … } | null;
}

export function planBentoGrid(home: ShopHome, tileLimit: number): BentoGridPlan | null {
  const banner = home.hero?.layout === 'picture' ? home.hero : null;
  const hero = banner === null ? home.hero : null;
  const spotlight = spotlightOf(home);
  const tiles = home.tiles.slice(0, tileLimit);
  if (hero === null && spotlight === null && tiles.length === 0) {
    return banner === null ? null : { banner, hero: null, side: null };
  }
  if (spotlight === null && tiles.length === 0) return { banner, hero, side: null };
  // … the tile columns as today …
  return {
    banner,
    hero,
    side: {
      wide: hero === null,
      // … spotlight and tiles as today …
    },
  };
}
```

- **Every `home.hero` below the first two lines becomes `hero`.** That is the whole trick: for the grid, a picture
  hero is "no hero", and the existing rule `wide: hero === null` already makes the side take the hero's columns.
  So no new layout rule is needed for the grid.
- **The function only returns `null` when there is nothing at all**, banner included. `HomeBody.astro` draws
  `{plan && <BentoGrid … />}`, so a shop with only a picture hero still gets its banner.
- `home.hero?.layout`: `home.hero` is `HeroBanner | null`, so the optional chain gives `undefined` for no hero, and
  `undefined === 'picture'` is `false`. `banner` is then `null`. No extra branch is needed.

### 9.3 Bento's drawing (`apps/shop/src/designs/bento/BentoGrid.astro`)

Read `banner` from the plan (`const { banner, hero, side } = plan;`) and import `HeroPicture` from
`../../components/HeroPicture.astro`. Inside the `<section>`, before the grid:

```astro
{banner && <HeroPicture hero={banner} design="bento" />}
```

Then draw the grid's `<div>` only when it has something, with a gap under the banner:

```astro
{
  (hero || side) && (
    <div
      class:list={[
        'grid grid-cols-1 gap-3 min-[640px]:auto-rows-[minmax(230px,auto)] min-[640px]:grid-cols-2 min-[640px]:gap-[18px] min-[1100px]:grid-cols-4',
        banner && 'mt-3 min-[640px]:mt-[18px]',
      ]}
    >
      …as today…
    </div>
  )
}
```

- **Above the grid, not a grid cell.** The grid's rows are at least 230px. A full-width picture at 640px is only about
  140px high, so as a cell it would be stretched or boxed. Outside the grid it keeps its own shape (P9).
- **The same gap as the grid's own** (12px on a phone, 18px from 640px), so the banner reads as part of the bento
  block, not as a separate section.
- **Bento's own shape and motion** come from `design="bento"` (§ 9.1): radius 30px like its tiles, and the tile's
  5px lift on hover. The photo zoom is 102%, not the tiles' turn: a turned picture would cut its words at the corners.
  All of it is off under reduced motion (the base rule).
- **The grid's `<div>` is skipped when it would be empty.** An empty grid with `mt-3` would leave a gap under the
  banner.

## 10. App

### 10.1 The form's values (`apps/app/src/lib/storefront-appearance.ts`)

In `heroFormValues()`:

- the new-hero branch gets `layout: 'panel'`,
- the saved-hero branch gets `layout: hero.layout`.

`StorefrontHeroFormValues` is the schema's **input** type, where `layout` is optional (it has a default). Always
setting it means `useWatch` never returns `undefined` for it, so the page needs no fallback.

In `heroFormInput()` (what the resolver checks):

```ts
// What the hero's schema reads: the form's values with an empty tile picture as null. Step 33: a
// full picture has one name, the headline box ("What the banner says"); the pictures' alt boxes
// are hidden then, so both alt texts take it (decision P4)
export function heroFormInput(values: StorefrontHeroFormValues): StorefrontHeroFormValues {
  const input = { ...values, tileImage: pictureOrNull(values.tileImage) };
  if (values.layout !== 'picture') return input;
  return {
    ...input,
    desktopImage: { ...values.desktopImage, alt: values.headline },
    phoneImage: { ...values.phoneImage, alt: values.headline },
  };
}
```

- **In the resolver, not in `onSubmit`.** The resolver's output is what `onSubmit` sends, so the copied alt texts go
  to the API with no second place to keep in sync. The contract checks them like any alt text.
- **Why it can't fail on length:** the headline is at most 60 letters (`STOREFRONT_HEADLINE_MAX`) and an alt text
  200 (`STOREFRONT_ALT_MAX`).
- **An empty headline** gives two `required` errors on the hidden alt boxes as well as the visible one under the
  headline box. Only the headline's shows, and it says what to fix, so this is fine. Do not add code to hide the
  other two.

### 10.2 The picture box (`apps/app/src/components/storefront-picture.tsx`)

Make `alt` optional in `PictureFieldProps` (`alt?: UseFormRegisterReturn;`) and draw the alt text box only when it
is given (`{alt !== undefined && (…the TextField…)}`). The listing photos, the logo, the picture banners and the
tiles all pass it, so nothing else changes. Write a one-line comment on the prop: "Left out when the form gets the
words elsewhere (a full-picture hero)".

### 10.3 The drawing (`apps/app/src/components/storefront-shop-preview.tsx`)

A third preview, next to `HeroDesktopPreview` and `HeroPhonePreview`:

```tsx
// Step 33: a full-picture hero at the shop's own shape: 1280 × 280 on a computer, 361 × 220 on a
// phone. The picture only, as the shop draws it; no words, they are in the picture
export function HeroPicturePreview({
  view,
  imageUrl,
  background,
}: {
  view: 'desktop' | 'phone';
  imageUrl: string | null;
  background: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative mx-auto w-full overflow-hidden rounded-2xl border border-line',
        view === 'desktop' ? 'aspect-[1280/280]' : 'aspect-[361/220] max-w-[361px]',
      )}
      style={{ background }}
    >
      {imageUrl !== null && (
        <img src={imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
      )}
    </div>
  );
}
```

- **No scale trick here.** The panel preview draws at 1280px and scales down so the headline wraps where the shop
  wraps it. A picture has no text to wrap, so an aspect ratio box is enough and simpler.
- `aria-hidden`, like the other two previews: it repeats what the form's boxes say.
- `cn()` from `@omnivo/ui`, never string joining (CLAUDE.md, "Class names").

### 10.4 The editor (`apps/app/src/routes/storefront-hero.tsx`)

1. Add `'layout'` to `FIELDS`, so an API error on it lands on the form (`applyApiError`).
2. After `const look = useWatch({ control });` add `const picture = look.layout === 'picture';`.
3. A new card, the first in the form (before "In the shop"), titled "Banner type":

```tsx
<Card>
  <CardHeader title={t('storefront.appearance.hero.layoutTitle')} />
  <div className="p-5">
    <SelectableCardGroup
      legend={t('storefront.appearance.hero.layoutTitle')}
      value={look.layout ?? 'panel'}
      options={[
        {
          value: 'panel',
          icon: LayoutLeftIcon,
          title: t('storefront.appearance.hero.layoutPanel'),
          description: t('storefront.appearance.hero.layoutPanelHint'),
        },
        {
          value: 'picture',
          icon: Image02Icon,
          title: t('storefront.appearance.hero.layoutPicture'),
          description: t('storefront.appearance.hero.layoutPictureHint'),
        },
      ]}
      onChange={(next) => {
        setValue('layout', next, { shouldDirty: true });
        // P5: the table keeps a button label on every hero. A hero made as a picture has none yet
        if (next === 'picture' && (look.buttonLabel ?? '').trim() === '') {
          setValue('buttonLabel', t('storefront.appearance.hero.buttonDefault'));
        }
      }}
    />
  </div>
</Card>
```

- **Radio cards, not a segmented control.** It is a choice between two different ways of working, each with a
  sentence that says what it means. That is the selectable card's job (CLAUDE.md, "Selectable card").
- **`setValue` with `shouldDirty`**, so the save bar shows. The button label is set **without** `shouldDirty`:
  the owner did not change it, and switching back to the panel should not leave "Changes not saved yet" for a field
  they never touched. (The layout change is enough to show the bar anyway.)
- `look.layout ?? 'panel'`: `useWatch` types every field as possibly `undefined`. The `??` only satisfies the type;
  `heroFormValues` always sets it.
- `next` is typed `'panel' | 'picture'` by the generic `SelectableCardGroup<TValue>`, so `setValue('layout', next)`
  type checks with no cast.

4. **"In the shop" card:** when `picture`, draw `<HeroPicturePreview view={view} imageUrl={urlOf(view ===
   'desktop' ? desktopId : phoneId)} background={preview.backgroundColor} />` in place of the two panel previews.
   Keep the Computer / Phone control: the owner must see both pictures.
5. **"Words" card:** when `picture`, show only the headline box and the `LinkPicker`. The headline box takes the
   picture labels: `label={t(picture ? '…pictureHeadline' : '…headline')}`, and the same for the placeholder and
   the hint. Hide the Button, Tag and Line boxes. Hidden boxes keep their values (they are only not drawn), so a
   switch back shows what was typed.
6. **"Pictures" card:** when `picture`,
   - leave out each `PictureField`'s `alt`, `altPlaceholder` and `altError` (P4),
   - use the picture hints (`pictureDesktopHint`, `picturePhoneHint`),
   - use `aspectClass="aspect-[1280/280]"` and `cover` on the computer box, so the box shows the picture as the
     shop will.
7. **"Colors" card:** not drawn when `picture`.
8. **"Tile layout" card:** `showTileLayout && !picture` (P9).

Conditional rendering with `{!picture && (…)}` unmounts the boxes. With react-hook-form's default
`shouldUnregister: false` the values stay in the form and go back with the save. Do not set `shouldUnregister` on
this form: that would drop the button label and the colors and break P2.

### 10.5 The Appearance page (`apps/app/src/routes/storefront-appearance.tsx`)

In `HeroCard`, when `hero.layout === 'picture'`, draw `HeroPicturePreview` (desktop from `sm`, phone below, like
today's two `div`s) with `hero.desktopImage.url` and `hero.phoneImage.url`. The line under it keeps
`hero.headline`, which is now "what the banner says", and "Goes to …".

The Appearance route's chunk is near its budget (CLAUDE.md: 164.8 of 170 KB after 29e). `HeroPicturePreview` is a
few hundred bytes, but run `pnpm test:bundle-size` after the change. If it goes over, move the hero card's previews
into a lazy chunk, as the design cards are.

## 11. Words

English (`packages/i18n/src/locales/en.ts`, under `storefront.appearance.hero`):

```ts
        // Step 33: the hero's two layouts
        layoutTitle: 'Banner type',
        layoutPanel: 'Words beside a picture',
        layoutPanelHint: 'Your headline and button on a colored panel, with a product picture on the right.',
        layoutPicture: 'One full picture',
        layoutPictureHint: 'A banner you made with its words in it, across the whole width.',
        pictureHeadline: 'What the banner says',
        pictureHeadlinePlaceholder: '10% cash-back on every order this week',
        pictureHeadlineHint:
          'The words in your pictures, read out to people who can’t see them. Not drawn on the banner.',
        pictureDesktopHint:
          'Fills the whole banner, 1,280 × 280 pixels on a computer. Upload 2,560 × 560. Keep the words away from the edges.',
        picturePhoneHint:
          'Fills the banner on phones, 361 × 220 pixels. Upload 1,083 × 660, with bigger words than on the computer picture.',
        // P5: the button label a picture hero keeps for the panel layout
        buttonDefault: 'Shop now',
```

Bangla (`bn.ts`, same keys):

```ts
        layoutTitle: 'Banner-এর ধরন',
        layoutPanel: 'ছবির পাশে লেখা',
        layoutPanelHint: 'রঙিন panel-এ আপনার headline আর button, ডানদিকে product-এর ছবি।',
        layoutPicture: 'একটা পুরো ছবি',
        layoutPictureHint: 'আপনার বানানো banner, লেখা সহ, পুরো চওড়া জুড়ে।',
        pictureHeadline: 'Banner-এ কী লেখা আছে',
        pictureHeadlinePlaceholder: 'এই সপ্তাহে প্রতিটা অর্ডারে ১০% ক্যাশব্যাক',
        pictureHeadlineHint:
          'ছবির লেখাগুলো, যাঁরা দেখতে পান না তাঁদের পড়ে শোনানো হয়। Banner-এ দেখানো হয় না।',
        pictureDesktopHint:
          'কম্পিউটারে পুরো banner জুড়ে, ১,২৮০ × ২৮০ pixel। ২,৫৬০ × ৫৬০ আপলোড করুন। লেখা কিনারা থেকে দূরে রাখুন।',
        picturePhoneHint:
          'ফোনে পুরো banner জুড়ে, ৩৬১ × ২২০ pixel। ১,০৮৩ × ৬৬০ আপলোড করুন, কম্পিউটারের ছবির চেয়ে বড় লেখায়।',
        buttonDefault: 'এখনই কিনুন',
```

The type check fails if `bn.ts` misses a key, so add both in the same change.

## 12. CLAUDE.md

Update these places when the code is done:

- **"Storefront components" → Hero banner:** one sentence at the end: "A hero may instead be one full picture
  (`layout = 'picture'`, step 33): the computer picture from `md` at 1280:280, the phone picture below at 361:220,
  `object-cover`, radius 16, no panel, scrim or words; the whole banner is one link named by the headline."
- **"App UI design system" → Hero banner page:** the "Banner type" card first, and what the picture layout hides.
- **"Bento design" → Layout:** "a picture hero is a full-width row above the grid, at its own shape; the side then
  takes the grid's whole width".
- **The list of intended differences from Figma** at the top of "Storefront design system": add "the full-picture
  hero".

## 13. Tests

**Contracts:**

- `storefront-designs.spec.ts`: `heroBannerSchema` parses a hero with no `layout` as `'panel'` (an API from before
  the step); it parses `layout: 'spiral'` as `'panel'` (a later layout on an older shop) and keeps `'picture'`.
- `storefront-appearance.spec.ts`: a form with no `layout` saves `'panel'`; a hero with unreadable button colors, a
  pale panel and a highlight not in the headline is refused as a panel and accepted as a picture; `'spiral'` is
  refused.

**API** (`apps/api/src/storefront/storefront-appearance.int.spec.ts`):

- "makes the hero one full picture…": a picture saved with the button's words in the button's color is accepted, the
  words and colors are kept, the shop's home answer says `layout: 'picture'`, the audit log's newest row for the hero
  has `layout: { from: 'panel', to: 'picture' }`, and back on the panel the contrast check refuses the same colors.
- "keeps a hero's layout to the two it knows": `layout = 'spiral'` by hand fails on `storefront_banners_layout_check`.
- "keeps a picture banner on the panel layout" (in the blocks' tests, once a picture banner exists): it reads
  `'panel'`, and `'picture'` by hand fails on the same check.

**Shop unit** (`apps/shop/src/designs/bento/bento-grid.spec.ts`, "with a full-picture hero"): with a tile, `banner`
is the hero, `hero` is `null` and `side.wide` is `true`; alone, the plan is `{ banner, hero: null, side: null }`,
never `null`; a panel hero leaves `banner` `null`. The old "nothing beside it" test now expects `banner: null` too.

**Shop e2e.** The mock needs a picture hero without changing the hero the Classic and Bento suites see:

- `astro.config.ts`: a new optional env field `SHOP_MOCK_HERO`, like `SHOP_MOCK_DESIGN`. Only the mock reads it.
- `src/data/mock/mock-source.ts`: `withMockHero(source, layout)`. With `'picture'` it gives the home answer's hero
  `layout: 'picture'`, the Mega Sale banner's two pictures (a picture with its words in it) and a matching headline;
  with anything else it returns the source as it is.
- `src/data/source.ts`: wraps both the mock source and `mockPreviewSource(preview)`, so the design preview token
  `mock-preview-bento0000` shows Bento's picture hero from the same server.
- `e2e/playwright.config.ts`: a third `webServer` on port 4333 (`SHOP_MOCK_HERO: 'picture'`, no build, like the
  Bento one), and two projects, `hero-picture` (1440px) and `hero-picture-phone` (Pixel 7), with
  `testMatch: 'hero-picture.e2e.ts'`. The Classic projects' `testIgnore` leaves the file out.
- `e2e/hero-picture.e2e.ts`: on Classic, the banner is one link named by the headline, with no `h2`, no button and
  an image with `alt=""`; on Bento (through the preview token) it is the first link of the "Offers and picks" region
  with more links under it; on both, the box has the picture's ratio (within 1% of 1280/280, or 361/220 on the
  phone) and the page never scrolls sideways.

**App:**

- `src/lib/storefront-appearance.spec.ts`: `heroFormInput` gives a picture's two pictures the headline as alt text
  (and the result parses), and leaves a panel's alt texts alone.
- `e2e/storefront-appearance.e2e.ts`, "makes the hero one full picture…": picking "One full picture" hides the
  Button, Tag, Panel, alt text boxes and the Tile layout card; "What the banner says" is filled and saved; the
  Appearance page shows it; back on the panel, the button label and the panel color are what they were.

**Classic guard** (`pnpm --filter @omnivo/shop test:guard`), after the step: nirvorshop's nine pages must not
change.

## 14. Break it on purpose

Each of these must make a named test fail. Put the code back after each one.

1. Change `.catch('panel')` to `.default('panel')` in § 7.1: the "unknown layout" contract test fails.
2. Remove the `if (value.layout === 'picture') return;` from `checkHeroContrast`: the contract test with the same
   button colors fails.
3. In `planBentoGrid`, keep `home.hero` in place of `hero` for the side: the "picture hero with a spotlight" unit
   test fails (`side.wide` is `false`).
4. Set `shouldUnregister: true` on the hero form: the app e2e "switch back" test fails (the button label is gone).
5. Drop the layout check from the migration and insert an image banner with `'picture'`: the API integration test
   fails.

## 15. Checks (CLAUDE.md rule 8)

Ran here on 2026-12-11 (Windows), and passed:

- Type check: `db`, `contracts`, `i18n`, `api`, `app` (with `e2e`, `scripts` and `sw`) and the shop's `astro check`
  (0 errors).
- Unit tests: the contract specs `storefront-appearance.spec.ts` and `storefront-designs.spec.ts` (93),
  `bento-grid.spec.ts` (14), the app's `src/lib/storefront-appearance.spec.ts` (12).
- The step's e2e tests: the shop's `hero-picture` and `hero-picture-phone` projects (4), and the app's hero tests in
  `storefront-appearance.e2e.ts` (the old one and the new one, desktop and phone).
- The Bento Playwright project: everything passed but two tests in `bento/header.e2e.ts` (the delivery area cookie),
  which failed only in the full parallel run and passed when run alone. They do not touch the hero.
- The Classic guard (`pnpm --filter @omnivo/shop test:guard`): all 18 pages unchanged, so nirvorshop's shop looks
  the same.
- Bundle size: the Appearance chunk is 166.2 of 170 KB, the hero page 154.7 KB.
- OpenAPI: `openapi.json` regenerated (only `layout` was added) and `test:openapi` passes.
- Boundaries: no violations.
- Prettier `--check` on every changed file.

Not run here:

- **The API's integration specs** (`storefront-appearance.int.spec.ts`, with the new layout tests) and **`pnpm
  db:migrate`**: this machine has no `.env` and no database. CI runs the integration suite on the push; run the
  migration on the dev database on the next machine that has one, before the push to `dev` if possible.
- The "break it on purpose" list (§ 14): not run yet.
- Left to CI: lint, the full integration suite, tenant leak, every e2e suite in full, and the build.

## 16. Open points

- **P9 with Sunan Mart:** a full-width picture above Bento's grid, or the 2 × 2 tile with the picture `object-contain`
  on the panel color (the words never cut, but bands of color around the picture). The guide assumes the first.
- **The demo:** after the deploy, save a picture hero on the demo shop with a real 2,560 × 560 picture and look at it
  at 768, 1024, 1280 and 1440px and on a phone. Then switch back to the panel and check that nothing was lost.
- **Sharper computer pictures** (a 2560px `xwide.webp` in the image job), only if the owners find 1600px soft.
