# Step 29c: Bento's pages and fast navigation (spec)

Status: **agreed 2026-12-07** (the owner took every recommendation in § 6, D1–D12). This file takes the place of
"draw Bento's other pages on the design canvas" in [step-29-storefront-designs.en.md](step-29-storefront-designs.en.md)
§ 9.3 and § 16.6. The owner chose a Markdown spec instead of pictures. 29c is built from this file. Only D9 (the tint
colors) still needs a look at Option C's pairs before the tokens are written.

What this file covers:

1. **Fast navigation** (§ 1): a click inside the shop opens the next page at once, like an app. The owner of Sunan
   Mart asked for it, and nirvorshop's shoppers already complain about the wait on Classic.
2. **Bento's frame** (§ 2): what every Bento page shares (header, category rail, cart bar, footer, sheet, empty
   state).
3. **Bento's pages** (§ 3 and § 4): the pages Option C does not draw (list, product, cart drawer, the flow pages).
4. **Phone layout** (§ 5), **open points** (§ 6) and **tests** (§ 7).

What it does not cover: the home page and the checkout. Option C draws them, and CLAUDE.md → "Bento design" says how
they adapt to Omnivo's data. § 1 applies to them too.

Words used here:

- **Swap:** the shop replaces the page's content with the next page's, without the browser loading a new page.
- **Prefetch:** the shop asks for the next page's HTML before the click, while the pointer or finger is on the link.
- **Persisted part:** a part of the page (the header, the cart bar) that stays the same element across a swap, so it
  never redraws or flickers.
- **Stale answer:** an API answer the shop's server kept that is older than its normal 30 seconds, but still used
  while a fresh one is fetched.

---

## 1. Fast navigation

### 1.1 The problem, measured

Measured on 2026-12-07 from Dhaka with `curl`, on nirvorshop (Classic, production):

| Request | Time to the first byte | Size (brotli) |
| --- | --- | --- |
| Home, first request after a quiet period | 0.75 s | 83 KB raw, about 9 KB on the wire |
| Home, again | 0.20–0.25 s | same |
| A product page (`/p/ovaltine-400-gram`) | 0.20–0.45 s | 40 KB raw, 8.8 KB on the wire |

The CSS, scripts, fonts and photos are already cached by the browser for a year (`immutable`), so they are not the
problem. Two things are:

1. **The server answer.** Every page is drawn on the shop's server for each request. The server keeps the API's
   answers for 30 seconds, keyed by shop and address (`apps/shop/src/data/api/answer-cache.ts`). The shop's header
   data is almost always kept, but a product page is usually not: each product has its own address, so the first
   visitor in 30 seconds waits for the API (`source.product(slug)`).
2. **The full page load.** A normal link click throws the page away. The browser shows its loading bar, clears the
   screen, reads the CSS again, runs every script again and draws the photos again. Even with a fast server this
   looks like "loading" to a shopper.

### 1.2 The goal

- A click on a link inside the shop paints the next page **within 100 ms** when the page was prefetched, on a
  mid-range Android phone on 4G. That is the case for almost every click, because § 1.4 prefetches on hover and on
  touch.
- **No spinner and no blank page, ever, for a page change.** Until the next page is ready, the current page stays on
  the screen. If it takes longer than 400 ms (prefetch missed and a slow network), a 2px `accent` line grows at the
  very top of the window. Nothing else.
- The header, the category rail and the cart bar do not move or flicker between pages.
- Back and Forward are instant and land at the same scroll place.

### 1.3 The approach, in four layers

| Layer | What it does | Where | Helps |
| --- | --- | --- | --- |
| A. Client-side router | Swaps the page without a full load; keeps persisted parts | Bento's `Layout.astro` | Bento only |
| B. Intent prefetch | Fetches the next page while the pointer or finger is on the link | One Bento script | Bento only |
| C. Stale answers on the server | The shop's server answers at once from a stale answer and refreshes it in the background | `answer-cache.ts` | Every shop, Classic too (open point D2) |
| D. Nothing to wait for after the swap | The photo is already in the browser; boxes keep their size | Bento's components | Bento only |

Why this and not something else:

- **Not a full SPA (React Router, client-side data).** The shop is drawn on the server so that search engines and
  Facebook read real HTML, and so the browser never works out money (system design § 14.4). A swap of server-drawn
  HTML keeps all of that and still feels like an app.
- **Not only prefetch.** Prefetch makes the server's part free, but the browser still throws the page away and draws
  everything again. That full load is the "loading" the shoppers see.
