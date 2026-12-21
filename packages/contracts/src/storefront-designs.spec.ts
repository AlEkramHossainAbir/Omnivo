import { describe, expect, it } from 'vitest';

import {
  heroBannerSchema,
  publicListingParamsSchema,
  publicShopSchema,
  shopCategorySchema,
  shopCollectionSchema,
  shopHomeSchema,
  shopListingSchema,
  shopProductSchema,
  shopTileSchema,
} from './storefront.js';
import {
  designHas,
  SHOP_DESIGN_DEFAULT,
  SHOP_DESIGN_FEATURES,
  SHOP_DESIGN_ID_PATTERN,
  SHOP_DESIGN_IDS,
  SHOP_DESIGNS,
  shopDesignIdOf,
  shopDesignOf,
} from './storefront-designs.js';
import { storefrontSettingsSchema } from './storefront-admin.js';

// Step 29a: the shop's designs (docs/step-29-storefront-designs.en.md)

const SHOP = {
  name: 'Shapla Pharmacy',
  logo: null,
  language: 'en',
  theme: { brand: '#005859', accent: '#b8ef69' },
  hotline: '+880 1786 120356',
  timeZone: 'Asia/Dhaka',
  address: 'Zindabazar, Sylhet 3100',
  social: { facebook: null, instagram: null, x: null, linkedin: null },
  pages: [],
};

const CARD = {
  id: 'lst-neem',
  slug: 'himalaya-purifying-neem-face-wash-150ml',
  name: 'Himalaya Purifying Neem Face Wash 150ml',
  packSize: '150ml',
  images: [{ url: '/mock/products/neem.png', alt: 'Himalaya Purifying Neem Face Wash 150ml' }],
  price: '229',
  compareAtPrice: null,
  saleUntil: null,
  discount: null,
  badges: ['most_picked'],
  inStock: true,
  categoryId: 'cat-cosmetics',
};

describe('design registry', () => {
  // The DB checks only the shape (storefront_settings_design_check), so an id that broke it could
  // never be saved
  it('gives every design an id the DB takes', () => {
    for (const id of SHOP_DESIGN_IDS) expect(id).toMatch(SHOP_DESIGN_ID_PATTERN);
  });

  it('starts every shop on Classic, which any shop may use and which needs no feature but the router', () => {
    expect(SHOP_DESIGN_DEFAULT).toBe('classic');
    expect(SHOP_DESIGNS.classic.availability).toBe('public');
    // Step 38: fast navigation changes no data and no screen of the ERP, only how the shop moves
    for (const feature of SHOP_DESIGN_FEATURES) {
      expect(designHas('classic', feature)).toBe(feature === 'fast_navigation');
    }
  });

  // A value written by a newer version of the code, then rolled back
  it('reads an id this code does not know as Classic', () => {
    expect(shopDesignIdOf('classic')).toBe('classic');
    expect(shopDesignIdOf('aurora')).toBe('classic');
    expect(shopDesignIdOf('')).toBe('classic');
  });
});

describe('the design in the public shop answer', () => {
  // An older API sends no design: the shop draws Classic instead of failing
  it('reads a missing design as Classic', () => {
    expect(publicShopSchema.parse(SHOP).design).toEqual({ id: 'classic', settings: {} });
  });

  // A newer API knows a design this shop app does not: Classic, never a failed answer for every
  // shopper on the server
  it('reads an unknown design as Classic', () => {
    expect(publicShopSchema.parse({ ...SHOP, design: { id: 'aurora' } }).design).toEqual({
      id: 'classic',
      settings: {},
    });
  });

  // 29a's API sends { id } with no settings
  it('keeps a design it knows', () => {
    expect(publicShopSchema.parse({ ...SHOP, design: { id: 'classic' } }).design).toEqual({
      id: 'classic',
      settings: {},
    });
  });
});

describe('badges a shop does not know yet', () => {
  it('drops them and keeps the rest in their order', () => {
    const card = shopListingSchema.parse({ ...CARD, badges: ['halal', 'new', 'most_picked'] });
    expect(card.badges).toEqual(['new', 'most_picked']);
  });

  it('still refuses badges that are not a list', () => {
    expect(shopListingSchema.safeParse({ ...CARD, badges: 'new' }).success).toBe(false);
  });
});

