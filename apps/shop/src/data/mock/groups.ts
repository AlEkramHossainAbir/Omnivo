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
