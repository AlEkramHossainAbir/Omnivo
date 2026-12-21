# Step 38: fast navigation on Classic

Status: written on 2026-12-20, built and checked on 2026-12-21 (§ 16). The decisions in § 1 were agreed on
2026-12-20 (P1–P6, all as recommended).

## 0. Why this step

A shopper on nirvorshop (Classic, production) sees a full page load on every click: the browser's loading bar, a
blank screen, then the page drawn again. Bento's shops do not, since step 29c
([step-29c-bento-pages.en.md](step-29c-bento-pages.en.md) § 1). Step 29c built four layers:

| Layer | What it does | Classic today |
|---|---|---|
| A. Client-side router | Swaps the page without a full load and keeps the header and the cart drawer | No |
| B. Intent prefetch | Fetches the next page while the pointer or the finger is on its link | No |
| C. Stale answers on the shop's server | The server answers at once from an answer up to 60 seconds old | **Yes**, since 29c (shared code) |
| D. Nothing to wait for after the swap | The card's small photo shows at once on the product page | No |

29c § 1.9 left layers A, B and D for Classic as "its own small step after Bento has run on the demo". Bento has run
in production since 2026-12-13 (Sunan Mart), so this is that step.

The look does not change. A Classic page after this step draws the same pixels as before: the Classic guard must
pass unchanged. Only what happens between two pages changes.

## 1. Decisions (agreed 2026-12-20)

