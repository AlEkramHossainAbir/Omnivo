import {
  compareMoney,
  SHOP_PAGE_SIZE,
  shopListingPageSchema,
  type ShopListing,
  type ShopListingPage,
  type ShopListingQuery,
} from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { decodeCursor, encodeCursor, listListings } from './browse';
import { createGrouping, mockProductSizes } from './groups';
import { mockHome } from './home';
import { mockBrowseContext } from './mock-source';
import { mockCatalog } from './products';

const ALL: ShopListingQuery = {
  category: null,
  q: null,
  sort: 'newest',
  minPrice: null,
  maxPrice: null,
  inStock: false,
  offer: false,
  badge: null,
  group: false,
  cursor: null,
};

function page(change: Partial<ShopListingQuery> = {}): ShopListingPage {
  const answer = listListings({ ...ALL, ...change }, mockBrowseContext);
  if (answer === null) throw new Error('the mock refused its own query');
  return answer;
}

// Every card of a list, page after page, as Load More would get them
function everything(change: Partial<ShopListingQuery> = {}): ShopListing[] {
  const cards: ShopListing[] = [];
  let cursor: string | null = null;
  do {
    const next = page({ ...change, cursor });
    expect(() => shopListingPageSchema.parse(next)).not.toThrow();
    cards.push(...next.items);
    cursor = next.nextCursor;
  } while (cursor !== null);
  return cards;
}

function slugs(listings: ShopListing[]): string[] {
  return listings.map((listing) => listing.slug);
}