- **Not Speculation Rules "prerender" (Astro's `experimental.clientPrerender`).** It works only in Chrome and Edge,
  it is still experimental in Astro 7, and it does not combine with the client-side router (the router takes the
  click first). Layers A and B give the same result in every browser, Safari included.
- **Not caching the shop's HTML at Cloudflare.** A shop's HTML depends on the language cookie and the shop's host,
  and decision 9 of step 29 says no shop HTML is cached. Layer C gets most of the benefit inside the shop's server,
  where the key always has the host in it.

### 1.4 Layer A: the client-side router

- Bento's `Layout.astro` puts Astro's `<ClientRouter fallback="swap" />` in its `<head>`. Classic's layout does not,
  so a Classic shop keeps normal page loads (§ 1.9).
  - Why `fallback="swap"`: a browser without the View Transitions API (older Safari) still swaps the page without a
    load, just with no animation. The default (`animate`) fakes an animation there, which is not needed.
- **Persisted parts** (`transition:persist` with a fixed name): the header (`bento-header`), the cart bar
  (`bento-cart-bar`), the cart drawer (`bento-cart-drawer`) and the category drawer (`bento-category-drawer`). They
  are the same elements on every page, so the cart count, an open drawer and the search box's text survive a click.
  - The category rail is **not** persisted: its selected chip changes with the page. It is the same HTML on most
    pages, so the swap looks still.
- **How scripts must be written in Bento** (this is the main cost of layer A; Classic's scripts are not touched):
  - A bundled `<script>` (a module) runs **once** per visit, not once per page. So it only adds delegated listeners
    on `document` (one `click` listener for every Add button, like Classic's `ShopLayout` listener does today).
  - Anything that belongs to one element is a custom element (`class extends HTMLElement`) that sets itself up in
    `connectedCallback` and cleans up in `disconnectedCallback`. A swap removes the old page's elements (their
    `disconnectedCallback` runs) and adds the new ones (their `connectedCallback` runs). Example: the sale countdown
    clears its `setInterval` in `disconnectedCallback`, or two timers would run after a few clicks.
  - A listener on `document` or `window` added inside a custom element is removed in `disconnectedCallback`.
    Classic's `CartDrawer` and `CategoryDrawer` add one in `connectedCallback`; Bento's versions must remove it.
  - Code that must run after every page change listens to `astro:page-load` (Astro fires it after the first load and
    after every swap). Use it only for things outside any element, like moving the focus.
  - No `<script is:inline>` with page logic: an inline script runs again on every swap.
- **Where a full load is still right** (`data-astro-reload` on the link or form):
  - Forms that end on another site: "Try again" and "Pay on delivery instead" on `/checkout/paid` (the first sends
    the browser to SSLCommerz), the checkout's online payment, and the test payment form on
    `/checkout/fake-gateway`. A swap fetches the page with `fetch()`, which cannot follow a redirect to another site.
  - The language switch (29d): it changes a cookie that changes every word on the page, the persisted header too.
  - Links to other sites (the courier's tracking page, social pages) are not handled by the router anyway.
- **History:** a size chip on the product page swaps with `data-astro-history="replace"`, so Back leaves the product
  instead of walking back through every size the shopper looked at.
- **Focus and screen readers:** Astro's router announces the new page's `<title>` and moves the focus to the top.
  Bento keeps that. A link that changes only a filter on the same list keeps the focus on the chip that was clicked.

### 1.5 Layer B: intent prefetch

Astro's `prefetch` is turned on in `apps/shop/astro.config.ts` with `prefetchAll: false`, so no link is prefetched
unless a design asks for it. Bento asks from one small script, `src/designs/bento/prefetch-intent.ts`, which calls
Astro's `prefetch(url)` from `astro:prefetch`:

| When | Which links | Why |
| --- | --- | --- |
| The mouse rests on a link for 60 ms | Any same-site link that is not `data-astro-reload` | A shopper moves the mouse to a link 200–300 ms before clicking; 60 ms skips links the mouse only crosses |
| A finger touches a link (`touchstart`) | Same | 80–150 ms before the click fires on a phone |
| A product card has been on the screen for 400 ms | The card's link, on touch screens only, at most 6 at a time, never with Save-Data or on 2G (`navigator.connection`) | On a phone there is no hover, and `touchstart` alone does not always cover a slow API answer. 6 is about two screens of the phone grid |
| "Load more" is within 600 px of the screen | The next page of the list (its partial, `/c/<slug>/more?cursor=…`) | The click then adds the cards at once (§ 3.1) |

Rules:

- A link is prefetched once. Astro puts the fetched page in the browser's HTTP cache (`<link rel="prefetch">`), and
  the router's click asks for it again with `fetch()`. **Changed in 29c.8 (2026-12-08):** the browser uses the kept
  page only while it is fresh, and the shop's pages had no `Cache-Control`, so the click went to the server again and
  the prefetch saved nothing. A design with the feature `fast_navigation` (Bento) now sends
  `Cache-Control: private, max-age=10` and `Vary: Cookie` on the pages a shopper browses (`/`, `/c/…` and its `/more`,
  `/search` and its `/more`, `/p/…`, `/pages/…`; never the checkout, an order, a tracking link or `/track`), from
  `apps/shop/src/server/browser-cache.ts`. `max-age=0` is not enough. `private` keeps Cloudflare out.
- The script never prefetches `/api/*`, `/checkout/*`, `/order/*` or any POST.
- A crawler runs no script, so it never prefetches anything.
- Server load: each prefetch is one page request (about 9 KB brotli). Layer C answers most of them from memory, so
  the API sees about the same traffic as today.
- Prices on a prefetched page are at most as old as today's (the server's 30 seconds, plus at most 30 more with
  layer C), plus the browser's 10 seconds since 29c.8: a change in the ERP can take up to about 70 seconds to show on
  a Bento shop. The quote stays the only source of the money a shopper pays.

### 1.6 Layer C: stale answers on the server

Change to `apps/shop/src/data/api/answer-cache.ts` (shared code):

- Every entry has two times: **fresh until** (30 s after the answer, as today) and **kept until** (60 s after it).
- A read before "fresh until" returns the kept answer (as today).
- A read between "fresh until" and "kept until" returns the kept answer **at once**, and starts one background
  request for a new one. Other reads in that time do not start another.
- After "kept until", the read waits for a new answer (as a miss does today).
- A failed background request (API down, 5xx) keeps the old answer until "kept until". Then the page fails as it
  does today.

Why 60 seconds: the ERP promises "Changes show in the shop within a minute". With layer C a change is at most 60
seconds old, so the promise still holds.

What it gives: a page that anyone opened in the last minute never waits for the API. On a shop with steady traffic
that is almost every page. Prefetch then makes the rest free.

This is the only layer that changes Classic's code path. It changes no HTML and nothing a shopper sees, but it does
change when the API is asked. Open point D2 asks whether it ships with 29c for every shop.

### 1.7 Layer D: nothing to wait for after the swap

- **The photo is already there.** A card shows `small.webp` (480 px). The product page's gallery puts the same
  `small.webp` as the image box's background (`background-image`, `contain`, the same padding), and `large.webp`
  as the `<img>` on top of it. After the swap the shopper sees the small photo at once (it is in the browser's
  cache), and the sharp one replaces it when it arrives. No empty box, no spinner.
- **The photo moves from the card to the gallery** (open point D7): the card's image box and the gallery's image box
  have the same `transition:name` (`photo-<listing id>`), so the View Transitions API slides and grows the photo
  into place in 250 ms. Under `prefers-reduced-motion: reduce` there is no animation (Bento's CSS sets
  `::view-transition-group(*) { animation: none }`; check whether Astro's own CSS already does it).
- **Boxes keep their size.** Every image box has a fixed aspect ratio or height, so nothing jumps when a photo
  arrives.
- **Fonts never load twice.** With no full load, the fonts stay loaded for the whole visit.
- **The cart is never asked again on a page change.** The cart bar is persisted, so its quote is kept across pages.
  It asks the server only after the cart changes.

### 1.8 Back to a list

After "Load more", a list has more cards than its HTML. Going to a product and back would lose them, and the scroll
place would be past the end of the page. So (open point D8):

- After each "Load more", the list keeps the added cards' HTML and the next cursor in `sessionStorage`, keyed by the
  list's address (at most the last 5 lists, at most 200 cards each).
- When the router comes back to that address (`astro:after-swap` with a Back navigation), the list adds the kept
  cards before the router restores the scroll place.
- A normal visit to the list (not Back) starts from page one, as today.

### 1.9 Classic and nirvorshop

nirvorshop must not change in step 29 (CLAUDE.md → "Storefront designs"). So:

- Layers A, B and D are in Bento's files only. A Classic page has no router and no prefetch script.
- `prefetch` on in `astro.config.ts` adds Astro's small prefetch module to Classic pages too. It does nothing there,
  because no Classic link asks for it. The Classic guard checks that nothing visible changed.
- Layer C helps nirvorshop at once if it ships with 29c (D2).
- Classic gets layers A, B and D later, as its own small step after Bento has run on the demo (open point D3). It
  needs Classic's scripts checked against the rules in § 1.4 (the sale countdown's timer, the drawers' document
  listeners, `LoadMore`'s focus).

Done in step 38 ([step-38-classic-fast-nav.en.md](step-38-classic-fast-nav.en.md)).

### 1.10 Size budget

Astro's router adds about 10–12 KB of script (gzip) to a Bento page, and the prefetch script under 2 KB. Measure it
in 29c with `pnpm --filter @omnivo/shop build` and write the real numbers here. The shop has no bundle budget test
yet; 29c adds none.

---

## 2. Bento's frame (on every Bento page)

Tokens, type, radius and motion are in CLAUDE.md → "Bento design" and are not repeated here. Two additions:

- **Text on `accent` is `brand`, never white.** White on the default accent `#2BB24C` is 2.8:1. `brand` (`#0B3B24`)
  on it is 4.55:1, and the tenant's pair already has to keep 4.5:1 (Classic's rule).
- **Tint pairs** (proposed here, to check against Option C, open point D9). The background is the image box and the
  rail's icon circle; the icon is drawn on it. Each icon keeps at least 4.5:1 on its background, and `ink` text keeps
  13:1 or more, so a tint can sit behind a badge too.

| Tint | Background | Icon | Icon on background |
| --- | --- | --- | --- |
| `green` | `#E3F4E6` | `#1E7A3A` | 4.7:1 |
| `honey` | `#FBF0D2` | `#8A5A00` | 5.2:1 |
| `amber` | `#FDE9D3` | `#9A4A08` | 5.3:1 |
| `clay` | `#F6E3DC` | `#9A3F25` | 5.4:1 |
| `olive` | `#ECEFD9` | `#5B6416` | 5.5:1 |
| `date` | `#F0E4DA` | `#6B3F22` | 7.1:1 |
| `spice` | `#FBE4DE` | `#A3301B` | 5.8:1 |
| `mint` | `#DFF4EE` | `#11735A` | 5.1:1 |
| `walnut` | `#EDE6DF` | `#5A4232` | 7.5:1 |

A category with no tint gets one by its position among the top categories (`SHOP_TINTS[index % 9]`), so a new shop
is colorful with no setup. A listing's image box uses its top category's tint.

### 2.1 Header (persisted)

- Desktop: `card` background, 1px `rule` bottom border, sticky at the top, 76px high, content 1320px. Left: the logo
  (the tenant's logo, else the Omnivo mark in `brand`, and the shop's name 22px/800 `ink`). Middle: the search pill
  (max 520px, 48px, `soft` fill, 1px `field` border, `Search01` 20px `muted` on the left, placeholder "Search for
  honey, ghee, dates…" from the words, 15px). Right: the delivery area button, the language button and the saved
  items button (all 29d; in 29c the right side is empty). No account button (Pending work) and no cart button (the
  cart bar is the way to the cart, § 2.3; an empty cart has nothing to open).
- Search submits to `/search?q=…` through the router. The box keeps its text after the swap (persisted).
- Phone: 60px, the logo on the left (shop name 18px/800, cut with "…"), on the right a 44px `soft` round search
  button (`Search01`). The search button opens a search row under the header (the pill at full width with a close
  button), not a new page.

### 2.2 Category rail

- Under the header on home, list, product and 404 pages; not on the flow pages.
- One row of chips that scrolls sideways (scroll snap, no scrollbar, a 24px fade at each edge while there is more).
  "All" first (`all` icon, links to `/c/all`), then the top categories in the tenant's order.
- A chip: 48px high, radius 999, 1px `field` border, `card` fill, padding 6px 16px 6px 6px; a 36px circle in the
  category's tint with its 20px icon (HugeIcons, from the icon key), 10px gap, the name 15px/600 `ink`, then the
  second name 14px/500 Hind Siliguri `muted` after 6px. Hover: `brand` border, the icon turns 8° and grows to 110%
  (Option C's motion; none under reduced motion).
- Selected (the list on screen, or the product's top category): `brand` fill, name and second name white, the
  circle keeps its tint. `aria-current="page"`.
- A chip is a link. Sub-categories are on the list page (§ 3.1), not in a menu on the rail: a menu under a scrolling
  row is hard to reach on a phone.
- Phone: 44px chips, a 32px circle, the second name hidden (the chips stay short enough to show three).

### 2.3 Cart bar (persisted)

- Fixed at the bottom center, 16px from the bottom (12px on a phone), max 720px wide (the screen minus 24px on a
  phone), `brand` fill, radius 26, padding 10px, a soft brand shadow. Shown once the cart has a line; hidden on
  `/checkout`, `/checkout/*`, `/order/*`, `/t/*` and `/track`.
- Left: a 48px `accent` circle with `ShoppingBasket01` 22px `brand` and the count as a badge (white fill, `brand`
  12px/700); it opens the cart drawer. Its name: "Basket, 3 items".
- Middle: "3 items · ৳1,240" 15px/700 white, and under it a 4px bar (white at 20%, the filled part `accent`) with
  "৳260 more for free delivery" 12px/500 white at 80%, or "Free delivery" with a `Tick02`. No bar when the shop
  has no free delivery.
- Right: "Checkout" (44px, `accent` fill, `brand` 15px/700, radius 16, `ArrowRight01`), a link to `/checkout`.
- The count changes at once on every cart change. The amount and the bar come from the server's quote (the browser
  never works out money), asked 250 ms after the last change, like the cart drawer. Until the answer, the old amount
  shows at 60% opacity. **This needs two new fields in the quote** (open point D5): `freeDeliveryFrom` and
  `freeDeliveryLeft` (money or null), worked out by the API, additive with defaults so Classic is unchanged.
- The first time it appears it slides up 16px over 250 ms with a short overshoot; under reduced motion it just
  appears. The page gets 96px of bottom padding while the bar shows, so it never covers the footer's last line.

### 2.4 Footer

`brand` fill, radius 30 at the top corners, 56px padding (32px on a phone), white text. Four columns from 860px
(one column on a phone, in this order): the logo and address with the hotline as a `tel:` link; "Shop" (the top
categories); "Help" (the tenant's written text pages, then "Track your order" to `/track`); "We take" (Cash on
Delivery, and "Pay online" when the shop has it; 29d adds the bKash, Nagad and card marks). At the bottom, under a
1px white-at-15% rule: "© 2026 Sunan Mart" and "Made with Omnivo", 13px white at 70% (5.9:1 on the default brand).
Since 2026-12-12 the whole "Made with Omnivo" line is a link to `https://omnivosoft.com` (`OMNIVO_SITE_URL` in
`apps/shop/src/lib/omnivo-site.ts`), in a new tab (`rel="noopener"`), white with an underline on hover.

### 2.5 Sheet

The white card every flow page sits in: `card`, 1px `rule` border, radius 28, the soft brand shadow, padding 36px
(20px on a phone), centered, 24px under the header (16px on a phone), 64px above the footer. The title is inside the
sheet: 28px/800 `ink`, `-0.8px` (24px on a phone). Two widths: 560px (forms) and 848px (orders, text pages).

### 2.6 Empty state

`soft` fill, radius 26, padding 48px (32px on a phone), centered: a 72px `card` circle with a 30px `brand` icon, the
title 22px/800 `ink`, a 15px `body` line (max 420px), and an optional button (48px, `brand` fill, white 15px/600,
radius 16).

### 2.7 Toast

Bottom center, above the cart bar when it shows: `ink` fill, white 15px/600, radius 16, padding 12px 18px, about 3 s.

---

## 3. Pages a shopper browses

### 3.1 List page (`/c/<slug>`, `/search`)

Order from the top: header, rail, then in the 1320px content:

1. **Title row** (24px under the rail): the `h1` 38px/800 `ink` (`-1.2px`): the category's name with its second name
   after it in 22px/500 Hind Siliguri `muted`; "All products" on `/c/all`; `Results for "honey"` on a search. Under
   it, 14px `muted`, a breadcrumb for a sub-category ("All / Honey / Sundarban honey", each a link).
2. **Sub-categories** (only when the category has children): a row of small chips (40px, radius 999, `soft` fill,
   14px/600 `ink`, no icon), "All of Honey" first. Selected: `brand` fill, white text.
3. **Filter row** (20px under the title): chips 40px, radius 999, 1px `field` border, `card` fill, 15px/600 `ink`:
   All, Offer (`Discount` icon), Organic (`Leaf01`), Seasonal (`Calendar03`), In stock (`PackageDelivered`); a chip
   that is on is `brand` fill with white text and a `Tick02`. "Sort" sits at the right (`FilterHorizontal`, a native
   popover menu like Classic's: Newest, Price low to high, Price high to low, Name A to Z, the current one with a
   `Tick02`). Organic and Seasonal are the badge filter (`?badge=organic`), read only by a design with
   `extra_badges` (29b). Every choice is in the address, so a link keeps it. A filter click swaps the page through
   the router and keeps the scroll at the filter row.
4. **Grid** (24px under the filters): the product card (CLAUDE.md → "Bento design" → Card), 4 columns from 1100px, 3
   from 860px, 2 from 560px, and 2 on a phone (open point D4), gap 18px (12px on a phone). One card per product
   (`group=product`), with its sizes as chips.
5. **Load more** (32px under the grid): 52px, radius 999, `card` fill, 1px `field` border, "Load more" 15px/600
   `ink`. The next page is prefetched when the button nears the screen (§ 1.5), so the click adds the cards at once,
   with no "Loading" state in the normal case. If the next page is not there yet, the button says "Loading" with
   `aria-busy` until it is (the only wait left, and it is rare). No script: a link to `?cursor=…`, as today. A live
   region says "20 more products"; on the last page the button goes and the focus moves to the first new card.
   Since 2026-12-15, on a phone the scroll loads the next cards by itself, 3 times, then the button waits for a press
   (so the footer stays reachable, as D11 asks). The home page's "Shop everything" does the same.

Empty states (§ 2.6), the same three reasons as Classic:

| Reason | Icon | Title | Button |
| --- | --- | --- | --- |
| A filter is on | `FilterRemove` | "Nothing matches these filters" | "Clear the filters" |
| A search found nothing | `Search01` | `Nothing found for "mustard"` | "See all products" |
| The category has nothing yet | `ShoppingBasket01` | "Nothing here yet" | "See all products" |

### 3.2 Product page (`/p/<slug>`)

Desktop (from 860px): header, rail, then two columns 24px under the rail, 56% and 44% of 1320px with a 40px gap.

**Left, the gallery:**

- The image box: the top category's tint, radius 30, aspect 1:1 (max 640px), the photo `object-contain` with 40px
  padding and `mix-blend-mode: multiply`, `small.webp` under `large.webp` (§ 1.7). The discount pill top left (20px
  in: `sale` fill, white 13px/800, radius 999, padding 6px 12px, "10% OFF" or "৳50 OFF"), the badges top right
  (Classic's badges plus Organic and Seasonal, `card` fill, `ink` 12px/700, radius 999).
- Under it, 14px down, up to four thumbnails (88px, radius 18, the tint behind each photo); the shown one has a 2px
  `brand` ring. A thumbnail is a button with `aria-pressed`. The photo changes at once (the thumbnails are
  `small.webp`, already loaded).

**Right, the info:**

1. The name: the `h1` 38px/800 `ink`, `text-wrap: wrap`. Under it the
   second name 20px/500 Hind Siliguri `muted`.
2. 16px down, the size chips (only when `options` has more than one): 44px, radius 999, 1px `field` border, `card`
   fill, the label 15px/600 `ink`. The size on screen: `soft` fill with a 2px `brand` border, `aria-current="page"`.
   An out-of-stock size: `muted` text struck through, still a link (its page says out of stock). Each chip is a link
   to that size's page (`/p/<slug>`) with `data-astro-history="replace"` (§ 1.4), prefetched on hover and touch, so
   the switch is instant. The page keeps its canonical to `options[0]` (29b).
3. 24px down, the price 34px/800 `ink` (`tabular-nums`), the struck price 18px/600 `muted` after it, and "per piece"
   14px `muted` under it (from `unitName`). When the sale has an end (`saleUntil`), a pill under it: `Clock01` and
   "Sale ends in 01:12:10" in `sale` 14px/700 on `sale` at 8%.
4. 24px down, the buttons, side by side, each half of the column (max 200px each):
   - "Add to basket" (56px, `brand` fill, white 16px/700, radius 16, `Add01`). After a click it becomes the stepper
     (56px, `accent` fill, `brand` minus and plus buttons, the count 18px/800 in the middle), and stays the stepper
     while the line is in the cart. The stepper going to 0 brings back the button.
   - "Order now" (56px, `soft` fill, `ink` 16px/700, radius 16, `ShoppingBag01`): puts the product in the cart once
     (never a second time, Classic's `ensureInCart`) and opens `/checkout` through the router.
   - Out of stock: one disabled "Out of stock" button (`soft` fill, `muted` text) in their place.
5. 28px down, the facts in a list with 1px `rule` lines, 14px/600 `ink`, 18px icons: in stock (`CheckmarkBadge01`
   in `brand`) or "Out of stock" (`Alert02` in `sale`); "SKU: MD2346" (`Barcode01`) when there is one.
6. 20px down, the hotline card: `soft` fill, radius 24, padding 16px 20px, a 44px `card` circle with `Call02`
   `brand`, "Order by phone" 13px `muted` over the number 18px/800 `ink` as a `tel:` link. Only when the shop has a
   hotline.

**Under the two columns** (56px down):

- **"About this product"** (only with a description): a section title 30px/800, then the description's sections
  (`descriptionHtml`) in a `card` with a 1px `rule` border and radius 26, max 880px: each section a block with 28px
  padding and a 1px `rule` line between them; the `h2` 20px/800 `ink`, text 15px/1.65 `body`, lists with `brand`
  discs. One prose class (`bento-prose`), like Classic's `shop-prose`.
- **"You may also like"** (the related listings, when there are any): the collection row of the home page (title
  38px/800, arrows, 4 cards, scroll snap).

Phone: one column. The image box is the full width, max 320px tall (so the price and the Add button are in the
first screen on a 390 × 844 phone), the thumbnails 64px, the name 26px/800, the price 28px/800, the buttons full
width one above the other, "About this product" sections with 20px padding, the related row one and a half cards
wide (the half card says "there is more").

Not found: Astro's 404 page (§ 4.7), as today.

### 3.3 Cart drawer (persisted)

- Opened by the cart bar's basket button. A native `<dialog>` with `showModal()`, from the right, 440px wide (full
  width on a phone), `card` fill, `overlay` behind it, no blur. Escape and a click on the backdrop close it; the
  focus goes back to the basket button. It does not slide (Classic's rule). Being persisted, it stays open if the
  shopper uses a link inside it (a product name) and the next page swaps in behind it; it then closes.
- Header (24px padding, 1px `rule` line under it): "Your basket" 24px/800 `ink`, "3 items" 14px `muted` under it,
  a close icon button (`Cancel01`, 44px, radius 999, `soft` on hover).
- Under the header, when the shop has free delivery: the same bar as the cart bar's, on `soft`, radius 16, padding
  12px 16px: "৳260 more for free delivery" 14px/600 `ink` over the 6px bar (`accent` on `field`).
- The lines, 1px `rule` lines between them, padding 16px 24px: an 80px image box (the tint, radius 18, the photo
  `contain` with `multiply`), 14px gap; the name 16px/700 `ink` (two lines, then "…", a link to the product), the
  second name 13px Hind Siliguri `muted`, the size label 13px `muted`; under them the stepper (36px, `accent`, radius
  16; at a count of 1 the minus becomes `Delete02`, named "Remove Neem honey") and the line total 16px/800 `ink` on
  the right.
- An out-of-stock line: its photo greyed, "Out of stock: not in the total" 13px/600 `sale` with `Alert02`, and only
  a `Delete02` button.
- Footer (24px padding, 1px `rule` line over it): "Subtotal" 15px/600 `body` and the amount 22px/800 `ink`; "Delivery
  is added at checkout" 13px `muted`; "Checkout" (56px, full width, `accent` fill, `brand` 16px/700, radius 16,
  `ArrowRight01`), a link to `/checkout` that also closes the drawer. Greyed and not a link when every line is out of
  stock.
- Prices and states as Classic's drawer: the quote from `src/lib/quote.ts`, asked when the drawer opens and 250 ms
  after the last change; the counts change at once; until the answer the amounts are at 60% opacity; a failed quote
  shows a `soft` tile "The prices did not load. Check the connection and try again." with "Try again".
- Empty: the empty state (`ShoppingBasket01`, "Your basket is empty", "Add something you like from the shop.",
  "Continue shopping" closes the drawer).

### 3.4 Checkout (`/checkout`)

Drawn by Option C and CLAUDE.md → "Bento design" → Checkout. For fast navigation:

- The checkout's React island (`client:load`) works with the router: Astro hydrates islands after a swap.
- The online payment's redirect to SSLCommerz is a full navigation (`window.location.assign`, as today), and the
  forms that post to the gateway's paths are `data-astro-reload`.
- The cart bar is hidden on this page (§ 2.3).

---

## 4. Flow pages (in the sheet)

All of these keep Classic's logic in `src/lib/` and `src/server/` unchanged. Only the markup is Bento's. No rail and
no cart bar on them.

### 4.1 Phone code (`/checkout/verify`), sheet 560px

- "Check your phone" (title), then 16px `body`: "We sent a 6-digit code to +880 17•• ••• 356."
- One 56px input, centered, 24px/800 `tabular-nums`, letter spacing 0.3em, radius 16, 1px `field` border; focus is a
  2px `brand` border and a 4px `accent` ring at 30%. Bangla digits become ASCII as they are typed.
- "Confirm order" (56px, full width, `accent` fill, `brand` 16px/700, radius 16).
- "Resend code" as a `brand` 15px/600 text link, with "in 0:45" in `muted` while it waits.
- A wrong code: 14px/600 `sale` with `Alert02` under the input, with the tries left. After 5 wrong codes the input
  goes and "Back to checkout" (the `soft` button) takes its place. Expired code, third code and no order waiting:
  Classic's rules (CLAUDE.md → "Phone verification").
- Confirmed: the order confirmed dialog (§ 4.2) over the sheet.

### 4.2 Order confirmed dialog

A native `<dialog>`, 440px (the screen minus 32px on a phone), `card`, radius 28, padding 48px 36px 36px, centered:

- A 96px `accent` circle with a 48px `Tick02` in `brand`. It pops in (scale 0.6 → 1.08 → 1 over 400 ms; none under
  reduced motion). Bento uses a HugeIcons tick, not Classic's two-tone drawing.
- 28px down "Order confirmed" 28px/800 `ink`; 12px down "We've got your order. We'll send updates by SMS to
  **01786 120356**." 16px `body`.
- 32px down two buttons, full width, one above the other, 52px, radius 16: "Continue shopping" (`accent`, `brand`
  text, the focus) and "View order details" (`soft`, `ink` text). Closing it any way is "Continue shopping".

### 4.3 Back from the payment (`/checkout/paid`), sheet 560px

The same states and words as Classic (CLAUDE.md → "Back from the payment"): paid (the dialog over it), checking
(`role="status"`, the page looks again after 4 seconds), and unpaid (why, the tries left, "Try again" and "Pay on
delivery instead"). In Bento:

- Checking: a 44px `soft` circle with `Clock01` `brand` (no spinner), "Checking your payment", and "Check again" as a
  text link.
- Unpaid: the error block on `sale` at 8%, radius 16, 14px/600 `sale` with `Alert02`; "Try again" is the `accent`
  button, "Pay on delivery instead" the `soft` one. Both forms are `data-astro-reload` (§ 1.4).

### 4.4 Order details (`/order/[no]`), sheet 848px

- The order number as the title, 28px/800 `tabular-nums` (Outfit, not Geist Mono: open point D12), with "Placed on
  23 Sep 2026" 14px `muted` under it.
- The timeline (§ 4.5's dots), then the delivery details in a `soft` box, radius 20, padding 20px: name, phone,
  address with its line breaks, area, 15px `body`.
- The lines: a 72px tint image box, the name 16px/700 `ink`, "150ml · 2 × ৳229" 13px `muted`, the line total
  16px/800 on the right; then Subtotal, Discount (when there is one), Delivery charge (or "Free") and the Total
  (20px/800) in a `soft` box like the checkout's totals.

### 4.5 Tracking link (`/t/<token>`), sheet 848px

The same content as Classic's tracking view (`TrackingView`, CLAUDE.md → "Tracking link"), in Bento's look:

- The number and "Placed on …"; a `soft` box with "3 items", the total and "Keep ৳578 ready in cash for the rider."
  or "Paid online."
- The order's steps: 28px dots (done: `brand` fill with a white `Tick02`; current: `accent` fill with a `brand` dot
  and a 4px `accent` ring at 30%; later: 2px `field` ring), a 2px line between them (`brand` when done, `field`
  after), the status 16px/700 `ink` and the time 14px `muted`.
- The parcels, newest first, with the courier's events in the same dots.
- "Anyone with this link can see this page. It shows no address and no phone number." 14px `muted`.
- Headers as today (`no-store`, `noindex`, `no-referrer`).

### 4.6 Track order (`/track`), sheet 560px

- "Track your order", a 16px `body` line, Mobile number and Order number side by side from 560px (56px inputs,
  radius 16), "Track order" (the `accent` button). The form posts to the same page; the router handles the post and
  swaps the answer in (no full load), and with no script it is a normal post, as today.
- A match draws the tracking view (§ 4.5) in place at 848px, ending with "Track another order" (`soft`).
- Errors and the 15-minute limit: Classic's rules and words.

### 4.7 Text pages (`/pages/<slug>`), sheet 848px

The footer's word as the title, "Last updated 1 Nov 2026" 14px `muted` under it when there is a date, then the
tenant's sections in `bento-prose` (§ 3.2), each section a block with a 1px `rule` line between them.

### 4.8 Page not found (404)

Header and rail (so the shopper can go on at once), then the empty state 32px under the rail: `FileNotFound`, "Page
not found", "The link may have a typo, or the product is no longer sold.", "Go to the home page". Status 404.

### 4.9 No shop

Unchanged. A host with no launched shop has no design to draw, so it keeps the one shared page in the default colors
(`NoShopPage.astro`).

---

## 5. Phone layout (390px), summary

| Part | Phone |
| --- | --- |
| Gutters | 16px; the page never scrolls sideways |
| Header | 60px, logo and a search button (§ 2.1) |
| Rail | 44px chips, no second name (§ 2.2) |
| List grid | 2 columns, 12px gap (open point D4) |
| Card | Image box 150px; name 15px/700 (two lines); second name hidden; size chips scroll sideways inside the card; price 18px/800; Add 44px |
| Product page | One column, image box max 320px tall, buttons full width (§ 3.2) |
| Cart bar | Screen minus 24px, 12px from the bottom |
| Cart drawer | Full width |
| Sheet | Full width minus 32px, padding 20px, title 24px |
| Prefetch | Touch and cards on screen (§ 1.5) |

---

## 6. Open points to agree

Each had a recommendation (R). On 2026-12-07 the owner answered "R": every recommendation below is the decision.

| # | Point | Recommendation |
| --- | --- | --- |
| D1 | How to make navigation instant | Layers A–D as in § 1 (router + intent prefetch + stale answers + photo already there) |
| D2 | Ship layer C (stale answers) with 29c for every shop, Classic too | Yes: no visible change, and nirvorshop gets faster pages at once. The Classic guard and Classic's e2e tests run before and after |
| D3 | Classic gets the router and prefetch | Later, as its own small step after Bento has run on the demo. Added to "Pending work" in CLAUDE.md once agreed |
| D4 | Phone grid | 2 columns (a grocery shop is browsed by photo; Classic's one column shows one product per screen) |
| D5 | Free-delivery progress in the cart bar | Two new quote fields from the API, `freeDeliveryFrom` and `freeDeliveryLeft`, additive with defaults; the browser never works out money |
| D6 | A size chip and Back | `replace` history, so Back leaves the product |
| D7 | Photo moves from the card to the product page | Yes, 250 ms, off under reduced motion |
| D8 | Back to a list after "Load more" | Keep the added cards in `sessionStorage` (§ 1.8) |
| D9 | Tint colors | The table in § 2, to check against Option C's pairs before 29c starts |
| D10 | Cart entry | The cart bar only, no cart button in the header (CLAUDE.md's header list has none) |
| D11 | "Load more" | Prefetch the next page when the button nears the screen; no endless scrolling (the footer stays reachable) |
| D12 | Order numbers in Bento | Outfit with `tabular-nums`, not Geist Mono (one font family less to load) |

---

## 7. Tests (added to the `bento` and `bento-phone` Playwright projects)

Fast navigation:

- **No full load:** the test sets `window.__marker = 1`, clicks a card, and checks that the product's `h1` shows and
  `window.__marker` is still 1 (a full load would clear it). The same for a rail chip, a filter chip, a size chip,
  Back and Forward.
- **Instant after prefetch:** hover a card, wait for its prefetch request to finish, click, and check that the `h1`
  shows within 150 ms (the mock server answers at once, so this checks the swap, not the network). As built, the
  test also checks with Chrome's own record that the click's answer came from the prefetch cache, desktop only (a
  phone has no hover).
- **Persisted parts:** the cart bar is the same element before and after a click (`elementHandle` equality), and its
  count did not flash.
- **Back keeps the list:** load a second page of cards, open a product, go Back, and check that 40 cards show and the
  scroll place is the same. (As built: the mock's Bento shop has 27 products, so 27 cards, 20 then 7.)
- **Full loads where they belong:** "Try again" on `/checkout/paid` reaches the fake gateway page.
- **Reduced motion:** with `reducedMotion: 'reduce'`, no view-transition animation runs.

Layer C (unit tests, `answer-cache.spec.ts`): a stale read answers at once and starts one refresh; two stale reads
start one refresh; a failed refresh keeps the old answer until it ends; after 60 seconds the read waits.

Pages (desktop and 390px): the list's filters and the three empty states, the size chips change the price and what
Add sends, the stepper, the cart bar's count and progress, the cart drawer's states, the checkout to the phone code
to the confirmed dialog, the tracking link, `/track`, a text page, the 404, and no sideways scroll on any page at
390px.

Classic: the Classic project and the Classic guard pass before and after 29c, unchanged.
