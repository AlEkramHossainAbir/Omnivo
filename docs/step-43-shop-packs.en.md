# Step 43: Sell a pack in the shop

Before this step, a shop listing sold one variant in its base unit only. A product bought and sold by the box (Torabika
cappuccino: a sachet, or a pack of 20) could not have a "pack" card in the shop. Now a listing sells either the base
unit or one of the product's packs. Both take from one stock, counted in the base unit.

## 43.0 Decisions

The first rule was agreed on 2026-11-29. The others were chosen while building (2026-12-27).

| #   | Decision |
| --- | -------- |
| K1  | **A pack shows only while a whole pack is in stock.** With 41 pcs left, a box of 42 is not in the grid, the rows, the collections or the search. It comes back by itself at 42. |
| K2  | **Its own page still opens** and says "Out of stock". A link someone saved or shared is never "page not found". |
| K3  | **A pack already in a cart stays there** as an out-of-stock line, like any other product. |
| K4  | **Coupons and sales work on the pack's price**, as on any line. |
| K5  | **Packed picks pieces, not packs.** One box may be filled from two batches. |
| K6  | **Bulk "Add to shop" adds the base unit only.** A pack is added one at a time, with "Sell as". |

## 43.1 The data (migration `0129`)

- **`storefront_listings.unit_id`**: `NULL` is the base unit, so every old listing stays what it was. Else it is one of
  the product's packs. The unique key is now one listing per variant **and** unit. It is `NULLS NOT DISTINCT`: with
  normal rules two `NULL`s are different, and one variant could then be in the shop twice as a piece.
- **The foreign key to `product_units` is `DEFERRABLE INITIALLY DEFERRED`.** Saving a product deletes its packs and
  writes them again in one transaction. A normal key would refuse the delete. The deferred one looks only at the end.
- **`storefront_kept_listings.unit_id`**: a deleted listing's photos are kept per variant and unit, so the box's photo
  never comes back on the piece.
- **`storefront_order_lines`** keeps `unit_id`, `factor`, `unit_name` and `base_unit_name`. They are copies: if the
  box changes from 42 to 40 pcs later, the order still says 42.
- **`omnivo_public` may read five columns of `product_units`**, and a RESTRICTIVE policy shows it only the packs the
  shop sells. The barcode is not granted.

**During the deploy:** the shop, the quote and new orders go on. Only the ERP's "Add to shop" and "Delete listing" fail
until the new API has started, because the old code names the two old unique indexes. That is about a minute.

## 43.2 Price and stock

- **The price** (`listing-sql.ts`) is the listing's own price, else the pack's price on the product, else the piece's
  price × what the pack holds. `priceOfUnit()` in `packages/contracts/src/storefront-follow.ts` is the same rule in
  TypeScript, used when a product is saved (a shop price equal to the product's keeps following it).
- **Two words for stock.** `in_stock` is what a page says. `offered` is whether the lists show the listing. They are
  separate because of K1 and K2. A new list in the shop must filter on `offered`; a page, a cart line or a saved item
  must not.
- **The cart is counted together** (`shopCartStock()` in `packages/contracts/src/storefront-stock.ts`). With 46 pcs, 1
  box and 5 pcs do not fit, though each alone would. The first lines take the stock first, so the line added last is
  the one that says "Out of stock". The order's transaction counts again, because the shop's cache can be a minute old.
- **The hold** is one row per variant, in pieces, for all lines of that variant.

## 43.3 The documents

| Document | How a box of 42 at ৳750 is written | Why |
| -------- | ---------------------------------- | --- |
| Sales order | 1 box × ৳750 | What the shopper bought |
| Challan | 42 pcs | A box may come from two batches, and what comes back is counted in pieces |
| Invoice | 1 box × ৳750 while whole boxes were kept, else pieces | See below |

- **When part of a box comes back**, the invoice bills the pieces that were kept, for their share of the box's price.
  Often no price per piece gives that sum: ৳661.99 for 993 sweets. `exactLine()` (`pack-lines.ts`) rounds the price up
  and takes the rest off as a line discount, so the invoice is right to the paisa.
- **When the product's pack changed after the order**, the documents are written in pieces for the same money. The
  shopper gets what they were promised.
- **A pack that is in the shop can't be removed from its product** (409 `product_unit_in_shop`). Delete its listing in
  the Catalog first.

## 43.4 The screens

- **Add to shop:** a "Sell as" select when the product has a pack that is not in the shop yet: "pcs · ৳6", "carton (500
  pcs) · ৳3,000". A product with no packs looks as before.
- **Listing editor:** "Sells Poly mailer bag · P-00004, by the carton (500 pcs)". Its pack size starts as "Carton (500
  pcs)", the line under the name on the shop's card. The profit card uses the cost of the whole carton.
- **Shop order page:** "1 box (42 pcs)".
- **The shop, both designs:** "Per Box (42 Piece)" under the price, and "2 Box (84 Piece) × ৳750" on the order page.
- **A design with size chips (Bento)** shows the piece and the pack as chips of one card. The chip's text is the pack
  size.

## 43.5 Checks

Run on the developer's machine, on 2026-12-27, all passed:

- The type check of every changed package, the unit tests of contracts and shop and of the API's storefront folder,
  `pnpm format`, boundaries, OpenAPI, bundle size, ESLint on the changed files.
- `shop-packs.int.spec.ts` (new) and the storefront specs next to it: settings and listings, bulk add, the public shop,
  shop orders, ERP orders, coupons, cash on delivery, courier history, and four tenant leak specs.
- App e2e: `storefront-packs` (new), `storefront`, `storefront-bulk-add`. Shop e2e at desktop width: `shopping`,
  `browse`, `pages`, and Bento's `product` and `flow`.
- The Classic guard, with pictures taken before the first change of the shop: no difference.
- The migration on the development database.
- **Broken on purpose**, and each was caught: the lists without the whole-pack rule, the challan taking a box for one
  piece, the invoice without the paisa's discount.

Left to CI: the full lint, integration, tenant leak and e2e suites, the PWA e2e and the production builds.

Not tested with a browser: a pack in the real shop. The shop's mock has no packs, so the shop's words are covered by
`unit-text.spec.ts` and the answers by the API's spec. Look at one pack on the demo before production.

## 43.6 After the deploy

1. In the ERP: Shop → Catalog → Add to shop, pick the product, "Sell as" the pack, and the shop category.
2. Add a photo. A listing with no photo can't be shown.
3. Press "Show in the shop". The shop has it within about a minute, while a whole pack is in stock.