| # | Decision | Why |
|---|---|---|
| P1 | **The header and the cart drawer are persisted** (`transition:persist`). The category drawer is **not**. | The header holds the cart count and the search box; the cart drawer holds the quote. Both are the same on every page. The category drawer marks the list on screen (its `current` prop, a ticked row and an open group). A persisted drawer would keep the old page's mark. It is closed on every click anyway, so drawing it again costs nothing. |
| P2 | **The search box keeps its words** after a swap (a persisted header is not drawn again). | Bento does the same. A shopper who searched "neem" and opened a product can change one word instead of typing it all again. A full load (a reload, a shared link) still shows the page's own words. |
| P3 | **No photo move from the card to the gallery** (Bento's `transition:name`, 29c D7). Classic keeps the 160ms cross-fade it has today. | The rule for this step is "the look must not change". The move is a visible new motion. |
| P4 | **Back to a list keeps the cards Load More added**, with Bento's `list-memory.ts`. | Today the browser's back/forward cache keeps the whole page after a full load. The router fetches the list again on Back, so without this the shopper would lose 40 cards and land past the page's end. Without P4 this step would make Classic worse. |
| P5 | **Classic gets `fast_navigation`**, so its browsing pages send `Cache-Control: private, max-age=10`. | Without it the click asks the server again and the prefetch saves nothing (29c.8). A change in the ERP then takes up to about 70 seconds to show on a Classic shop (60 on the server plus 10 in the browser), as on Bento. |
| P6 | **Shared code moves to `src/lib/`**: `prefetch-intent.ts`, `prefetch-target.ts`, `list-memory.ts`, `photo.ts` (with their tests). | Classic must not import from `src/designs/bento/`. One copy means one fix. |

## 2. How it works, in one picture

```
shopper's pointer rests on a link 60 ms        lib/prefetch-intent.ts → prefetch(url)
  └─ the shop's server answers (layer C)       Cache-Control: private, max-age=10 (fast_navigation)
shopper clicks
  └─ ClientRouter (ClassicLayout <head>)       fetch(url) → the browser's prefetch cache answers
       ├─ astro:before-swap                    classic-list-controls.ts: Back? put the kept cards in
       │                                       prefetch-intent.ts / auto-load: stop this page's watchers
       ├─ swap <body>: <header> and <cart-drawer> are moved, not drawn again
       │                                       (disconnectedCallback, then connectedCallback again)
       ├─ astro:after-swap                     close the cart drawer and the phone's search row
       └─ astro:page-load                      watch the new page's Load More and cards
over 400 ms with no new page                   NavProgress.astro: a 2px accent line at the top
```

## 3. The sub-steps

| Sub-step | What | Files |
|---|---|---|
| 38.1 | Move the shared code to `src/lib/` (no behavior change) | `src/lib/*`, Bento's imports |
| 38.2 | The router, the persisted parts and the progress line | `ClassicLayout.astro`, `Header.astro`, `CartDrawer.astro`, `NavProgress.astro` |
| 38.3 | Make Classic's scripts work with the router | `ProductRow.astro`, `CategoryFilters.astro`, `pages/p/[slug].astro`, `CheckoutForm.tsx`, `OrderConfirmedDialog.astro` |
| 38.4 | Load More and Back to a list | `lib/classic-list-controls.ts`, `LoadMore.astro` |
| 38.5 | Prefetch and the gallery's small photo | `ProductCard.astro`, `ProductGallery.astro` |
| 38.6 | `fast_navigation` for Classic | `storefront-designs.ts` and two specs |
| 38.7 | Tests | `e2e/navigation.e2e.ts` |
| 38.8 | Checks, and the docs | § 11, § 13 |

Run the Classic guard **before 38.1** and keep its pictures as they are. Every sub-step after that must leave it
green:

```bash
pnpm --filter @omnivo/shop build
pnpm --filter @omnivo/shop test:guard
```

## 4. Sub-step 38.1: move the shared code

### 4.1 The moves

```bash
cd apps/shop
git mv src/designs/bento/prefetch-intent.ts   src/lib/prefetch-intent.ts
git mv src/designs/bento/prefetch-target.ts   src/lib/prefetch-target.ts
git mv src/designs/bento/prefetch-target.spec.ts src/lib/prefetch-target.spec.ts
git mv src/designs/bento/list-memory.ts       src/lib/list-memory.ts
git mv src/designs/bento/list-memory.spec.ts  src/lib/list-memory.spec.ts
git mv src/designs/bento/photo.ts             src/lib/photo.ts
git mv src/designs/bento/photo.spec.ts        src/lib/photo.spec.ts
```

`git mv` keeps each file's history, so `git log --follow` still shows why a line was written in 29c. The spec files
import their file with `./…`, and the pair moves together, so the specs need no change.

### 4.2 The imports that change

`src/lib/prefetch-intent.ts`, top of the file:

```ts
import { prefetch } from 'astro:prefetch';

import { loadsByScroll } from './auto-load';
import { LIST_GREW, prefetchTarget } from './prefetch-target';
```

`auto-load.ts` was `../../lib/auto-load` and is now beside it. `LIST_GREW` is new (§ 4.3).

Bento's files:

```ts
// src/designs/bento/Layout.astro, inside <script>
import { startIntentPrefetch } from '../../lib/prefetch-intent';

// src/designs/bento/list-controls.ts
import { forgetList, keepMore, keptList, type NextPage } from '../../lib/list-memory';
import { LIST_GREW } from '../../lib/prefetch-target';

// src/designs/bento/card-controls.ts
import { photoTransitionName } from '../../lib/photo';
```

```astro
---
// src/designs/bento/Gallery.astro
import { photoTransitionName, smallPhotoOf } from '../../lib/photo';
---
```

Run `grep -rn "designs/bento/\(prefetch\|list-memory\|photo\)\|from './\(prefetch\|list-memory\|photo\)'" src`
afterwards. It must find nothing in `src/designs/bento/`. A missed import is a build error, so the type check finds
it too.

### 4.3 One name for "the list grew"

Today Bento's `list-controls.ts` sends `new Event('bento:list-grew')` after Load More, and `prefetch-intent.ts` listens
for the same string. Once the prefetch serves both designs, a `bento:` name is wrong, and two copies of a string can
drift apart without any error. So the name becomes one constant, in `src/lib/prefetch-target.ts` (the file with no
browser import, so the list controls can import it without pulling in `astro:prefetch`):

```ts
// After Load More added cards in place: the page did not change, so astro:page-load does not come.
// The list's code sends this, and the prefetch watches the new cards and the button's new address
export const LIST_GREW = 'shop:list-grew';
```

`src/lib/prefetch-intent.ts`, the listener near the end:

```ts
  document.addEventListener(LIST_GREW, () => {
    stop();
    stop = watchPage();
  });
```

`src/designs/bento/list-controls.ts`, in `loadMore()`:

```ts
    document.dispatchEvent(new Event(LIST_GREW));
```

### 4.4 What stays

- `LIST_MEMORY_KEY` stays `'omnivo.shop.bento.lists'`. Renaming it would make every Bento shopper's Back land on the
  first page once, after the deploy. The key lives in one browser tab of one shop's address, so a Classic shop and a
  Bento shop never share it, and the word "bento" in it harms nothing.
- The comments in the moved files that say "Bento" get one line each: "Shared by both designs since step 38".

### 4.5 Run

```bash
pnpm --filter @omnivo/shop typecheck
pnpm --filter @omnivo/shop test        # the moved specs run from src/lib/ now
```

## 5. Sub-step 38.2: the router, the persisted parts and the progress line

### 5.1 `src/components/layout/ClassicLayout.astro`

In the frontmatter:

```astro
import { ClientRouter } from 'astro:transitions';

import NavProgress from '../NavProgress.astro';
```

At the end of `<head>`, after `<JsonLd>`:

```astro
    {/* Step 38: fast navigation, layer A. A click swaps the page instead of loading a new one.
        fallback="swap": a browser without view transitions (an older Safari) still swaps, with no
        animation. The default ("animate") would fake one there */}
    <ClientRouter fallback="swap" />
```

At the end of `<body>`, after `<CategoryDrawer>`:

```astro
    {/* Step 38: the 2px line at the top when a page change takes over 400 ms */}
    <NavProgress />
```

The `<script>` at the end of the layout:

```astro
<script>
  import { addToCart } from '../../lib/cart';
  import { startClassicListControls } from '../../lib/classic-list-controls';
  import { startIntentPrefetch } from '../../lib/prefetch-intent';

  // Step 38: a module script runs once per visit, not once per page: the router never loads it
  // again. So everything started here listens on `document` and serves every page
  startIntentPrefetch();
  startClassicListControls();

  // …the "Add to cart" listener, unchanged…
</script>
```

Why each part:

- **The "Add to cart" listener stays as it is.** It is one listener on `document`, added once. Under the router it
  still runs once per visit and still finds every card's button on every page, because it looks the button up at the
  click (`closest('[data-add-to-cart]')`). That is the pattern every other script in this step moves to.
- **`startIntentPrefetch()` comes before the list controls.** The order does not matter for correctness, but the
  prefetch is the first thing a shopper's pointer meets.
- `startClassicListControls()` is new in § 7.
- **No `transition:persist` on `<CategoryDrawer>`** (P1). It is drawn again on every page with the new `current`.
  Its `disconnectedCallback` already removes its two `document` and `window` listeners
  (`CategoryDrawer.astro:141`), so the old drawer leaves nothing behind. Its `pagehide` listener stays: it still
  closes the drawer before a full load (a reload, an address typed in the bar) puts the page in the browser's cache.
- **No `transition:persist` on `<PreviewBar>`**, as in Bento: its "Leave preview" form must come back to the page
  on screen.
- **`shop.css`'s `@view-transition { navigation: auto }` stays.** The router's swaps use the same
  `::view-transition-old(root)` / `-new(root)` pseudo-elements, so the 160ms cross-fade looks as it does today. The
  cross-document rule still serves the full loads that remain (a reload, `data-astro-reload`). Under
  `prefers-reduced-motion: reduce` Astro's own CSS turns the animations off, and so does the rule's own media query.

### 5.2 `src/components/Header.astro`

On the `<header>` element:

```astro
<header
  data-on-brand
  data-shop-header
  transition:persist="classic-header"
  class="…unchanged…"
>
```

`transition:persist` goes on the element itself, never on `<Header>` in the layout. On an Astro component (not an
island) the directive is not passed down, so the header would be drawn again with no error. Bento puts it on the
element for the same reason (`designs/bento/Header.astro:59`).

The header's `<script>` adds its listeners to the header's own children at the top of the module, once. That stays
correct, because the persisted `<header>` is the same element on every page: its children and their listeners move
with it. One thing must be added at the end of the script:

```ts
  // Step 38: the phone's search row covers the bar. A search sent from it swaps the results in, and
  // the header is not drawn again (persisted), so the row would stay open over the new page
  document.addEventListener('astro:after-swap', () => {
    for (const header of document.querySelectorAll<HTMLElement>('[data-shop-header]')) {
      header.removeAttribute('data-search-open');
    }
  });
```

- `astro:after-swap`, not `astro:page-load`: the row must be gone before the new page paints, or it flashes.
- It only removes the attribute. It does not call `setOpen(false)`, which would move the focus to the search button.
  The router moves the focus to the new page's top, and that is right after a search.
- The suggestion panel needs nothing: `startSearchSuggestions()` already closes it on `astro:after-swap`
  (`src/lib/search-suggest.ts:160`).
- `<cart-button>` inside the header needs nothing. Astro moves a persisted element into the new page, so its
  `disconnectedCallback` (unsubscribe) and then its `connectedCallback` (subscribe again) run. Its first value after
  the move is "the stored cart arriving" (`previous` is `undefined` again), so a swap never makes the badge pop.

### 5.3 `src/components/CartDrawer.astro`

On the root element:

```astro
<cart-drawer
  transition:persist="classic-cart-drawer"
  class="group/cart"
  …
>
```

This is the one real bug the router brings to Classic's existing code. **A persisted element is moved, and a move
runs `disconnectedCallback` and then `connectedCallback` again.** `CartDrawer`'s `connectedCallback` adds listeners
to its own children (the close buttons, the backdrop, `[data-retry]`, the lines' `click` and `change`) and never
removes them. After one page change every listener runs twice: one press on "+" adds **two** pieces. After five
page changes it adds six.

Fix it the way Bento's drawer does (`designs/bento/CartDrawer.astro:301`): one `AbortController` per connection.

```ts
  class CartDrawer extends HTMLElement {
    // …the fields as they are…
    // Step 38: every listener of one connection. A persisted drawer is moved on each page change,
    // which runs connectedCallback again; aborting in disconnectedCallback keeps one of each
    private listeners: AbortController | undefined;

    connectedCallback(): void {
      this.language = this.dataset.language === 'bn' ? 'bn' : 'en';
      this.number = new Intl.NumberFormat(this.dataset.numberLocale ?? 'en-IN');
      const dialog = this.dialog;
      this.listeners = new AbortController();
      const { signal } = this.listeners;

      document.addEventListener('click', this.onDocumentClick, { signal });
      for (const button of this.querySelectorAll('[data-close]')) {
        button.addEventListener(
          'click',
          () => {
            dialog.close();
          },
          { signal },
        );
      }
      dialog.addEventListener(
        'click',
        (event) => {
          if (event.target === dialog) dialog.close();
        },
        { signal },
      );
      dialog.addEventListener(
        'close',
        () => {
          this.stop();
        },
        { signal },
      );
      part(this, '[data-retry]').addEventListener(
        'click',
        () => {
          this.show('loading');
          this.requestQuote(0);
        },
        { signal },
      );

      const list = this.list;
      list.addEventListener(
        'click',
        (event) => {
          this.onLineClick(event);
        },
        { signal },
      );
      list.addEventListener(
        'change',
        (event) => {
          this.onQuantityTyped(event);
        },
        { signal },
      );

      // Step 38: a link inside the drawer (Checkout, a product's name) swaps the next page in
      // behind it. The drawer is persisted, so it would stay open over the new page; a full load
      // used to close it
      document.addEventListener(
        'astro:after-swap',
        () => {
          if (dialog.open) dialog.close();
        },
        { signal },
      );
    }

    disconnectedCallback(): void {
      this.listeners?.abort();
      this.stop();
    }
```

- The `document` click listener now goes with the `signal` too, so `disconnectedCallback` no longer needs its own
  `removeEventListener`. One way to clean up, not two.
- `this.stop()` stays in `disconnectedCallback`. A move during a swap stops the quote; the drawer is closed by
  `astro:after-swap` right after, and the next `open()` asks again (`quotedKey = ''`).
- The `close` event fires when `astro:after-swap` closes it, so `stop()` runs once more. `stop()` is safe to call twice
  (`unsubscribe?.()`, `controller?.abort()`).
- An `AbortController` and not a list of `removeEventListener` calls: an arrow function written inline can't be
  removed later (each `connectedCallback` makes a new one), and a forgotten removal is exactly this bug.

### 5.4 `src/components/NavProgress.astro` (new)

```astro
---
// Step 38: fast navigation's "no spinner" rule (docs/step-29c-bento-pages.en.md § 1.2) for Classic.
// The page on screen stays until the next one is in. Only when that takes over 400 ms (a prefetch
// missed on a slow network) does a 2px accent line grow at the very top. Persisted, so the script
// below keeps the same element across swaps.
// Bento has the same line in its own Layout.astro; it may use this component later (§ 10)
---

<div
  data-nav-progress
  transition:persist="nav-progress"
  aria-hidden="true"
  class="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 origin-left scale-x-0 bg-accent opacity-0 transition-[scale,opacity] duration-[2s] ease-shop data-[active]:scale-x-85 data-[active]:opacity-100"
></div>

<script>
  // Once per visit (a module script). astro:before-preparation starts a page change and
  // astro:after-swap ends it. A change that fails falls back to a full load, which ends it too
  const SLOW_MS = 400;
  let slowTimer = 0;
  const progress = (): HTMLElement | null => document.querySelector('[data-nav-progress]');

  document.addEventListener('astro:before-preparation', () => {
    window.clearTimeout(slowTimer);
    slowTimer = window.setTimeout(() => {
      progress()?.setAttribute('data-active', '');
    }, SLOW_MS);
  });
  document.addEventListener('astro:after-swap', () => {
    window.clearTimeout(slowTimer);
    progress()?.removeAttribute('data-active');
  });
</script>
```

- `aria-hidden`: the router already tells a screen reader about the new page (it announces the `<title>`). A second
  signal would only be noise.
- `pointer-events-none` and `fixed`: it never takes a click and never moves the page.
- `scale-x-85` over 2 seconds, never 100%: the line says "still working". It never pretends to know how far along the
  page is.
- The guard sees nothing: at rest the line has `opacity-0` and `scale-x-0`.
- `progress()` looks the element up each time instead of keeping it in a variable. It is persisted, so it is the same
  element anyway, but a lookup can't keep a stale element if that ever changes.

### 5.5 Run

```bash
pnpm --filter @omnivo/shop typecheck
pnpm --filter @omnivo/shop build && pnpm --filter @omnivo/shop test:guard
```

Leave the full e2e run for § 11. Some of it still fails here (Load More after a swap), and § 6 and § 7 fix that.

## 6. Sub-step 38.3: make Classic's scripts work with the router

The rules (29c § 1.4), in short:

1. A module `<script>` runs **once per visit**. Code at its top level that looks for elements
   (`document.querySelectorAll(…)`) sees only the first page.
2. Anything that belongs to one element is a **custom element**: it sets itself up in `connectedCallback` and cleans
   up in `disconnectedCallback`.
3. A listener on `document` added once at the top of a module is fine, as long as it looks the element up at the
   event (`closest(…)`).
4. A move to another page of the shop uses the router's `navigate()`, not `location.assign()`. A move to another site
   (the gateway) stays a page load.

The audit of every Classic `<script>`:

| File | Today | Under the router | Change |
|---|---|---|---|
| `SaleCountdown.astro` | custom element, `clearInterval` in `disconnectedCallback` | fine | none |
| `CartButton.astro` | custom element, unsubscribes | fine (§ 5.2) | none |
| `CartDrawer.astro` | listeners added on every connect | **double listeners** | § 5.3 |
| `CategoryDrawer.astro` | custom element, removes its listeners | fine (not persisted) | none |
| `Header.astro` | top-level loops on the header | fine once persisted | § 5.2 |
| `ProductRow.astro` | **top-level loop**, `window` `resize` never removed | dead arrows after a swap, a leak | § 6.1 |
| `LoadMore.astro` | **top-level loop** for the auto-load | no auto-load after a swap | § 7 |
| `CategoryFilters.astro` | `location.assign()` | full load | § 6.2 |
| `pages/p/[slug].astro` | `startAddFromLink()` at the top, `location.assign('/checkout')` | `?add=1` only on the first page, full load | § 6.3 |
| `islands/checkout/CheckoutForm.tsx` | `useCheckout()` without `go` | full load to the phone code | § 6.4 |
| `OrderConfirmedDialog.astro` | `location.assign(href)` | full load | § 6.5 |
| `ProductGallery.astro`, `account/OrderAgain.astro` | custom elements, listeners on their own children | fine | § 8.2 only |
| `ClassicPaidBody`, `ClassicVerifyBody` | custom elements from `src/lib/`, shared with Bento | fine (Bento runs them under the router already) | none |

### 6.1 `src/components/ProductRow.astro`: a custom element

The markup gets a wrapper:

```astro
{/* Step 38: a custom element, so the arrows work on every page the router swaps in. `contents`:
    the wrapper takes no box of its own, so the row's margins and the page look exactly as before */}
<product-row class="contents">
  <section data-product-row aria-labelledby={headingId} class="mt-4 md:mt-12">
    …unchanged…
  </section>
</product-row>
```

The script:

```astro
<script>
  // Step 38: one element per row. Today's top-level loop ran once per visit: a row on a page the
  // router swapped in had dead arrows, and every row's `resize` listener on window stayed after the
  // row was gone. The browser runs connectedCallback for every <product-row> that joins the page
  class ProductRow extends HTMLElement {
    private listeners: AbortController | undefined;

    connectedCallback(): void {
      const track = this.querySelector<HTMLElement>('[data-row-track]');
      const previous = this.querySelector<HTMLButtonElement>('[data-row-previous]');
      const next = this.querySelector<HTMLButtonElement>('[data-row-next]');
      if (!track || !previous || !next) return;
      this.listeners = new AbortController();
      const { signal } = this.listeners;

      const update = (): void => {
        // 1px of slack: a zoomed page can leave the last scroll position a fraction short
        previous.disabled = track.scrollLeft <= 1;
        next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
      };
      const move = (direction: 1 | -1): void => {
        const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        track.scrollBy({
          left: direction * track.clientWidth,
          behavior: smooth ? 'smooth' : 'auto',
        });
      };

      previous.addEventListener(
        'click',
        () => {
          move(-1);
        },
        { signal },
      );
      next.addEventListener(
        'click',
        () => {
          move(1);
        },
        { signal },
      );
      track.addEventListener('scroll', update, { passive: true, signal });
      window.addEventListener('resize', update, { signal });
      update();
    }

    disconnectedCallback(): void {
      this.listeners?.abort();
    }
  }

  customElements.define('product-row', ProductRow);
</script>
```

- **`class="contents"` (`display: contents`)** and not `block`: the wrapper takes no box, so the `<section>` still
  sits in its parent exactly as before (the same margins, the same grid or flex child). The guard must not move by a
  pixel. A custom element with no role loses nothing to `display: contents`. (That rule's known accessibility problem
  is with elements that have a role, like a `<button>` or a `<table>`.)
- The `signal` on the `window` listener fixes the leak too. Today a home page with three rows left three `resize`
  listeners after the shopper left it, and they ran on rows that no longer existed.
- `data-product-row` stays on the `<section>`: the e2e tests and other code may find a row by it.

### 6.2 `src/components/CategoryFilters.astro`: the filter panel swaps

```astro
<script>
  import { navigate } from 'astro:transitions/client';

  // …the comment as it is…
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute('data-filter-form')) return;
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
      if (typeof value === 'string' && value.trim() !== '') params.append(key, value.trim());
    }
    const search = params.toString();
    // Step 38: the router swaps the filtered list in, like a click on a chip's link
    void navigate(`${form.action}${search === '' ? '' : `?${search}`}`);
  });
</script>
```

- The listener stays on `document` and is added once (rule 3): it finds the form at the event, on whichever page.
- `void`: `navigate()` returns a promise that ends when the swap ends. Nothing waits for it, and `void` says so to
  the linter (`no-floating-promises`).
- The chips and the Sort menu are links, so the router handles them with no change.
- The panel is a native popover. It is part of the old page, so the swap removes it, open or not.

### 6.3 `src/pages/p/[slug].astro`: the shared link and Place Order

```astro
<script>
  import { navigate } from 'astro:transitions/client';

  import { startAddFromLink } from '../../lib/add-from-link';
  import { ensureInCart } from '../../lib/cart';

  // A shared link with ?add=1 puts the product in the cart once, when the page opens. Step 38: the
  // router may open a product page without loading it, and this module runs only once per visit,
  // so it also runs after every swap. It does nothing on a page without ?add=1, and it drops `add`
  // from the address the first time, so running it twice never adds twice
  startAddFromLink();
  document.addEventListener('astro:page-load', () => {
    if (window.location.pathname.startsWith('/p/')) startAddFromLink();
  });

  // "Place Order": the product goes into the cart (once), then checkout opens with the cart
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('[data-place-order]');
    const listingId = button?.dataset.placeOrder;
    if (!listingId) return;
    ensureInCart(listingId);
    void navigate('/checkout');
  });
</script>
```

- **Why both the call and the listener.** On a visit that starts on a product page, the call runs it (and
  `astro:page-load` runs it a second time, which finds no `add` left). On a visit that starts at home, the router
  runs this module when it first swaps a product page in, and `astro:page-load` comes after that. Either way the
  page with `?add=1` is served once.
- **The `pathname` check** keeps it from reading the address on every other page of the visit. Reading costs
  nothing, but a shopper on `/c/all?add=1` (a typo, an old link) should get nothing added.
- `ensureInCart` before `navigate`: the checkout page reads the cart when it opens, so the line must be in it first.
  `ensureInCart` writes to `localStorage` at once (no promise).

### 6.4 `src/islands/checkout/CheckoutForm.tsx`: the phone code swaps in

```tsx
import { navigate } from 'astro:transitions/client';
// …the other imports…

// Step 38: the phone code (or /checkout/paid) swaps in with the router, as on Bento. A function at
// the module's top, not inline: useCheckout gets the same function on every render, so nothing in
// it runs again for a new function
function goInShop(href: string): void {
  void navigate(href);
}
```

And the call:

```tsx
  } = useCheckout({ words, payments, language, numberLocale, contacts, go: goInShop });
```

- `go` already exists (`use-checkout.ts:57`). Its default is a page load "because Classic's pages have no router".
  That is no longer true.
- The gateway is still a page load: `use-checkout.ts:326` calls `location.assign(answer.paymentUrl)` itself. The
  router can't follow another site.
- The comment on `go` in `use-checkout.ts:53-56` changes to say both designs pass `navigate()`, and the default is
  for a page with no router.

### 6.5 `src/components/OrderConfirmedDialog.astro`

```astro
<script>
  import { navigate } from 'astro:transitions/client';

  import { defineOrderConfirmed } from '../lib/order-confirmed-element';

  // Step 29c.7: the element's code is shared with Bento's dialog. Step 38: Classic has the router
  // now, so "Continue shopping" swaps the home page in, as on Bento
  defineOrderConfirmed('order-confirmed', (href) => {
    void navigate(href);
  });
</script>
```

The comment in `src/lib/order-confirmed-element.ts:8-12` ("Classic loads it… Passed in, so Classic's pages never
carry the router's code") is now wrong. Change it to: "Each design passes the router's `navigate()`. Passed in, so
the element's code imports nothing from Astro and runs in the unit tests."

### 6.6 What stays a page load

- `payment-wait-element.ts`: "Try again" goes to SSLCommerz, so it stays a page load, as on Bento. Its moves to
  `/checkout/paid`, `/checkout/verify` and `/order/…` also stay page loads on both designs. They come right after a
  payment, and a full load there is safer than a cached one.
- `checkout/fake-gateway.astro` and `PreviewBar.astro` already have `data-astro-reload`.
- The forms that `POST` to their own page (`/track`, `/account`, `/account/sign-in`) are handled by the router: it
  sends the form with `fetch()` and swaps the answer in. Bento has run the same pages under the router since 29c and
  35a, so these are not new code paths.

### 6.7 Run

```bash
pnpm --filter @omnivo/shop typecheck
pnpm exec eslint apps/shop/src
pnpm --filter @omnivo/shop build && pnpm --filter @omnivo/shop test:guard
```

## 7. Sub-step 38.4: Load More and Back to a list

### 7.1 Why the Load More script moves into the layout

Today `LoadMore.astro` has its own `<script>`. Under the router that is not reliable:

- The auto-load loop at its top (`LoadMore.astro:152`) runs only for the first list of the visit.
- **Back must put the kept cards in before the router restores the scroll place.** That needs an
  `astro:before-swap` listener that already exists when Back is pressed. A component's script runs only once its
  component has been on a page, which is true here, but "it happens to be loaded" is a weak rule.

So the code moves to `src/lib/classic-list-controls.ts` and is started once by the layout, as Bento's
`list-controls.ts` is. It is a few KB, on every Classic page.

Bento's `list-controls.ts` is not reused as it is. Its markup hooks are Bento's (`data-bento-more`, `[data-card-link]`)
and it calls `syncCards()` for Bento's steppers. Both files share `list-memory.ts` and `auto-load.ts`, which hold the
rules. A shared list file for both designs is § 10.

### 7.2 `src/lib/classic-list-controls.ts` (new)

```ts
import type { TransitionBeforeSwapEvent } from 'astro:transitions/client';

import { markArrived } from './arrive';
import { watchAutoLoad } from './auto-load';
import { forgetList, keepMore, keptList, type NextPage } from './list-memory';
import { LIST_GREW } from './prefetch-target';

// Step 38: what Classic's list does in the browser: "Load More" (LoadMore.astro) adds the next cards
// in place from the partial, the phone's scroll presses it, and Back to a list puts back the cards it
// added (list-memory.ts). It was LoadMore.astro's own script until step 38; under the router it must
// be started once per visit (ClassicLayout.astro), so everything here listens on `document`.
// Bento's list-controls.ts does the same for Bento's markup.

// The list's address in the memory: path and search, never the #part
function addressOf(url: URL | Location): string {
  return `${url.pathname}${url.search}`;
}

// The tab's storage, or null where the browser refuses it (a sandboxed frame): Back then shows the
// first page, as with no memory
function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// How long the live region stays empty before the words go in. A screen reader says a status when
// its text changes, so two loads of "20 more products" need a change in between
const ANNOUNCE_DELAY = 100;

function announce(link: HTMLAnchorElement, count: number): void {
  const status = document.querySelector<HTMLElement>('[data-listing-status]');
  if (!status) return;
  const { loadedOne = '', loadedOther = '', numberLocale = 'en-IN' } = link.dataset;
  const one = new Intl.PluralRules(numberLocale).select(count) === 'one';
  const text = (one ? loadedOne : loadedOther).replace(
    '{{count}}',
    new Intl.NumberFormat(numberLocale).format(count),
  );
  status.textContent = '';
  window.setTimeout(() => {
    status.textContent = text;
  }, ANNOUNCE_DELAY);
}

function setLoading(link: HTMLAnchorElement, loading: boolean): void {
  link.toggleAttribute('data-loading', loading);
  // A link cannot be disabled; aria-disabled says it, and the click handler ignores it
  if (loading) link.setAttribute('aria-disabled', 'true');
  else link.removeAttribute('aria-disabled');
}

// Points "Load More" at the page after the cards just added, or takes it away after the last page.
// Used on the page on screen and on the page the router is about to swap in (Back)
function pointAt(link: HTMLAnchorElement, next: NextPage | null): void {
  if (next === null) {
    link.closest('[data-load-more-box]')?.remove();
    return;
  }
  link.setAttribute('href', next.href);
  link.dataset.loadMore = next.more;
  link.dataset.prefetchNear = next.more;
}

// 'scroll': the shopper only scrolled, so nothing may take them off the page or move the focus
type Trigger = 'click' | 'scroll';

// True when the cards were added and there are more to come
async function loadMore(
  link: HTMLAnchorElement,
  partial: string,
  trigger: Trigger,
): Promise<boolean> {
  // A click follows the link instead. A scroll gives the button back, for the shopper to press
  const giveUp = (): false => {
    if (trigger === 'click') window.location.assign(link.href);
    else setLoading(link, false);
    return false;
  };
  // Read now: by the time the cards come, the router may have opened another page
  const address = addressOf(window.location);
  const grid = document.querySelector<HTMLUListElement>('[data-listing-grid]');
  if (!grid) return giveUp();

  setLoading(link, true);
  let html: string;
  try {
    const response = await fetch(partial, { headers: { accept: 'text/html' } });
    if (!response.ok) throw new Error(`load more: ${String(response.status)}`);
    html = await response.text();
  } catch {
    // The page itself knows what to do: the next cards, or the first page of a changed list
    return link.isConnected ? giveUp() : false;
  }
  // The shopper opened a product while the cards were on their way: this list is gone, and its
  // cards must not be kept or announced on the page that took its place
  if (!link.isConnected) return false;

  // A <template> parses the HTML without running it or loading its pictures: the cards' images
  // start loading when they join the page, lazily like the others
  const template = document.createElement('template');
  template.innerHTML = html;
  const cards = template.content.querySelector('[data-listing-grid]');
  if (!cards) return giveUp();
  const items = [...cards.children];
  grid.append(...items);

  // The partial's own Load More: the page after these cards. getAttribute, not .href: a link in a
  // template belongs to a document with no address, so .href would not be this site's
  const nextLink = template.content.querySelector<HTMLAnchorElement>('a[data-load-more]');
  const nextHref = nextLink?.getAttribute('href');
  const nextMore = nextLink?.dataset.loadMore;
  const next: NextPage | null =
    nextHref && nextMore ? { href: nextHref, more: nextMore } : null;

  const store = storage();
  if (store) {
    keepMore(
      store,
      address,
      items.map((item) => item.outerHTML),
      next,
    );
  }
  // After keepMore: the kept HTML must not carry the marks, or Back would play the rise again
  markArrived(items);

  const hadFocus = trigger === 'click' || document.activeElement === link;
  pointAt(link, next);
  if (next === null) {
    // The last page. The focus was on the link that went away, so it moves to the first new card's
    // name, where the shopper reads on. After a scroll the focus was elsewhere and stays there
    if (hadFocus) items[0]?.querySelector<HTMLAnchorElement>('h3 a')?.focus();
  } else {
    setLoading(link, false);
    // The prefetch fetched the old partial and stopped watching the button. The page did not
    // change, so it is told to watch the new cards and the button's new address
    document.dispatchEvent(new Event(LIST_GREW));
  }
  announce(link, items.length);
  return next !== null;
}

// Back to a list: the router has fetched the list's first page and is about to swap it in. The kept
// cards go into that new page now, before the swap: the router puts the scroll place back right
// after the swap, so cards added later would come too late, and the shopper would land at the first
// page's end
function restore(event: TransitionBeforeSwapEvent): void {
  const store = storage();
  if (!store) return;
  const address = addressOf(event.to);
  if (event.navigationType !== 'traverse') {
    // A visit that is not Back starts from the first page; what an earlier visit kept goes
    forgetList(store, address);
    return;
  }
  const kept = keptList(store, address);
  const grid = event.newDocument.querySelector('[data-listing-grid]');
  if (kept === null || grid === null) return;
  const template = event.newDocument.createElement('template');
  template.innerHTML = kept.cards.join('');
  grid.append(template.content);
  const link = event.newDocument.querySelector<HTMLAnchorElement>('a[data-load-more]');
  if (link) pointAt(link, kept.next);
}

// Called once per visit by ClassicLayout.astro
export function startClassicListControls(): void {
  // A full load of a list (the first page of a visit, a reload) shows the first page, so what an
  // earlier visit kept for it is stale
  const store = storage();
  if (store) forgetList(store, addressOf(window.location));

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-load-more]');
    const partial = link?.dataset.loadMore;
    if (!link || partial === undefined || partial === '') return;
    // Ctrl, ⌘ or Shift opens the next page in a new tab or window: the browser's job, not ours
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    // A second click while the cards are on their way would add them twice
    if (link.hasAttribute('data-loading')) return;
    void loadMore(link, partial, 'click');
  });

  document.addEventListener('astro:before-swap', restore);

  // On a phone the scroll presses "Load More". Watched again on every page the router swaps in,
  // and stopped before the swap, so a button of the old page never loads into the new one
  let stopWatching: (() => void)[] = [];
  const stopAll = (): void => {
    for (const stop of stopWatching) stop();
    stopWatching = [];
  };
  const watch = (): void => {
    stopAll();
    stopWatching = [
      ...document.querySelectorAll<HTMLAnchorElement>('a[data-load-more][data-auto-load]'),
    ].map((link) =>
      watchAutoLoad(link, async () => {
        const partial = link.dataset.loadMore;
        return partial ? loadMore(link, partial, 'scroll') : false;
      }),
    );
  };
  document.addEventListener('astro:before-swap', stopAll);
  document.addEventListener('astro:page-load', watch);
  // This module may run after the first page's astro:page-load was sent. Watching twice is
  // harmless: watch() stops the old watchers first
  watch();
}
```

The notable parts:

- **`loadMore()`, `announce()` and `setLoading()` are today's code from `LoadMore.astro`.** They keep
  `aria-disabled` (Classic's) and not Bento's `aria-busy`, so the Classic e2e tests that check them keep passing.
- **`link.isConnected` after the `fetch`.** Without the router a page change stopped the script, so this case could
  not happen. Now the shopper can open a product while the cards are on their way. The answer must then be dropped:
  not added, not kept, not announced. And `giveUp()` must not load the old list's next page over the product the
  shopper just opened.
- **`keepMore()` before `markArrived()`.** `markArrived()` sets `data-arrived` and a CSS variable for the rise. Kept
  HTML with them would play the rise again on Back.
- **`pointAt()` also sets `data-prefetch-near`**, so the prefetch (§ 8.1) fetches the right next partial.
- **`restore()` writes into `event.newDocument`**, the page that is not on screen yet. Writing into `document` there
  would change the old page, which is about to go.
- **`navigationType !== 'traverse'` forgets the list.** A new visit to `/c/all` by a link starts from page one. Only
  Back and Forward come back with the kept cards.
- `forgetList()` at the start covers the full load: a reload shows page one, so the kept cards must not come back on
  the next Back.

### 7.3 `src/components/LoadMore.astro`

- Delete the whole `<script>…</script>` at the end. Its code is in § 7.2 now.
- Add two attributes to the `<a>`:

```astro
  <a
    href={href}
    data-astro-reload
    data-load-more={more}
    data-prefetch-near={more}
    data-auto-load={auto ? '' : undefined}
```

- **`data-astro-reload` is required** (found while building 38.4). The router's own `click` listener on `document`
  is added first (`<ClientRouter>` is in `<head>`), so it sees the click before `classic-list-controls.ts` and swaps
  in the next page (20 cards alone, `?cursor=…` in the address). With the attribute the router leaves the link alone,
  and `prefetch-intent.ts` never fetches the whole next page on hover. Bento's `LoadMore.astro` has it for the same
  reason. Without JavaScript the link still opens the next page.

- In the frontmatter comment, change "With JavaScript the script below asks the partial…" to "With JavaScript,
  lib/classic-list-controls.ts (started by the layout) asks the partial…".

`data-prefetch-near` is what `prefetch-intent.ts` watches: when the button is 600px from the screen, the partial is
fetched ahead, so the click adds the cards at once. On a phone the prefetch skips a button the scroll is about to load
(`loadsByScroll()`), so the cards are never asked for twice.

### 7.4 Run

```bash
pnpm --filter @omnivo/shop typecheck
pnpm --filter @omnivo/shop build
pnpm --filter @omnivo/shop exec playwright test -c e2e/playwright.config.ts browse.e2e.ts --project desktop --project phone
```

`browse.e2e.ts` holds Classic's Load More tests (the live region, the phone's three automatic loads, the focus after
the last page). One changes: "on a phone the list loads as the shopper scrolls, three times, then waits for the
button" counted the partial's requests (`expect(asked).toBe(3)`). Once the scroll stops loading, the prefetch now asks
for the fourth page ahead (`data-prefetch-near`), so there are four requests and three loads. The test now checks the
cards (`toHaveCount(80)` before the press), as Bento's twin test in `e2e/bento/list.e2e.ts` does.

## 8. Sub-step 38.5: prefetch and the gallery's small photo

### 8.1 `src/components/ProductCard.astro`

On the card's link (`ProductCard.astro:49`):

```astro
      <a
        href={`/p/${listing.slug}`}
        data-prefetch-visible
        …unchanged…
      >
```

On a phone there is no hover. `prefetch-intent.ts` then fetches a card's page once the card has been half on screen
for 400 ms, at most 6 cards a page, never with Save-Data or on 2G. An attribute and not "every `<article>` link", so
a link elsewhere (the footer, a banner) never joins in. With a mouse, hover is enough and this attribute does nothing.

Classic's phone shows one card per row, so 6 cards are about three screens of a list.

### 8.2 `src/components/ProductGallery.astro`: the small photo under the large one

In the frontmatter:

```astro
import { smallPhotoOf } from '../lib/photo';

// Step 38 (layer D): the small photo the card showed (small.webp, already in the browser's cache)
// is the main photo's background, under the large one. After a swap the box shows a photo at once,
// and the sharp one covers it when it arrives. null for a photo that is not the API's large size
// (the mock's pictures): then there is nothing under it, as today
const firstSmall = first ? smallPhotoOf(first.url) : null;
// A URL from the API (imageUrlSchema allows no quote or bracket), quoted anyway
const under = firstSmall === null ? undefined : `background-image: url("${firstSmall}")`;
```

The main `<img>`:

```astro
      <img
        data-main
        src={first.url}
        alt={first.alt}
        fetchpriority="high"
        style={under}
        class="size-full bg-contain bg-center bg-no-repeat bg-origin-content bg-clip-content object-contain p-2.5 mix-blend-multiply transition-transform duration-500 ease-shop group-hover/gallery:scale-[1.04]"
      />
```

In the script, inside the thumbnail's click handler, before `main.src = photo.src;`:

```ts
          // Step 38: the small photo under the main one is the first photo's. Another photo with a
          // see-through part would show it through, so it goes once the shopper picks another
          main.style.backgroundImage = '';
```

- **The background on the `<img>` itself, not on a box under it.** `bg-origin-content bg-clip-content` and
  `bg-contain` put the small photo in exactly the area `object-contain` gives the large one, inside the same
  `p-2.5`. `mix-blend-multiply` then blends the pair with the card's white as one picture. A second element would blend
  one photo over the other and darken it. This is Bento's way (`designs/bento/Gallery.astro:36-44`).
- **The guard sees no change.** The mock's photos are not `…/large.webp`, so `smallPhotoOf()` answers `null` and no
  `style` is written. On a real shop the large photo covers the small one exactly once it is drawn.
- **No photo move from the card** (P3): no `transition:name`.
- The thumbnails keep the large photo. Swapping them to `small.webp` would save bytes, but it is not this step's job.

### 8.3 Run

```bash
pnpm --filter @omnivo/shop typecheck
pnpm --filter @omnivo/shop build && pnpm --filter @omnivo/shop test:guard
```

## 9. Sub-step 38.6: `fast_navigation` for Classic

### 9.1 `packages/contracts/src/storefront-designs.ts`

```ts
  classic: {
    availability: 'public',
    // Step 38: Classic has the router and the prefetch too, so its browsing pages may be kept in
    // the browser for a few seconds (apps/shop/src/server/browser-cache.ts)
    features: ['fast_navigation'],
```

This one word turns on `Cache-Control: private, max-age=10` and `Vary: Cookie` for Classic's browsing pages (`/`,
`/c/…` and `/more`, `/search` and `/more`, `/p/…`, `/pages/…`). Without it the router's click fetches the page again
from the server, and the prefetch was for nothing (29c.8 found this on Bento). `private` keeps Cloudflare out:
another tenant's host and another shopper's cookies never share an answer.

It also means **every design now has `fast_navigation`**. The feature stays, because the next design may not have a
router.

The ERP's "Changes show in the shop within a minute" line stays. In the worst case a price changed in the ERP takes
about 70 seconds to show (60 on the server, plus 10 in a browser that prefetched the page). The money a shopper pays
always comes from the quote, never from the page.

### 9.2 `packages/contracts/src/storefront-designs.spec.ts:62-66`

```ts
  it('starts every shop on Classic, which any shop may use and which needs no feature but the router', () => {
    expect(SHOP_DESIGN_DEFAULT).toBe('classic');
    expect(SHOP_DESIGNS.classic.availability).toBe('public');
    // Step 38: fast navigation changes no data and no screen of the ERP, only how the shop moves
    for (const feature of SHOP_DESIGN_FEATURES) {
      expect(designHas('classic', feature)).toBe(feature === 'fast_navigation');
    }
  });
```

The test's point was "Classic shows none of the shared data that only some designs show". That still holds, and the
test says it more exactly now: one feature, named.

### 9.3 `apps/shop/src/server/browser-cache.spec.ts`

```ts
  it('keeps nothing of a post', () => {
    expect(keepsInBrowser('bento', 'POST', '/c/all')).toBe(false);
    expect(keepsInBrowser('classic', 'POST', '/c/all')).toBe(false);
  });

  // Step 38: Classic has the router too
  it('keeps a Classic shop’s browsing page too', () => {
    expect(keepsInBrowser('classic', 'GET', '/c/all')).toBe(true);
  });
```

And the last case:

```ts
  it('keeps a Classic shop’s product page like a Bento shop’s', () => {
    const response = page();
    addBrowserCache('classic', get('/p/neem'), '/p/neem', response);
    expect(response.headers.get('Cache-Control')).toBe(`private, max-age=${String(BROWSER_KEEP_SECONDS)}`);
    expect(response.headers.get('Vary')).toBe('Cookie');
  });
```

Check the exact header text against the Bento case above it in the same file, and copy its form.

### 9.4 Run

```bash
pnpm --filter @omnivo/contracts build
pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/shop test
```

The shop reads `@omnivo/contracts` from `dist/`, so build it before the shop's tests.

## 10. Optional cleanup (not in this step)

- **Bento's progress line** in `designs/bento/Layout.astro:100-110` and `:132-147` is the same as `NavProgress.astro`.
  Bento can use the component. Its persist name changes from `bento-nav-progress` to `nav-progress`, which only matters
  for a tab open during the deploy.
- **One list file for both designs.** `classic-list-controls.ts` and Bento's `list-controls.ts` differ in the markup
  hooks (`data-load-more` / `data-bento-more`, the card link) and in Bento's `syncCards()`. A shared
  `startListControls({ more: 'data-load-more', cardLink: 'h3 a', afterAdd })` could serve both. Leave it until a third
  design needs it.

## 11. Sub-step 38.7: tests

### 11.1 `apps/shop/e2e/navigation.e2e.ts` (new)

It runs in the `desktop` and `phone` projects (Classic), which match every `*.e2e.ts` outside `bento/`, `cod-check/`
and `accounts/`.

```ts
import { expect, test, type Page } from '@playwright/test';

// Step 38: fast navigation on Classic (docs/step-38-classic-fast-nav.en.md). A shopper's way through
// the shop with no page load, the prefetch used by the click, and the three places Classic's own
// scripts broke under the router: the cart drawer's stepper, a product row's arrows and Back to a
// list after Load More. It runs at 1440px and at 390px, except where it says why not.

const SHAMPOO = {
  slug: 'himalaya-anti-dandruff-shampoo-180ml',
  name: 'Himalaya Anti-Dandruff Soothing & Moisturizing Shampoo',
};

// A value on `window` that a full page load would wipe out. A swap keeps the same window
async function markWindow(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { classicMarker: 1 });
  });
}

async function windowKept(page: Page): Promise<boolean> {
  return page.evaluate(() => 'classicMarker' in window);
}

function cards(page: Page) {
  return page.getByRole('main').getByRole('article');
}

// The category drawer's "All Products": a link every Classic page reaches from the header
async function openAllProducts(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Categories', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Categories' })
    .getByRole('link', { name: 'All Products' })
    .click();
  await expect(page).toHaveURL('/c/all');
}

test('a shopper’s way through the shop never loads a page, Back and Forward included', async ({
  page,
}) => {
  await page.goto('/');
  await markWindow(page);
  const header = await page.locator('[data-shop-header]').elementHandle();

  await openAllProducts(page);
  // The drawer was drawn again with the new page (P1): closed, with All Products marked
  await expect(page.getByRole('dialog', { name: 'Categories' })).toBeHidden();

  const link = cards(page).first().getByRole('link');
  const href = (await link.getAttribute('href')) ?? '';
  await link.click();
  await expect(page).toHaveURL(href);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL('/c/all');
  await page.goForward();
  await expect(page).toHaveURL(href);

  // The same window all the way, and the same header element (persisted, never drawn again)
  expect(await windowKept(page)).toBe(true);
  expect(
    await page.evaluate((old) => old === document.querySelector('[data-shop-header]'), header),
  ).toBe(true);
});

test('a page fetched ahead is used by the click', async ({ page, isMobile }) => {
  // On a phone the fetch starts at the touch itself; the desktop project checks the hover
  test.skip(isMobile, 'hover prefetch is for a mouse');
  await page.goto('/c/all');
  const link = cards(page).first().getByRole('link');
  const href = (await link.getAttribute('href')) ?? '';
  // Chrome's own record of each answer for the product's address: from the network or from the
  // prefetch cache (Playwright's events do not say)
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const answers: boolean[] = [];
  cdp.on('Network.responseReceived', (event) => {
    if (new URL(event.response.url).pathname === href) {
      answers.push(event.response.fromPrefetchCache ?? false);
    }
  });
  const fetched = page.waitForResponse((response) => new URL(response.url()).pathname === href);
  await link.hover();
  await (await fetched).finished();
  await link.click();
  await expect(page).toHaveURL(href);
  // The prefetch's answer from the server, then the click's from the prefetch cache. Without
  // fast_navigation (P5) both came from the server
  expect(answers).toEqual([false, true]);
});

test('the cart drawer adds one piece per press after the page changed', async ({ page }) => {
  await page.goto(`/p/${SHAMPOO.slug}`);
  await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
  // Two swaps: the persisted drawer is moved twice. Before § 5.3 each move added its listeners again
  await openAllProducts(page);
  await cards(page).first().getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Cart, 1 item' }).click();
  const drawer = page.getByRole('dialog', { name: 'Your Cart' });
  await drawer.getByRole('button', { name: `One more ${SHAMPOO.name}` }).click();
  await expect(drawer.getByRole('textbox', { name: `How many ${SHAMPOO.name}` })).toHaveValue('2');

  // Checkout from the drawer swaps the checkout in, and the drawer closes behind it
  await drawer.getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL('/checkout');
  await expect(drawer).toBeHidden();
});

test('a product row’s arrows work on a page the router swapped in', async ({ page, isMobile }) => {
  // The mock's rows have 5 cards, which all fit at 1440px (the arrows are disabled there). At 1024px
  // (lg: 4 cards) they do not, so Next has somewhere to go
  if (!isMobile) await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/c/all');
  await page.getByRole('link', { name: / home$/ }).click();
  await expect(page).toHaveURL('/');
  // The first row of the home page. Before § 6.1 its arrows had no listener after a swap
  const next = page.getByRole('button', { name: 'Next products' }).first();
  const previous = page.getByRole('button', { name: 'Previous products' }).first();
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(previous).toBeEnabled();
});

test('Back to a list keeps the cards Load More added', async ({ page }, testInfo) => {
  // On a phone the cards come by themselves as the shopper scrolls; the click is the desktop's
  test.skip(testInfo.project.name === 'phone', 'desktop only');
  await page.goto('/c/all');
  await expect(cards(page)).toHaveCount(20);
  await page.getByRole('link', { name: 'Load More' }).click();
  await expect(cards(page)).toHaveCount(40);

  const link = cards(page).nth(30).getByRole('link');
  const href = (await link.getAttribute('href')) ?? '';
  await link.click();
  await expect(page).toHaveURL(href);

  await page.goBack();
  await expect(page).toHaveURL('/c/all');
  await expect(cards(page)).toHaveCount(40);
  // Load More points at the page after the 40, not at the second page again
  await page.getByRole('link', { name: 'Load More' }).click();
  await expect(cards(page)).toHaveCount(60);
});

test('the phone’s search row closes once the results are in', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the search row is the phone’s');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open search' }).click();
  await page.getByRole('searchbox', { name: 'Search the shop' }).fill('neem');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/search?q=neem');
  await expect(page.getByRole('button', { name: 'Close search' })).toBeHidden();
  // The persisted header keeps the words (P2): the row, opened again, still holds them
  await page.getByRole('button', { name: 'Open search' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search the shop' })).toHaveValue('neem');
});
```

Notes on the tests:

- **The mock's data.** The row test needs the home page's first row to have more cards than fit. At 390px it has;
  at 1440px the mock's 5 cards all fit and Next is disabled, so the desktop project draws the page at 1024px (4 cards). The Back test needs `/c/all` to have more
  than 60 listings (the mock has; `browse.e2e.ts` loads 60 on the phone). If the mock changes, pick another row or
  list, never a sleep.
- **No upper bound on time.** As in Bento's test, the proof that the prefetch was used is `fromPrefetchCache`, not
  milliseconds. A busy laptop takes over a second to parse a page.
- **The stepper test is the guard for § 5.3.** Remove the `{ signal }` from the lines' `click` listener and it fails
  with `3` (break it on purpose, § 12).
- The searchbox's name is `shop.header.searchLabel` ("Search the shop"), the hidden `<label>` around the box. Once
  the phone's search row closes the box is hidden, so the test opens the row again to read its words.

### 11.2 Tests that may need a change

The existing Classic tests click links and check the address and the content, which work under the router unchanged.
Check these by hand when they fail:

- `e2e/tracking.e2e.ts:95` calls `page.waitForLoadState()` after the `/track` form's POST. Under the router the POST
  is the router's `fetch()`, so `waitForResponse` still sees it, but no new load comes and `waitForLoadState()`
  returns at once. It is removed: every caller already checks what the page shows next. The router does swap the
  429 page in, and that broke the limit test's `toBeFocused()`: **a browser honours `autofocus` only on a full page
  load, and Astro's router never looks at it.** As built, `src/lib/swap-autofocus.ts` (`startSwapAutofocus()`,
  started in `ClassicLayout.astro`'s script next to `startClassicListControls()`) focuses the first `[autofocus]`
  on `astro:page-load` after a swap (not on the first load, which is the browser's). `page-load`, not `after-swap`,
  so it comes after the router puts back a persisted element's focus. Bento's `TrackBody.astro` and the account
  pages use `autofocus` the same way and have the same gap; Bento's tests never checked the focus. Not fixed there
  in this step.
- A test that counts page loads, or listens for `load` / `framenavigated`, now sees none.
- `classic-guard.guard.ts` goes straight to each page with `goto` (a full load) and waits for `networkidle`. On the
  phone the prefetch may fetch up to 6 cards' pages after 400 ms. `networkidle` waits for them, so the pictures stay
  the same, only a little later.

## 12. Break it on purpose

Run each, see the named test fail, then undo it (copy the file first; do not `git checkout` a file with other work in
it):

| Break | Test that must fail |
|---|---|
| Remove `{ signal }` from the cart drawer lines' `click` listener | "the cart drawer adds one piece per press…" (value `3`) |
| In `ProductRow.astro`, go back to the top-level `for` loop | "a product row's arrows work…" |
| Remove `document.addEventListener('astro:before-swap', restore)` | "Back to a list keeps the cards…" (20, not 40) |
| `features: []` for Classic again | "a page fetched ahead is used…" (`[false, false]`) and the two specs of § 9 |
| Remove `transition:persist` from the `<header>` | "a shopper's way…" (the header element is not the same) |

## 13. Sub-step 38.8: checks (rule 8)

| Check | Where |
|---|---|
| `pnpm --filter @omnivo/contracts build && pnpm typecheck` | here |
| `pnpm test` (unit, includes the moved specs and § 9) | here |
| `pnpm format` (no `warn` line) | here |
| `pnpm exec eslint apps/shop/src apps/shop/e2e` | here (the step's own files) |
| The Classic guard, `pnpm --filter @omnivo/shop test:guard`, before 38.1 and after every sub-step | here only (CI can't) |
| `e2e/navigation.e2e.ts` and `e2e/browse.e2e.ts`, `desktop` and `phone` projects | here (the step's own tests) |
| `e2e/bento/navigation.e2e.ts`, `bento` and `bento-phone` (38.1 moved Bento's files) | here |
| The break-it checks of § 12 | here only |
| Script size: `pnpm --filter @omnivo/shop build`, then the gzip size of a Classic page's scripts before and after (expect about +12 KB: the router about 10, the prefetch under 2) | here, written into § 16 |
| The shop's whole e2e suite, lint, build, every other suite | CI |

No migration, no API change, no new `.env` name.

## 14. Deploy

1. Push to `dev`. CI runs everything, and the demo gets it.
2. On `demo-shop.omnivosoft.com` (the mock shop, Classic), check by hand on a phone and a computer: a click shows no
   loading bar; the cart drawer's "+" adds one; Back after Load More keeps the cards; the checkout with Cash on
   Delivery reaches the phone code and "Order Confirmed"; "Pay online" still opens the gateway's page (the test page
   on the demo).
3. Merge into `main`. After the production deploy, open nirvorshop (`nirvorshopbd.com`) and do the same walk once with
   a real product. Check `curl -sI https://nirvorshopbd.com/c/all | grep -i cache-control` says
   `private, max-age=10`.

Rolling back is a revert of the commit. Nothing is stored that the old code can't read (the kept lists are in the
tab's `sessionStorage` and are ignored by the old code).

## 15. What to update in the docs when this is built

- `CLAUDE.md` → "Pending work": remove "Fast navigation on Classic".
- `CLAUDE.md` → "Storefront designs": a line "Fast navigation on Classic (step 38): the router, the persisted header
  and cart drawer (not the category drawer), the shared prefetch, Back keeps Load More's cards
  (`lib/classic-list-controls.ts`), `fast_navigation` in Classic's features. Guide: docs/step-38-classic-fast-nav.en.md."
- `CLAUDE.md` → "Bento design" → "Fast navigation": `prefetch-intent.ts` and `list-memory.ts` are in `src/lib/` now.
- `CLAUDE.md` → "Storefront design system": a short note that Classic's page change has no loading bar, and the
  2px line after 400 ms.
- `docs/step-29c-bento-pages.en.md` § 1.9: one line at its end, "Done in step 38".

## 16. Checks that ran

Run on 2026-12-21, on a Mac.

### 16.1 Ran here

| Check | Result |
|---|---|
| `pnpm --filter @omnivo/contracts build && pnpm typecheck` | Passed. The first run of `@omnivo/api` ran out of memory (exit 134, not a type error); `@omnivo/api` and `@omnivo/app` then passed on their own with `NODE_OPTIONS=--max-old-space-size=8192`. |
| `pnpm test` (unit) | Passed. `apps/api/src/documents/pdf.spec.ts` timed out once while every package ran at the same time (12.5 s); alone it passed, 5 of 5 in 1.5 s. Step 38 does not touch it. |
| `pnpm format` | Passed for the repo. The only `warn` lines were 7 files in `.playwright-mcp/`, the Playwright MCP's own files. Git ignores them, so CI never sees them. |
| `pnpm exec eslint apps/shop/src apps/shop/e2e` | No problems. |
| The Classic guard (`pnpm --filter @omnivo/shop test:guard`) | All 18 pictures match (9 pages at 1440 and 390px). The pictures are from 2026-12-15, before step 38. |
| `e2e/navigation.e2e.ts` and `e2e/browse.e2e.ts` (`desktop`, `phone`), `e2e/bento/navigation.e2e.ts` (`bento`, `bento-phone`) | 32 passed. 12 skipped: each of those tests is for the other screen size, and skips itself on purpose. |
| The tests of `/checkout/paid`: `payments.e2e.ts`, `bento/basket.e2e.ts`, `bento/flow.e2e.ts`, `cod-check/` (projects `desktop`, `phone`, `bento`, `bento-phone`, `cod-call`, `cod-no-check`) | 44 passed, 1 skipped (a test for the other screen size). Run after the fix in § 16.3. |
| Script size (below) | Measured. |

### 16.2 Script size

The gzip size (level 9) of every script a page loads, with the scripts they import. The "before" is commit
`c9b95a3` (no step 38), built in a separate git worktree.

| Page | Before | After | Change |
|---|---|---|---|
| `/` and `/c/all` | 9.8 KB (14 files) | 16.7 KB (16 files) | +6.9 KB |
| `/checkout` (the checkout island included) | 133.5 KB (20 files) | 141.5 KB (23 files) | +8.0 KB |

This is less than the +12 KB that § 13 expected.

### 16.3 A bug these checks found, and its fix

The test `[cod-call] "Pay on delivery" after a failed payment goes straight to the order` failed from time to time with
step 38: 3 times in 45 runs. On commit `c9b95a3` (no step 38) it failed 0 times in 60 runs.

The cause: "Try again" and "Pay on delivery instead" on `/checkout/paid` are `type="button"`. Their click listeners are
added in `<payment-wait>`'s `connectedCallback`. A press that came before that script ran did nothing, and said
nothing. This gap was there before step 38. But a Classic page now loads the router's scripts first, so the gap got
longer. In one failed run's trace, the click came 270 ms before the browser even asked for `payment-wait-element.js`.
A shopper on a slow phone would see the same dead button.

The fix:

- Both buttons are drawn with `aria-disabled="true"`, in `src/components/pages/ClassicPaidBody.astro` and in
  `src/designs/bento/PaidBody.astro` (both designs use the same element).
- `src/lib/payment-wait-element.ts`: at the end of `connectedCallback`, after both listeners are in place,
  `this.setBusy(null, null)` sets `aria-disabled="false"` on both.

Until the script runs, the buttons look disabled (the pages' existing `aria-disabled:` styles). A press before that
is refused openly, never lost in silence. Without a script the buttons never worked, so nothing gets worse. Playwright
waits for `aria-disabled` to go before it clicks, so no test changed. After the fix, the test passed 30 of 30 runs.

### 16.4 Break it on purpose (§ 12)

Run on 2026-12-21. Each file was copied first and copied back after its run (never `git checkout`), and the five
files were checked byte for byte against their copies at the end. Each e2e run built the shop again.

| Break | Result |
|---|---|
| `{ signal }` removed from the cart drawer list's `click` listener | Caught. "the cart drawer adds one piece per press…" failed: expected `"2"`, got `"6"` (§ 12 says `3`; the test's own numbers differ, but it fails as it should). |
| `ProductRow.astro` back to the top-level `for` loop (the file as at commit `c9b95a3`) | Not caught at first: "a product row's arrows work…" still passed. Caught after the test's fix below: it failed on `desktop` and `phone` (Next was pressed, Previous stayed disabled). |
| `document.addEventListener('astro:before-swap', restore)` removed | Caught. "Back to a list keeps the cards…" failed: expected 40, got 20. |
| `features: []` for Classic | Caught by all three: "a page fetched ahead is used…", `storefront-designs.spec.ts` (1 failed) and `browser-cache.spec.ts` (2 failed). |
| `transition:persist` removed from the `<header>` | Caught. "a shopper's way…" failed on `desktop` and `phone` (the header element was not the same one). |

**Why the product row test misses the old loop.** The test starts on `/c/all`, which has no product row. So the row's
script has never run when the router swaps the home page in, and the router runs a script it has not seen before. The
old top-level loop therefore runs once, on that home page, and the arrows work. The bug shows only when a page with
rows comes in a second time: the router does not run the script again, and the old loop leaves the arrows dead.

The fix: "a product row's arrows work…" in `e2e/navigation.e2e.ts` now starts on `/`, opens `/c/all` through the
category drawer (`openAllProducts()`), then clicks the home link, so the home page's rows come in a second time. With
the old loop (from `c9b95a3`) the new test fails on `desktop` and `phone`; the old test passes with it. With the new
element the new test passes, and so does the rest of `navigation.e2e.ts` (9 passed, 3 skipped for the other screen
size).

### 16.5 Left to CI

The shop's whole e2e suite, lint, build and every other suite of `.github/workflows/ci.yml` (rule 8).

### 16.6 A problem found on the way (not from step 38)

`pnpm --filter @omnivo/shop test:guard` runs more than the guard: it also runs the `cod-call`, `cod-no-check`,
`hero-picture` and `accounts` tests. Those projects have their own `testMatch`, and a project's `testMatch` wins over
`testMatch: '*.guard.ts'` in `e2e/playwright.guard.config.ts`. It harms nothing (the first guard run found § 16.3's
bug this way), but the guard config could keep only the `desktop` and `phone` projects. Not changed in this step.

## 17. What this step does not do

- No photo move from the card to the gallery (P3).
- No focus kept on a filter chip after a swap. The router moves the focus to the page's top, as the full load did
  before, so nothing gets worse. Bento keeps it on the chip; Classic can get it later.
- No change to Bento's behavior. 38.1 moves Bento's files and renames one event, and Bento's tests must pass unchanged.
- The thumbnails keep the large photo.
