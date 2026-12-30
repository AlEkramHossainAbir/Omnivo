import type { CountryCode, ShopListing } from '@omnivo/contracts';

// Step 46: where the mock's products were made, for a mock started with SHOP_MOCK_COUNTRIES=on. By
// the start of the slug, so every size of a product has its product's country, as in the API.
// Everything else has none, so one page shows cards with the badge beside cards without
const MADE_IN: readonly (readonly [string, CountryCode])[] = [
  ['himalaya-', 'IN'],
  ['tresemme-', 'TH'],
  ['dano-', 'DK'],
];

export function withMockCountry<T extends ShopListing>(listing: T): T {
  const found = MADE_IN.find(([start]) => listing.slug.startsWith(start));
  return found === undefined ? listing : { ...listing, originCountry: found[1] };
}
