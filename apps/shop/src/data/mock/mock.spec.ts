import {
  publicShopSchema,
  shopCategorySchema,
  shopHomeSchema,
  shopProductPageSchema,
  shopSitemapSchema,
} from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { mockProductSizes } from './groups';
import { mockHome, mockHomeOf } from './home';
import { MOCK_SITEMAP_UPDATED_AT, mockBrowseContext, mockSitemap } from './mock-source';
import { mockCatalog, mockProductPage } from './products';
import { mockCategories, mockShop } from './shop';

// `satisfies` checks the shape at compile time, but not what only runtime sees: a price like
// "1,199" is a string to TypeScript and still wrong. The schemas the real API will be checked
// against catch it here, so the mock can never teach the pages something the API won't send.
describe('the mock shop', () => {
  it('matches the public contract', () => {
    expect(() => publicShopSchema.parse(mockShop)).not.toThrow();
    expect(() => shopCategorySchema.array().parse(mockCategories)).not.toThrow();
    expect(() => shopHomeSchema.parse(mockHome)).not.toThrow();
    // Step 36
    expect(() => shopSitemapSchema.parse(mockSitemap(false))).not.toThrow();
    expect(() => shopSitemapSchema.parse(mockSitemap(true))).not.toThrow();
  });

  it('gives every listing a unique id and slug', () => {
    // Step 26d: the whole catalog, not only the home page: the shelves' listings are pages too
    expect(new Set(mockCatalog.map((listing) => listing.id)).size).toBe(mockCatalog.length);
    expect(new Set(mockCatalog.map((listing) => listing.slug)).size).toBe(mockCatalog.length);
  });

  it('puts every listing in a known category', () => {
    const ids = new Set(mockCategories.map((category) => category.id));
    for (const listing of mockCatalog) expect(ids.has(listing.categoryId)).toBe(true);
  });

  it('sells only what the catalog holds on the home page', () => {
    // The quote prices a cart from the catalog: a card that is not in it could not be bought
    const ids = new Set(mockCatalog.map((listing) => listing.id));
    const onHome = [
      ...mockHome.featured,
      ...mockHome.blocks.flatMap((block) =>
        block.kind === 'collection' ? block.collection.listings : [],
      ),
    ];
    for (const listing of onHome) expect(ids.has(listing.id)).toBe(true);
  });

  it('has a photo for every listing', () => {
    // Step 26d: a shelf listing shows another pack size's photo (`photo` in listings.ts); a typo
    // there would be a broken image on the card, which no type check sees
    const photos = new Set(
      Object.keys(import.meta.glob('../../../public/mock/products/*.png')).map((path) =>
        path.replace('../../../public', ''),
      ),
    );
    for (const listing of mockCatalog) {
      for (const image of listing.images) expect(photos).toContain(image.url);
    }
  });
});

describe('the mock product pages', () => {
  const now = new Date('2026-11-11T10:00:00+06:00');

  it('has a page for every listing, in the public contract', () => {
    // Every card links to /p/<slug>; a listing without a page would be a 404 in the mock
    expect(new Set(mockCatalog.map((listing) => listing.id)).size).toBe(mockCatalog.length);
    for (const listing of mockCatalog) {
      const page = mockProductPage(listing.slug, now);
      expect(() => shopProductPageSchema.parse(page)).not.toThrow();
      expect(page?.related.map((related) => related.id)).not.toContain(listing.id);
    }
  });

  it('answers null for a slug no listing has', () => {
    expect(mockProductPage('no-such-product', now)).toBeNull();
  });

  it('ends the design’s sale 1 day 12:10:32 after the page is asked for', () => {
    const page = mockProductPage('himalaya-purifying-neem-face-wash-150ml', now);
    expect(page?.product.saleUntil).toBe('2026-11-12T16:10:32.000Z');
    expect(page?.product.images).toHaveLength(4);
  });
});

// Step 29b.6: the sizes the grouped answers and the product pages use (groups.ts)
describe('the mock sizes', () => {
  const now = new Date('2026-11-11T10:00:00+06:00');

  it('names only listings the catalog has, each in one product', () => {
    // A typo would quietly make two products of one, which no type check sees
    const slugs = new Set(mockCatalog.map((listing) => listing.slug));
    const named = mockProductSizes.flat();
    for (const slug of named) expect(slugs).toContain(slug);
    expect(new Set(named).size).toBe(named.length);
  });

  it('gives a product page its sizes, and a one-size product none', () => {
    const page = mockProductPage('sprite-cold-drink-1-25ltr', now);
    expect(page?.product.options.map((option) => option.slug)).toEqual(mockProductSizes[0]);
    expect(mockProductPage('davidoff-espresso-coffee', now)?.product.options).toEqual([]);
    // The related row stays plain, as the API's
    expect(page?.related.every((card) => card.options.length === 0)).toBe(true);
  });

  it('groups the home page only when asked', () => {
    expect(mockHomeOf(false, mockBrowseContext)).toBe(mockHome);
    const grouped = mockHomeOf(true, mockBrowseContext);
    expect(() => shopHomeSchema.parse(grouped)).not.toThrow();
    expect(grouped.featured).toHaveLength(mockHome.featured.length);
    expect(grouped.featured.some((card) => card.options.length > 1)).toBe(true);
    for (const block of grouped.blocks) {
      if (block.kind !== 'collection') continue;
      // One card per product in a row: a chip list's first size stands for its product
      const products = block.collection.listings.map(
        (card) => card.options[0]?.listingId ?? card.id,
      );
      expect(new Set(products).size).toBe(products.length);
    }
  });
});

// Step 36: the sitemap's products, as the API answers them (decision O2)
describe('the mock sitemap', () => {
  it('lists every listing once, with the fixed date', () => {
    const { listings } = mockSitemap(false);
    expect(listings.map((listing) => listing.slug)).toEqual(
      mockCatalog.map((listing) => listing.slug),
    );
    expect(listings.every((listing) => listing.updatedAt === MOCK_SITEMAP_UPDATED_AT)).toBe(true);
  });

  it('lists only each product’s first size for a design with size chips', () => {
    const slugs = mockSitemap(true).listings.map((listing) => listing.slug);
    for (const sizes of mockProductSizes) {
      // The first size is the product page's canonical (options[0]); the others are not listed
      expect(slugs).toContain(sizes[0]);
      for (const other of sizes.slice(1)) expect(slugs).not.toContain(other);
    }
    // A one-size product is still there
    expect(slugs).toContain('davidoff-espresso-coffee');
  });
});
