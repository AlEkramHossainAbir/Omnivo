# Shop motion: drawers, dialogs, page changes and Load More

Built on 2026-12-08 on a Windows machine. The type check and the build passed there. The e2e
tests, the Classic guard and the format check still have to run **on the Mac** (see "Run it on
the Mac" below) before this goes to `dev`.

## Why

The shop felt abrupt. A drawer or a dialog appeared in one frame, a filter menu jumped open, a
Classic page went blank on every click, and Load More dropped 20 cards in at once. Hover motion was
already there (cards lift, photos zoom, buttons sink when pressed). What was missing was motion when
something **enters** the screen.

This is not "Fast navigation on Classic" from the Pending work list. Classic still loads a whole new
page on every click, so that item is still open.

## What changed

| File | Change |
|---|---|
| `apps/shop/src/styles/shop.css` | New motion rules: drawers, dialogs, menus, the page cross-fade, the Load More fade. The reduced-motion rule now also covers `::backdrop`. |
| `apps/shop/src/lib/arrive.ts` | New. `markArrived()` marks the new Load More cards so they fade in. |
| `apps/shop/src/components/LoadMore.astro` | Calls `markArrived(items)` after it adds the cards. |
| `apps/shop/src/designs/bento/list-controls.ts` | Calls `markArrived(items)` after `keepMore()`. |
| `apps/shop/src/designs/bento/bento.css` | Removed the rule that turned Bento's page cross-fade off (`animation: none`). |
| `CartDrawer.astro`, `CategoryDrawer.astro`, `OrderConfirmedDialog.astro` (Classic and Bento) | Each `<dialog>` gets one class: `motion-drawer-end`, `motion-drawer-start` or `motion-dialog`. |
| `CLAUDE.md` | New "Entrances" rule under "Storefront elevation and motion". The cart drawer no longer says "It does not slide in". |

### Drawers, dialogs and menus (`shop.css`)

- The cart drawer moves 24px in from the right. The category drawer moves 24px in from the left.
  A dialog rises 8px. A filter or sort menu (`chip-menu`) drops 4px. Each one also fades in.
- The dim backdrop fades in at the same time.
- They take 220ms. Menus take 160ms, because a menu is small and opens often.

Why it is written this way:

- **Only `translate` and `opacity` change.** The browser can animate these two without laying out
  the page again, so a cheap phone keeps up. A full-width slide (`translateX(100%)`) was rejected:
  it feels heavy and it stutters on weak phones.
- **`@starting-style`** sets the first frame of the open state. Without it, a `<dialog>` goes from
  `display: none` to open in one frame, so there is nothing to animate from. No JavaScript is
  needed, so the drawers' scripts did not change.
- **`overlay` and `display` with `allow-discrete`** keep a closing dialog on screen until its fade
  ends. Without them, the dialog would vanish at once on close and only the opening would animate.
- **The closed state (`opacity: 0` plus the offset) is the default rule, and `[open]` /
  `:popover-open` is the open state.** So the browser animates both ways: open and close.
- **Older browsers** (Firefox before `@starting-style`) skip the animation and open things at once,
  as before. Nothing breaks.
- **The class is on the `<dialog>` itself**, not on its wrapper element, because `[open]` and
  `::backdrop` belong to the dialog.

### Page changes (`shop.css`, `bento.css`)

- **Classic:** `@view-transition { navigation: auto; }` asks the browser to cross-fade between two
  pages of the same site. Chrome and Safari keep the old page on screen until the new one has
  painted, then fade over 160ms. So the blank white flash between pages goes away, even though
  the page still loads in full. Firefox loads pages as before.
- It sits inside `@media (prefers-reduced-motion: no-preference)`, so a shopper who asked for less
  motion gets a plain page load. Astro's own CSS also turns view transitions off in that case.
- **Bento:** its router already uses view transitions. The old `animation: none` rule turned the
  fade off. It is gone now, and the shared rule in `shop.css` makes the fade 160ms with
  `ease-shop`. The product photo's own `transition:name` move is unchanged.
- **Why 160ms:** the browser's default (250ms) felt slow when we tried it in step 29c. That was
  the reason the fade was turned off then. At 160ms a click still feels instant, and the change
  is soft instead of a hard cut.
- `:root::view-transition-old(root)` uses `:root` so the rule wins over the browser's own style.
  The easing is written out as `cubic-bezier(...)`, not `var(--ease-shop)`. The `::view-transition`
  parts are drawn outside the page, and they may not see the page's CSS variables.

### Load More (`arrive.ts`, `shop.css`)

- Each new card rises 4px and fades in over 220ms. Each card starts 30ms after the one before it,
  for the first 8 cards. Cards 9 to 20 start together with card 8, so the last card is never more
  than about 0.4s late.
- `markArrived()` sets `data-arrived` and `--arrive-step` (the card's place in the queue). CSS does
  the rest.
- **`animation-fill-mode: backwards`, not `both`.** With `both`, the animation's last frame
  (`translate: 0`) would stay on the card for good. That would block the card's hover lift, which
  also uses `translate`.
- **The marks come off when the animation ends.** Bento saves the cards' HTML for the Back button
  (`keepMore()`). If the marks were still on the cards, a card put back after Back would fade in
  again. This is also why Bento calls `markArrived()` **after** `keepMore()`: the saved HTML must
  not have the marks.
- **The `event.target === item` check.** `animationend` bubbles up from child elements. Bento's
  stepper count has its own pop animation. Without this check, the pop ending would take the
  card's marks off too early.
- Under reduced motion no animation runs, so `animationend` never comes and the marks stay. They
  do nothing then, so that is fine.

### Reduced motion

The base layer's rule in `shop.css` turns every transition and animation off. `::backdrop` was
added to its list, because `*`, `*::before` and `*::after` do not match a dialog's backdrop.

## Run it on the Mac

Pull the branch, then from the repo root:

```sh
pnpm install
pnpm --filter @omnivo/shop typecheck
pnpm format                                   # must print no `warn` line
pnpm --filter @omnivo/shop test:e2e           # Classic, Bento and bento-phone projects
pnpm --filter @omnivo/shop test:guard         # the Classic guard (nine pages, 1440 and 390px)
```

What to look for:

- **Classic guard.** It should pass with no new differences. The motion does not change how a page
  looks once it has settled. If a picture differs, check whether the screenshot was taken during a
  fade (a drawer or a menu half-transparent). If so, the guard has to wait for the animation to
  end. Do not retake the pictures to make it pass.
- **e2e.** These tests touch the changed parts: the cart drawer, the category drawer, the filter
  and sort menus, the order confirmed dialog, Load More, and `e2e/bento/navigation.e2e.ts`.
  Playwright waits for an element to stop moving before it clicks, and `toBeHidden()` waits for a
  dialog's close fade. So most tests should pass unchanged. If one fails right after a drawer opens
  or closes, it is timing, not a broken feature.
- **`navigation.e2e.ts` → "no view-transition animation runs".** This runs under reduced motion,
  so it should still pass. Another test there counts the view-transition animations running at
  once. Bento's root now cross-fades, so the count can grow by two (`old(root)` and `new(root)`).
  If that test expects only the photo, change the count. Do not put `animation: none` back.

Check by hand in Chrome and Safari on the Mac, at 1440px and with the phone view:

1. Open and close the cart drawer and the category drawer. Each one slides a short way and fades.
   The backdrop fades with it.
2. Open the filter panel and the sort menu on `/c/all`. Each one drops a little and fades.
3. Click between pages on Classic (the mock shop). No white flash; a short cross-fade.
4. Press Load More. The new cards fade in one after another. Hover a new card when it has settled:
   it still lifts.
5. On Bento, press Load More, open a product, then go Back. The kept cards are there and do **not**
   fade in again.
6. Turn on System Settings → Accessibility → Display → Reduce motion. Everything opens at once, and
   pages load with no fade.

Then push to `dev` and check the demo shop before it goes to `main`. nirvorshop (Classic, in
production) gets this at the next `main` deploy, so check its shop after that deploy.
