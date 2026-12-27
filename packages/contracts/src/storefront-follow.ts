import { addMoney, compareMoney, priceInUnit } from './money.js';

// What a shop listing takes from its product when the product is saved. A listing has its own name
// and may have its own price, so the shop can say something else than the ERP. But a name or price
// that is the same as the product's was never chosen for the shop: it follows the product.

// The product as a listing sees it: one variant of it
export interface ListedProduct {
  productName: string;
  // The variant's options in words ('150ml', 'Neem'); [] for a product with one variant
  optionValues: readonly string[];
  salePrice: string | null;
}

export interface ListingOwn {
  name: string;
  // null = the variant's sale price, read at every request, so it needs no following
  priceOverride: string | null;
}

// The name a listing starts with ("Neem face wash · 150ml"), in NFC like every saved name
export function listingNameOf(productName: string, optionValues: readonly string[]): string {
  return [productName, optionValues.join(' · ')].filter(Boolean).join(' · ').normalize('NFC');
}

// A shop price equal to the product's is "no price of its own" (null), so the next change of the
// product's price reaches the shop. With no product price, the typed one stays
export function ownPrice(typed: string | null, salePrice: string | null): string | null {
  return typed !== null && salePrice !== null && compareMoney(typed, salePrice) === 0
    ? null
    : typed;
}

// The listing's name and price after the product went from `before` to `after`
export function followProduct(
  listing: ListingOwn,
  before: ListedProduct,
  after: ListedProduct,
): ListingOwn {
  const follows = listing.name === listingNameOf(before.productName, before.optionValues);
  return {
    name: follows ? listingNameOf(after.productName, after.optionValues) : listing.name,
    priceOverride:
      // A product whose price was emptied leaves the shop's price: without one the listing would
      // drop out of the shop
      after.salePrice === null
        ? listing.priceOverride
        : ownPrice(listing.priceOverride, before.salePrice),
  };
}

// For a comparison or a log: '229' and '229.0000' are one price
export function sameListing(a: ListingOwn, b: ListingOwn): boolean {
  const plain = (price: string | null) => (price === null ? null : addMoney(price, '0'));
  return a.name === b.name && plain(a.priceOverride) === plain(b.priceOverride);
}

// Step 43: what the product asks for one of a listing's unit: the piece's price, or the pack's own,
// else the piece's × what the pack holds, as the shop works it out (the API's listing-sql.ts). null:
// nothing to follow, because no price is set or the pack is gone
export function priceOfUnit(
  product: {
    units: readonly { unitId: string; factor: string; salePrice: string | null }[];
  },
  variant: { salePrice: string | null },
  unitId: string | null,
): string | null {
  if (unitId === null) return variant.salePrice;
  const pack = product.units.find((unit) => unit.unitId === unitId);
  if (pack === undefined) return null;
  if (pack.salePrice !== null) return pack.salePrice;
  return variant.salePrice === null ? null : priceInUnit(variant.salePrice, '1', pack.factor);
}