describe('the mock shelves', () => {
  it('pages through every listing once, 20 at a time, newest first', () => {
    const first = page();
    expect(first.items).toHaveLength(SHOP_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();
    // 62 listings: more than three pages, so Load More is on the page twice and then goes
    expect(everything()).toEqual(mockCatalog);
  });

  it('starts /c/all with the home page’s grid', () => {
    // The home page's Load More goes to /c/all: the shopper sees the same five cards first
    expect(page().items.slice(0, mockHome.featured.length)).toEqual(mockHome.featured);
    expect(mockHome.hasMoreFeatured).toBe(mockCatalog.length > mockHome.featured.length);
  });

  it('shows a category with every category under it', () => {
    const cosmetics = everything({ category: 'cosmetics' });
    const categories = new Set(cosmetics.map((listing) => listing.categoryId));
    expect(categories).toEqual(new Set(['cat-skin-care', 'cat-hair-care']));
    expect(slugs(everything({ category: 'beverages' }))).toContain('seylon-family-blend-tea-1kg');
    expect(everything({ category: 'tea' }).every((l) => l.categoryId === 'cat-tea')).toBe(true);
  });

  it('shows nothing for a slug no category has', () => {
    expect(page({ category: 'no-such-category' })).toEqual({
      items: [],
      nextCursor: null,
      match: 'exact',
    });
  });
});

describe('the mock search', () => {
  it('finds a word in any case, in the name, the category or the SKU', () => {
    // Step 40: the 200ml too, whose name is in Bangla (নিম has the same sound, "nim")
    expect(slugs(everything({ q: 'NEEM' }))).toEqual([
      'himalaya-purifying-neem-face-wash-150ml',
      'himalaya-purifying-neem-face-wash-50ml',
      'himalaya-purifying-neem-face-wash-100ml',
      'himalaya-purifying-neem-face-wash-200ml',
    ]);
    // A category above the listing's own: the teas are beverages
    expect(slugs(everything({ q: 'beverages' }))).toContain('ispahani-mirzapore-bestleaf-400gm');
    expect(slugs(everything({ q: 'md2346' }))).toEqual(['himalaya-purifying-neem-face-wash-150ml']);
  });

  it('needs every word, in any order', () => {
    expect(everything({ q: 'wash neem' })).toHaveLength(3);
    expect(everything({ q: 'neem shampoo' })).toEqual([]);
  });

  it('finds Bangla, however য় was typed', () => {
    // Step 40: the English "Neem" names too, by the sound
    expect(slugs(everything({ q: 'নিম' }))).toEqual(slugs(everything({ q: 'neem' })));
    const found = slugs(everything({ q: 'ফেসওয়াশ' }));
    expect(slugs(everything({ q: 'ফেসওয়াশ' }))).toEqual(found);
    expect(found).toEqual(['himalaya-purifying-neem-face-wash-200ml']);
  });
});

// Step 40: the two passes, as the API's (docs/step-40-shop-fuzzy-search.en.md)
describe('the mock search by sound and by close words', () => {
  it('finds another spelling and Banglish in pass 1', () => {
    const pusti = page({ q: 'pusti' });
    expect(pusti.match).toBe('exact');
    // "Pusti Plus" by the text, "Dano Daily Pushti" by the sound
    const names = pusti.items.map((listing) => listing.name);
    expect(names.some((name) => name.startsWith('Pusti'))).toBe(true);
    expect(names.some((name) => name.includes('Pushti'))).toBe(true);
    // v and b are one sound: "dab" starts "Davidoff" (key "dabiduf")
    expect(everything({ q: 'dab' }).every((listing) => listing.name.startsWith('Davidoff'))).toBe(
      true,
    );
  });

  it('finds close words only when nothing matches exactly', () => {
    const dalo = page({ q: 'dalo' });
    expect(dalo.match).toBe('similar');
    expect(dalo.items.every((listing) => listing.name.startsWith('Dano'))).toBe(true);
    expect(dalo.items.length).toBeGreaterThan(0);
    // 3 letters: no close words at all ("dal" is one letter from "dab…", which pass 2 never asks)
    expect(page({ q: 'dal' })).toMatchObject({ items: [], match: 'exact' });
  });
});

describe('the mock filters', () => {
  it('leaves out what is not in stock', () => {
    const cards = everything({ inStock: true });
    expect(cards.every((listing) => listing.inStock)).toBe(true);
    expect(cards.length).toBeLessThan(mockCatalog.length);
  });

  it('keeps only offers: a ribbon or a struck-out price', () => {
    const cards = everything({ offer: true, category: 'hair-care' });
    expect(cards.every((l) => l.discount !== null || l.compareAtPrice !== null)).toBe(true);
    expect(slugs(cards)).toContain('tresemme-hair-fall-defense-1ltr');
    expect(slugs(cards)).not.toContain('tresemme-keratin-smooth-shampoo-580ml');
  });

  it('filters on the price paid, paisa and all', () => {
    // ৳339.50 is over ৳339 and under ৳340
    expect(slugs(everything({ minPrice: '339', maxPrice: '340' }))).toEqual([
      'zero-cal-stevia-100-sachets',
    ]);
    expect(everything({ minPrice: '340', maxPrice: '340' })).toEqual([]);
    // As numbers: as text, "1199" is between "100" and "500" (it starts with "1")
    const cards = everything({ minPrice: '100', maxPrice: '500' });
    expect(slugs(cards)).not.toContain('davidoff-espresso-coffee');
    expect(cards).toEqual(
      mockCatalog.filter(
        (l) => compareMoney(l.price, '100') >= 0 && compareMoney(l.price, '500') <= 0,
      ),
    );
    // Both ends count: ৳50 is between ৳50 and ৳50
    expect(slugs(everything({ minPrice: '50', maxPrice: '50' }))).toEqual([
      'sprite-cold-drink-500ml',
    ]);
  });
});

describe('the mock sorts', () => {
  it('sorts by price, the newest first among equal prices', () => {
    const up = everything({ sort: 'price_asc' });
    for (let i = 1; i < up.length; i += 1) {
      const [before, after] = [up[i - 1], up[i]];
      if (before === undefined || after === undefined) throw new Error('a hole in the list');
      expect(compareMoney(before.price, after.price)).toBeLessThanOrEqual(0);
    }
    // ৳99 twice: the Lemon 50ml is newer in the catalog than the Neem 50ml
    const at99 = slugs(up.filter((listing) => listing.price === '99'));
    expect(at99).toEqual(slugs(mockCatalog.filter((listing) => listing.price === '99')));
    expect(slugs(everything({ sort: 'price_desc' }))[0]).toBe('pusti-plus-full-cream-milk-2-5kg');
  });

  it('sorts names as people read them', () => {
    const names = everything({ sort: 'name', q: 'stevia' }).map((listing) => listing.name);
    // 30 before 100 before 200 (as text, "100" < "200" < "30")
    expect(names).toEqual([
      'Zero Cal Stevia 30 Sachets',
      'Zero Cal Stevia 30 Sachets, gift box',
      'Zero Cal Stevia 100 Sachets',
      'Zero Cal Stevia 200 Sachets',
    ]);
  });
});

describe('the mock cursor', () => {
  it('reads back what it wrote, and nothing else', () => {
    expect(decodeCursor(encodeCursor(20))).toBe(20);
    // base64url: no "+", "/" or "=" to escape in an address
    expect(encodeCursor(40)).toMatch(/^[\w-]+$/);
    for (const broken of ['abc', '%%%', btoa('mock:0'), btoa('mock:-20'), btoa('other:20')]) {
      expect(decodeCursor(broken)).toBeNull();
    }
  });

  it('answers null for a cursor it did not make, and an empty page past the end', () => {
    expect(listListings({ ...ALL, cursor: 'not-ours' }, mockBrowseContext)).toBeNull();
    expect(page({ cursor: encodeCursor(1000) })).toEqual({
      items: [],
      nextCursor: null,
      match: 'exact',
    });
  });
});

// Step 29b.6: the badge chip and the second name, as the API answers them since 29b.3
describe('the mock badge filter and second names', () => {
  it('keeps only the cards with the badge', () => {
    const picked = everything({ badge: 'most_picked' });
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.length).toBeLessThan(mockCatalog.length);
    expect(picked.every((card) => card.badges.includes('most_picked'))).toBe(true);
    // No mock card is organic yet: an empty list, not an error
    expect(everything({ badge: 'organic' })).toEqual([]);
  });

  it('finds a word in the second name', () => {
    // A context of its own: the mock's cards have no second names (29c gives Bento's mock some)
    const named = mockCatalog.map((card) =>
      card.slug === 'aci-pure-turmeric-200gm' ? { ...card, altName: 'হলুদ গুঁড়া' } : card,
    );
    // গুঁড়া, not হলুদ: since step 40 হলুদ also finds every "Turmeric (Holud)" by the sound
    const answer = listListings({ ...ALL, q: 'গুঁড়া' }, { ...mockBrowseContext, catalog: named });
    // The 50gm has গুঁড়া in its own name; the 200gm only in its second name
    expect(slugs(answer?.items ?? [])).toEqual([
      'aci-pure-turmeric-200gm',
      'aci-pure-holud-gura-50gm',
    ]);
  });
});

