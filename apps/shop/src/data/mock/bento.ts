import type {
  ShopCategory,
  ShopCategoryIcon,
  ShopHome,
  ShopListing,
  ShopListingPage,
  ShopProductPage,
  ShopTile,
  ShopTint,
} from '@omnivo/contracts';

// Step 29c.4: what the mock adds for a Bento shop (SHOP_MOCK_DESIGN=bento): the shared data of 29b
// that only Bento draws (icons, tints, second names, tiles, the hero's highlight and square
// picture, collection subtitles), so the bento Playwright project sees a full home page. Added on
// top of the mock's own answers in withMockDesign (mock-source.ts), never written into them: the
// Classic project's answers stay exactly what they were.

// Second names, icons and tints of the mock's categories. Beverages has no tint of its own, so it
// takes one by its place among the top categories (category-icons.ts), as a real shop that set none
const CATEGORY_EXTRAS: Record<
  string,
  { altName: string; icon: ShopCategoryIcon; tint: ShopTint | null }
> = {
  'cat-food': { altName: 'খাবার', icon: 'rice', tint: 'honey' },
  'cat-cosmetics': { altName: 'প্রসাধনী', icon: 'beauty', tint: 'clay' },
  'cat-beverages': { altName: 'পানীয়', icon: 'bottle', tint: null },
  'cat-household': { altName: 'ঘরের জিনিস', icon: 'cleaning', tint: 'mint' },
  'cat-tea': { altName: 'চা', icon: 'tea', tint: 'green' },
};

export function bentoCategories(categories: readonly ShopCategory[]): ShopCategory[] {
  return categories.map((category) => {
    const extras = CATEGORY_EXTRAS[category.id];
    return extras === undefined ? category : { ...category, ...extras };
  });
}

// A few cards with a second name, so a card with one and a card without are both on the page
const LISTING_ALT_NAMES: Record<string, string> = {
  'sprite-cold-drink-500ml': 'স্প্রাইট',
  'sprite-cold-drink-250ml': 'স্প্রাইট',
  'davidoff-espresso-coffee': 'ডেভিডফ এসপ্রেসো কফি',
  'aci-pure-turmeric-200gm': 'হলুদের গুঁড়া',
  'himalaya-vitamin-c-face-wash-100ml': 'ভিটামিন সি ফেস ওয়াশ',
};

export function withAltName<T extends ShopListing>(listing: T): T {
  const altName = LISTING_ALT_NAMES[listing.slug];
  return altName === undefined ? listing : { ...listing, altName };
}

const TILES: ShopTile[] = [
  {
    id: 'tile-tea',
    kind: 'tile',
    href: '/c/tea',
    eyebrow: 'This week',
    headline: 'Fresh tea from Sylhet',
    colors: { background: '#e3f4e6', text: '#0b3b24' },
    image: { url: '/mock/products/seylon-family-blend-tea-400gm.png', alt: 'A box of tea' },
  },
  {
    id: 'tile-juice',
    kind: 'tile',
    href: '/c/beverages',
    eyebrow: null,
    headline: 'Juice for the whole family',
    colors: { background: '#fbf0d2', text: '#5a3b00' },
    image: null,
  },
];

const SUBTITLES: Record<string, string> = {
  'col-himalaya': 'Gentle on every skin',
  'col-trending': 'Most loved this week',
};

export function bentoHome(home: ShopHome): ShopHome {
  return {
    ...home,
    hero:
      home.hero === null
        ? null
        : {
            ...home.hero,
            // A part of the headline in its own color, on the mock's dark panel (#54260a): 9:1
            headlineHighlight: '10% Cash-back',
            highlightColor: '#ffd166',
            tileImage: {
              url: '/mock/products/himalaya-purifying-neem-face-wash-150ml.png',
              alt: 'Himalaya neem face wash',
            },
          },
    featured: home.featured.map(withAltName),
    blocks: home.blocks.map((block) =>
      block.kind === 'collection'
        ? {
            ...block,
            collection: {
              ...block.collection,
              subtitle: SUBTITLES[block.collection.id] ?? null,
              listings: block.collection.listings.map(withAltName),
            },
          }
        : block,
    ),
    tiles: TILES,
    // No spotlight picked: Bento draws its fallback, the first collection's first card
    // (bento-grid.ts), which the e2e tests check
    spotlight: null,
  };
}

export function bentoListings(page: ShopListingPage | null): ShopListingPage | null {
  return page === null ? null : { ...page, items: page.items.map(withAltName) };
}

export function bentoProductPage(page: ShopProductPage | null): ShopProductPage | null {
  return page === null
    ? null
    : { product: withAltName(page.product), related: page.related.map(withAltName) };
}
