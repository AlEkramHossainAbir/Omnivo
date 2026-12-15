import type { ShopHome, ShopListing } from '@omnivo/contracts';

import { encodeCursor, listListings, type BrowseContext } from './browse';
import { withOptions, type Grouping } from './groups';
import { diabeticListings, featuredListings, himalayaListings, trendingListings } from './listings';

// Step 26a: the home page of the Figma design, top to bottom
export const mockHome = {
  hero: {
    id: 'bnr-cashback',
    kind: 'hero',
    layout: 'panel',
    href: '/c/cosmetics',
    headline: 'Get 10% Cash-back on Shopping ৳150',
    line: 'Shop your favorite brands and save big this season.',
    eyebrow: 'Exclusive offer',
    buttonLabel: 'Get 10% Cashback',
    desktopImage: { url: '/mock/banners/hero-desktop.png', alt: 'Make-up and skin care products' },
    phoneImage: { url: '/mock/banners/hero-phone.jpg', alt: 'Make-up and skin care products' },
    colors: { background: '#eee0d8', panel: '#54260a', button: '#e7d1b2', buttonText: '#8b471f' },
    // Step 29b: what only a design with `spotlight` draws; the mock's Classic hero has none
    headlineHighlight: null,
    highlightColor: null,
    tileImage: null,
  },
  featured: featuredListings,
  hasMoreFeatured: true,
  // The grid is the start of /c/all, so the list goes on after these cards
  featuredCursor: encodeCursor(featuredListings.length),
  blocks: [
    {
      id: 'bnr-mega-sale',
      kind: 'image',
      href: '/c/cosmetics',
      desktopImage: { url: '/mock/banners/mega-sale-desktop.png', alt: 'Himalaya mega sale' },
      phoneImage: { url: '/mock/banners/mega-sale-phone.jpg', alt: 'Himalaya mega sale' },
    },
    {
      kind: 'collection',
      collection: {
        id: 'col-himalaya',
        title: 'Refresh with Himalaya',
        subtitle: null,
        icon: null,
        listings: himalayaListings,
      },
    },
    {
      kind: 'collection',
      collection: {
        id: 'col-trending',
        title: 'Hot & Trending Right Now',
        subtitle: null,
        icon: 'fire',
        listings: trendingListings,
      },
    },
    {
      kind: 'collection',
      collection: {
        id: 'col-diabetic',
        title: 'Diabetic Corner',
        subtitle: null,
        icon: null,
        listings: diabeticListings,
      },
    },
  ],
  // Step 29b: no tiles and no spotlight, as the API answers a shop that has set none
  tiles: [],
  spotlight: null,
} satisfies ShopHome;

// Step 29b.6: a collection row, grouped as the API does it (29b.4): the tenant's picks stay the
// cards (a collection is the tenant's choice, so no face rule here), a second pick of a product
// already in the row is dropped, and each card gets its chips
function groupedRow(listings: readonly ShopListing[], grouping: Grouping): ShopListing[] {
  const products = new Set<string>();
  return listings
    .filter((listing) => {
      // The product's first size stands for the product, as in groups.ts
      const product = (grouping.siblingsOf(listing)[0] ?? listing).id;
      if (products.has(product)) return false;
      products.add(product);
      return true;
    })
    .map((listing) => withOptions(listing, grouping));
}

// Step 29b.6: the home page for ShopSource.home({ group }). Plain: the design's page above, the
// same object as before step 29. Grouped (a design with variant_chips): the grid is the start of
// /c/all grouped, as the API makes its grid from /c/all's first page (decision 18), cut to the
// design's five cards; and the collections are grouped rows. The mock has no spotlight to group
export function mockHomeOf(group: boolean, context: BrowseContext): ShopHome {
  if (!group) return mockHome;
  // No cursor, so the mock never answers null here; `?? []` only satisfies the type
  const grid =
    listListings(
      {
        category: null,
        q: null,
        sort: 'newest',
        minPrice: null,
        maxPrice: null,
        inStock: false,
        offer: false,
        badge: null,
        group: true,
        cursor: null,
      },
      context,
    )?.items ?? [];
  const featured = grid.slice(0, mockHome.featured.length);
  return {
    ...mockHome,
    featured,
    hasMoreFeatured: grid.length > featured.length,
    featuredCursor: grid.length > featured.length ? encodeCursor(featured.length) : null,
    blocks: mockHome.blocks.map((block) =>
      block.kind === 'collection'
        ? {
            ...block,
            collection: {
              ...block.collection,
              listings: groupedRow(block.collection.listings, context.grouping),
            },
          }
        : block,
    ),
  };
}