// Step 29b.6: group=product, the rules of the API's 29b.4
describe('the mock grouped cards', () => {
  const sprites = new Set(mockProductSizes[0]);

  it('shows each product once, with every size as a chip', () => {
    const cards = everything({ group: true });
    const spriteCards = cards.filter((card) => sprites.has(card.slug));
    expect(spriteCards).toHaveLength(1);
    expect(spriteCards[0]?.options.map((option) => option.label)).toEqual([
      '250ml',
      '500ml',
      '1.25ltr',
      '2.25ltr',
    ]);
    // One card per product: the sizes of every group are gone but one, the rest are untouched
    const grouped = mockProductSizes.reduce((sum, slugs) => sum + slugs.length - 1, 0);
    expect(cards).toHaveLength(mockCatalog.length - grouped);
    expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
    // A product with one size has no chips
    expect(cards.find((card) => card.slug === 'davidoff-espresso-coffee')?.options).toEqual([]);
  });

  it('picks the face in stock, then on sale, then the first size', () => {
    // Sprite 500ml is the only size with a ribbon (the home page's card), so it is the face,
    // though 250ml comes first
    const face = everything({ group: true }).find((card) => sprites.has(card.slug));
    expect(face?.slug).toBe('sprite-cold-drink-500ml');
    // Stock comes before the sale: with the 500ml sold out, the face is the first size in stock
    const soldOut = mockCatalog.map((card) =>
      card.slug === 'sprite-cold-drink-500ml' ? { ...card, inStock: false } : card,
    );
    const context = {
      ...mockBrowseContext,
      catalog: soldOut,
      grouping: createGrouping(soldOut, mockProductSizes),
    };
    const items = listListings({ ...ALL, group: true, q: 'sprite' }, context)?.items ?? [];
    expect(slugs(items)).toEqual(['sprite-cold-drink-250ml']);
  });

  it('filters on the sizes, and still offers every size', () => {
    // Only the 2.25ltr costs ৳100 or more, so it is the face, out of stock as it is; the chips
    // still name all four, so the shopper can pick a bottle that is in stock
    const cards = everything({ group: true, minPrice: '100' }).filter((card) =>
      sprites.has(card.slug),
    );
    expect(cards.map((card) => card.slug)).toEqual(['sprite-cold-drink-2-25ltr']);
    expect(cards[0]?.options).toHaveLength(4);
  });

  it('sorts by the price the card shows, and pages over products', () => {
    const cards = everything({ group: true, sort: 'price_asc' });
    for (let index = 1; index < cards.length; index += 1) {
      const [before, after] = [cards[index - 1], cards[index]];
      if (before !== undefined && after !== undefined) {
        expect(compareMoney(before.price, after.price)).toBeLessThanOrEqual(0);
      }
    }
    expect(page({ group: true }).items).toHaveLength(SHOP_PAGE_SIZE);
  });

  it('leaves a plain list as it was', () => {
    // The catalog's own objects, no chips: a Classic shop's answers do not change
    expect(page().items.every((card) => card.options.length === 0)).toBe(true);
    expect(page().items[0]).toBe(mockCatalog[0]);
  });
});