describe('the design in the ERP settings answer', () => {
  const SETTINGS = {
    subdomain: 'shapla',
    shopUrl: 'https://shapla.omnivosoft.com',
    name: 'Shapla Pharmacy',
    language: 'en',
    hotline: '+880 1786 120356',
    address: 'Zindabazar, Sylhet 3100',
    facebookUrl: null,
    instagramUrl: null,
    xUrl: null,
    linkedinUrl: null,
    defaultWarehouseId: null,
    deliveryZones: [],
    freeDeliveryFrom: null,
    minimumOrder: null,
    paymentMethods: ['cod'],
    deliveryVariantId: null,
    launchedAt: null,
    readiness: { warehouse: false, zone: false, listing: false },
    version: 1,
    updatedAt: '2026-12-04T06:00:00.000Z',
  };

  it('reads an unknown design as Classic', () => {
    expect(storefrontSettingsSchema.parse({ ...SETTINGS, design: 'aurora' }).design).toBe(
      'classic',
    );
  });
});

// ---------------------------------------------------------------------------------------------
// Step 29b: the shared data (docs/step-29-storefront-designs.en.md, section 8)

describe('Bento in the registry', () => {
  it('is granted, uses every feature and draws two tiles', () => {
    expect(SHOP_DESIGN_IDS).toContain('bento');
    expect(SHOP_DESIGNS.bento.availability).toBe('granted');
    for (const feature of SHOP_DESIGN_FEATURES) expect(designHas('bento', feature)).toBe(true);
    expect(SHOP_DESIGNS.bento.limits.tiles).toBe(2);
  });
});

describe("Bento's settings in the public answer", () => {
  const PROMISE = { icon: 'delivery', title: 'Same-day delivery', line: 'Inside Sylhet city' };

  it('keeps settings it can read', () => {
    const design = publicShopSchema.parse({
      ...SHOP,
      design: { id: 'bento', settings: { promises: [PROMISE] } },
    }).design;
    expect(design).toEqual({ id: 'bento', settings: { promises: [PROMISE] } });
    // The union narrows: Bento's settings are typed with no cast
    if (design.id === 'bento') expect(design.settings.promises[0]?.title).toBe('Same-day delivery');
  });

  // A shape an older or a newer version wrote: the defaults, never a failed answer
  it("reads settings it cannot read as Bento's defaults, and keeps Bento", () => {
    const broken = { promises: [{ ...PROMISE, icon: 'rocket' }] };
    expect(
      publicShopSchema.parse({ ...SHOP, design: { id: 'bento', settings: broken } }).design,
    ).toEqual({ id: 'bento', settings: { promises: [] } });
    expect(publicShopSchema.parse({ ...SHOP, design: { id: 'bento' } }).design).toEqual({
      id: 'bento',
      settings: { promises: [] },
    });
  });

  it('builds the same answer on the server (shopDesignOf)', () => {
    expect(shopDesignOf('bento', {})).toEqual({ id: 'bento', settings: { promises: [] } });
    expect(shopDesignOf('classic', { promises: [PROMISE] })).toEqual({
      id: 'classic',
      settings: {},
    });
  });
});

describe('the new fields read from an API without them', () => {
  const CATEGORY = { id: 'cat-honey', slug: 'honey', name: 'Honey', parentId: null };

  it('gives a category no second name, icon or tint', () => {
    expect(shopCategorySchema.parse(CATEGORY)).toEqual({
      ...CATEGORY,
      altName: null,
      icon: null,
      tint: null,
    });
  });

  it('gives a card no second name and no sizes', () => {
    expect(shopListingSchema.parse(CARD)).toMatchObject({ altName: null, options: [] });
  });

  it('gives the hero no highlight and no square picture', () => {
    const hero = heroBannerSchema.parse({
      id: 'ban-hero',
      kind: 'hero',
      href: '/c/all?offer=1',
      headline: 'Pure honey from the Sundarbans',
      line: null,
      eyebrow: null,
      buttonLabel: 'Shop now',
      desktopImage: { url: '/mock/hero.webp', alt: 'Honey jars' },
      phoneImage: { url: '/mock/hero-phone.webp', alt: 'Honey jars' },
      colors: { background: '#eee0d8', panel: '#8b471f', button: '#ffffff', buttonText: '#8b471f' },
    });
    expect(hero).toMatchObject({ headlineHighlight: null, highlightColor: null, tileImage: null });
    // Step 33: an API from before the step sends no layout: the panel, as before
    expect(hero.layout).toBe('panel');
  });

  it('gives a collection no subtitle, and the home page no tiles and no spotlight', () => {
    const collection = { id: 'col-1', title: 'Hot & trending', icon: 'fire', listings: [CARD] };
    expect(shopCollectionSchema.parse(collection).subtitle).toBeNull();
    const home = shopHomeSchema.parse({
      hero: null,
      featured: [],
      hasMoreFeatured: false,
      blocks: [],
    });
    expect(home).toMatchObject({ tiles: [], spotlight: null, featuredCursor: null });
  });
});

