import { describe, expect, it } from 'vitest';

import { publicShopSchema, shopListingSchema } from './storefront.js';
import {
  designHas,
  SHOP_DESIGN_DEFAULT,
  SHOP_DESIGN_FEATURES,
  SHOP_DESIGN_ID_PATTERN,
  SHOP_DESIGN_IDS,
  SHOP_DESIGNS,
  shopDesignIdOf,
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

  it('starts every shop on Classic, which any shop may use and which needs no feature', () => {
    expect(SHOP_DESIGN_DEFAULT).toBe('classic');
    expect(SHOP_DESIGNS.classic.availability).toBe('public');
    for (const feature of SHOP_DESIGN_FEATURES) expect(designHas('classic', feature)).toBe(false);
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
    expect(publicShopSchema.parse(SHOP).design).toEqual({ id: 'classic' });
  });

  // A newer API knows a design this shop app does not: Classic, never a failed answer for every
  // shopper on the server
  it('reads an unknown design as Classic', () => {
    expect(publicShopSchema.parse({ ...SHOP, design: { id: 'aurora' } }).design).toEqual({
      id: 'classic',
    });
  });

  it('keeps a design it knows', () => {
    expect(publicShopSchema.parse({ ...SHOP, design: { id: 'classic' } }).design).toEqual({
      id: 'classic',
    });
  });
});

describe('badges a shop does not know yet', () => {
  it('drops them and keeps the rest in their order', () => {
    const card = shopListingSchema.parse({ ...CARD, badges: ['organic', 'new', 'most_picked'] });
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
