import {
  compareMoney,
  judgeShopCoupon,
  multiplyMoney,
  shopCartStock,
  shopCouponDiscount,
  subtractMoney,
  sumMoney,
  type ShopCartQuote,
  type ShopCartQuoteLine,
  type ShopCartQuoteRequest,
  type ShopCheckoutSettings,
  type ShopImage,
  type ShopListing,
} from '@omnivo/contracts';

import type { QuoteCoupon } from './coupon-sql.js';

// A listing as the quote needs it: the card (price, stock) and the photo a cart line draws. The
// line's photo is the small size (media.ts), the same as the card's, so it is the card's own.
// Step 27a: and how much is free to sell (on hand minus held, in the base unit), as a decimal string
// Step 43: and the stock item with how many base units one of the listing takes, because a piece and
// a pack of one variant are two listings on one stock
export interface QuotedListing {
  listing: ShopListing;
  image: ShopImage;
  free: string;
  variantId: string;
  // '1.000000' for the base unit, '42.000000' for a box of 42
  factor: string;
}

// Step 26f: the cart's prices, the same rules as the shop's mock (apps/shop/src/data/mock/quote.ts,
// step 26c), so the drawer and the checkout do not change when the shop moves to this API. Each
// line at the listing's price now, summed with the money helpers (never JavaScript numbers). Step
// 27a: placing an order prices it with this same function, so the order and the last quote agree.
// Step 27c: and the coupon is judged here too, with the contracts' rule (judgeShopCoupon), which
// the shop's mock uses as well. `coupon` is the one the cart's code names, read by the caller
// (quotedCoupon or lockedCoupon in coupon-sql.ts), so this function stays free of SQL.
//
// `listings` has only what the shop shows now: a listing that is unpublished, deleted, archived in
// the ERP or without a price is not in it, and its line is 'unavailable'.
//
// Step 29d.3: only the three rules it applies, so the checkout's rules (CheckoutRules, which keep
// the saved slots in place of the answer's choices) fit as well as a checkout answer
export function quoteCart(
  request: ShopCartQuoteRequest,
  listings: ReadonlyMap<string, QuotedListing>,
  settings: Pick<ShopCheckoutSettings, 'zones' | 'freeDeliveryFrom' | 'minimumOrder'>,
  { coupon: found, today }: QuoteCoupon,
): ShopCartQuote {
  // Step 43: the whole cart against each variant's stock, in base units: 1 box + 5 pcs needs 47
  const counts = shopCartStock(
    request.lines.map((line) => {
      const found = listings.get(line.listingId);
      return found === undefined
        ? null
        : { ...found, inStock: found.listing.inStock, quantity: line.quantity };
    }),
  );
  const lines = request.lines.map((line, index): ShopCartQuoteLine => {
    const found = listings.get(line.listingId);
    const count = counts[index];
    if (found === undefined || count === undefined || count === null) {
      return { status: 'unavailable', listingId: line.listingId };
    }
    const { listing, image } = found;
    const shown = {
      listingId: listing.id,
      slug: listing.slug,
      name: listing.name,
      packSize: listing.packSize,
      originCountry: listing.originCountry,
      image,
      quantity: line.quantity,
    };
    // Step 27a: as many as the cart asks for must be free, because placing the order holds that
    // many (27a's decision 6). Fewer is out of stock for this line, because calling it available
    // would let Confirm Order fail on it again and again; maxQuantity says how many there are, so
    // the shopper can lower the count
    const { maxQuantity } = count;
    if (!count.available) {
      return { ...shown, status: 'out_of_stock', maxQuantity };
    }
    return {
      ...shown,
      status: 'available',
      unitPrice: listing.price,
      lineTotal: multiplyMoney(String(line.quantity), listing.price),
      maxQuantity,
    };
  });

  const sold = lines.filter((line) => line.status === 'available');
  const subtotal = sumMoney(sold.map((line) => line.lineTotal));

  // The reasons in their order (decision 15), on the items before the coupon. A refused code is an
  // answer, never an error: the promo box says why, and the order goes ahead without it
  const coupon = judgeShopCoupon(request.couponCode, found?.rule, {
    subtotal,
    today,
    used: found?.used ?? 0,
  });
  const discount = coupon.status === 'applied' ? shopCouponDiscount(coupon, subtotal) : '0.0000';

  // Both rules look at the subtotal, the items before the coupon (step 26c's decision 8)
  const freeDelivery =
    settings.freeDeliveryFrom !== null && compareMoney(subtotal, settings.freeDeliveryFrom) >= 0;
  const belowMinimum =
    settings.minimumOrder !== null && compareMoney(subtotal, settings.minimumOrder) < 0;

  // Step 29c: Bento's cart bar ("৳260 more for free delivery"). From the same subtotal as
  // freeDelivery, so the two never disagree: left is '0.0000' exactly when freeDelivery is true.
  // sumMoney writes the amount with four decimals, like every other amount in the answer
  const freeDeliveryFrom =
    settings.freeDeliveryFrom === null ? null : sumMoney([settings.freeDeliveryFrom]);
  const freeDeliveryLeft =
    freeDeliveryFrom === null
      ? null
      : freeDelivery
        ? '0.0000'
        : subtractMoney(freeDeliveryFrom, subtotal);

  // A zone the shop no longer has is no zone: the checkout says "Pick a location"
  const zone = settings.zones.find((candidate) => candidate.id === request.zoneId);
  const deliveryCharge = zone ? (freeDelivery ? '0.0000' : sumMoney([zone.charge])) : null;

  return {
    lines,
    itemCount: sold.reduce((count, line) => count + line.quantity, 0),
    subtotal,
    discount,
    coupon,
    deliveryCharge,
    freeDelivery,
    total: sumMoney([subtractMoney(subtotal, discount), deliveryCharge ?? '0']),
    belowMinimum,
    freeDeliveryFrom,
    freeDeliveryLeft,
  };
}