describe('values a shop app does not know yet', () => {
  // Step 33: a later layout on an older shop is drawn as the panel, never a failed answer
  it('reads an unknown hero layout as the panel, and keeps a known one', () => {
    const hero = {
      id: 'ban-hero',
      kind: 'hero',
      href: '/c/all',
      headline: '10% cash-back this week',
      line: null,
      eyebrow: null,
      buttonLabel: 'Shop now',
      desktopImage: { url: '/mock/hero.webp', alt: '10% cash-back this week' },
      phoneImage: { url: '/mock/hero-phone.webp', alt: '10% cash-back this week' },
      colors: { background: '#eee0d8', panel: '#8b471f', button: '#ffffff', buttonText: '#8b471f' },
    };
    expect(heroBannerSchema.parse({ ...hero, layout: 'spiral' }).layout).toBe('panel');
    expect(heroBannerSchema.parse({ ...hero, layout: 'picture' }).layout).toBe('picture');
  });

  it('reads an unknown icon or tint as none, not a failed answer', () => {
    const category = shopCategorySchema.parse({
      id: 'cat-honey',
      slug: 'honey',
      name: 'Honey',
      parentId: null,
      icon: 'beehive',
      tint: 'teal',
    });
    expect(category).toMatchObject({ icon: null, tint: null });
  });

  it('keeps a known icon and tint', () => {
    const category = shopCategorySchema.parse({
      id: 'cat-honey',
      slug: 'honey',
      name: 'Honey',
      parentId: null,
      icon: 'honey',
      tint: 'amber',
    });
    expect(category).toMatchObject({ icon: 'honey', tint: 'amber' });
  });

  it('keeps the two new badges', () => {
    const card = shopListingSchema.parse({ ...CARD, badges: ['organic', 'seasonal'] });
    expect(card.badges).toEqual(['organic', 'seasonal']);
  });
});

describe('sizes on a card', () => {
  const OPTION = {
    listingId: 'lst-honey-500',
    slug: 'sundarban-honey-500g',
    label: '500 g',
    price: '340',
    compareAtPrice: null,
    discount: null,
    inStock: true,
  };

  it('takes up to eight, and no empty label', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      ...OPTION,
      listingId: `l-${String(index)}`,
    }));
    expect(shopListingSchema.safeParse({ ...CARD, options: many.slice(0, 8) }).success).toBe(true);
    expect(shopListingSchema.safeParse({ ...CARD, options: many }).success).toBe(false);
    const empty = [{ ...OPTION, label: '' }];
    expect(shopListingSchema.safeParse({ ...CARD, options: empty }).success).toBe(false);
  });

  // The product page extends the card, so it has them too
  it('is on the product page as well', () => {
    const product = shopProductSchema.parse({
      ...CARD,
      sku: 'NFW-150',
      unitName: 'Piece',
      descriptionHtml: '',
      seo: { title: 'Neem face wash', description: '' },
      options: [OPTION],
    });
    expect(product.options).toEqual([OPTION]);
  });
});

describe('a tile', () => {
  const TILE = {
    id: 'ban-tile',
    kind: 'tile',
    href: '/c/honey',
    eyebrow: 'Honey week',
    headline: 'Raw honey, 10% off',
    colors: { background: '#f4e4bc', text: '#3b2a0b' },
    image: null,
  };

  it('reads', () => {
    expect(shopTileSchema.parse(TILE)).toEqual(TILE);
  });

  // The link comes from the tenant and ends up in an <a href>
  it('refuses a link that is not a path or https', () => {
    const href = 'javascript:alert(1)';
    expect(shopTileSchema.safeParse({ ...TILE, href }).success).toBe(false);
  });

  it('caps the home page at four, and the spotlight word at 30', () => {
    const base = { hero: null, featured: [], hasMoreFeatured: false, blocks: [] };
    const tiles = Array.from({ length: 5 }, (_, index) => ({ ...TILE, id: `t-${String(index)}` }));
    expect(shopHomeSchema.safeParse({ ...base, tiles: tiles.slice(0, 4) }).success).toBe(true);
    expect(shopHomeSchema.safeParse({ ...base, tiles }).success).toBe(false);
    const spotlight = { eyebrow: 'x'.repeat(31), listing: CARD };
    expect(shopHomeSchema.safeParse({ ...base, spotlight }).success).toBe(false);
  });
});

describe('the badge and group queries', () => {
  it('takes a badge it knows, and refuses one it does not', () => {
    expect(publicListingParamsSchema.parse({ badge: 'organic' }).badge).toBe('organic');
    expect(publicListingParamsSchema.safeParse({ badge: 'halal' }).success).toBe(false);
  });

  it("groups only by 'product'", () => {
    expect(publicListingParamsSchema.parse({ group: 'product' }).group).toBe('product');
    expect(publicListingParamsSchema.safeParse({ group: '1' }).success).toBe(false);
  });
});
