import { describe, expect, it } from 'vitest';

import { createUploadInputSchema } from './attachments.js';
import { PERMISSION_GROUP_OF } from './permissions.js';
import {
  createStorefrontCategoryInputSchema,
  createStorefrontSettingsInputSchema,
  createStorefrontUploadInputSchema,
  slugFromName,
  STOREFRONT_SEO_DESCRIPTION_MAX,
  STOREFRONT_SLUG_MAX,
  storefrontRoutes,
  storefrontSubdomainSchema,
  updateStorefrontCategoryInputSchema,
  updateStorefrontListingInputSchema,
  updateStorefrontSettingsInputSchema,
  storefrontSettingsSchema,
  type StorefrontListingFormValues,
} from './storefront-admin.js';

// The error codes of a failed parse, by the path of the box they belong to
function errorsOf(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of result.error?.issues ?? []) {
    const key = issue.path.map(String).join('.');
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

const PHOTO = '0b8f6c52-7d2e-4b8e-9a51-3f4c2d1e0a11';
const PHOTO_2 = '1c9a7d63-8e3f-4c9f-8b62-4a5d3e2f1b22';
const CATEGORY = '2dab8e74-9f40-4da0-9c73-5b6e4f3a2c33';

describe('the shop subdomain', () => {
  it('lower-cases and trims what the tenant typed', () => {
    expect(storefrontSubdomainSchema.parse('  Nirvor-Pharmacy ')).toBe('nirvor-pharmacy');
  });

  it.each([
    ['ab', 'too_short'],
    ['nirvor pharmacy', 'storefront_subdomain_format'],
    ['-nirvor', 'storefront_subdomain_format'],
    ['nirvor-', 'storefront_subdomain_format'],
    // Two hyphens in a row: also keeps out "xn--", an internationalized name in disguise
    ['xn--nirvor', 'storefront_subdomain_format'],
    ['নির্ভর', 'storefront_subdomain_format'],
    ['a'.repeat(64), 'too_long'],
  ])('refuses %s with %s', (label, code) => {
    expect(errorsOf(storefrontSubdomainSchema.safeParse(label))['']).toContain(code);
  });

  // app and api are the ERP's and the API's own hosts on staging (app.omnivosoft.com)
  // demo and demo-shop are the demo stack's hosts, whose own DNS records beat the wildcard
  // admin and demo-admin are the Admin console's hosts (step 23c)
  it.each([
    'app',
    'api',
    'www',
    'files',
    'media',
    'shop',
    'demo',
    'demo-shop',
    'admin',
    'demo-admin',
  ])('keeps %s for Omnivo', (label) => {
    expect(errorsOf(storefrontSubdomainSchema.safeParse(label))['']).toEqual([
      'storefront_subdomain_reserved',
    ]);
  });
});

describe('slugs from names', () => {
  it.each([
    ['Neem Face Wash 150ml', 'neem-face-wash-150ml'],
    ['  Diabetic care & sugar-free  ', 'diabetic-care-sugar-free'],
    ['Café Latte', 'cafe-latte'],
    ['Himalaya — Herbals', 'himalaya-herbals'],
    // No Latin letter: the form asks for a slug instead of making one up
    ['নিম ফেস ওয়াশ', ''],
    ['নিম Neem', 'neem'],
  ])('makes %j into %j', (name, slug) => {
    expect(slugFromName(name)).toBe(slug);
  });

  it('cuts a long name at 100 without a hyphen at the end', () => {
    const slug = slugFromName(`${'a'.repeat(99)} b`);
    expect(slug).toBe('a'.repeat(99));
    expect(slug.length).toBeLessThanOrEqual(STOREFRONT_SLUG_MAX);
  });
});

describe('a shop category', () => {
  it('takes its slug from the name when the box is empty, and the top level as null', () => {
    expect(
      createStorefrontCategoryInputSchema.parse({
        parentId: '',
        name: 'Diabetic Corner',
        slug: '',
      }),
    ).toEqual({
      parentId: null,
      name: 'Diabetic Corner',
      slug: 'diabetic-corner',
      // Step 29b: a request without them (an older form, a script) saves none
      altName: null,
      icon: null,
      tint: null,
      // Step 32: a new category fills from no product category until one is picked
      productCategoryId: null,
    });
  });

  it('keeps a slug the tenant typed, lower-cased', () => {
    expect(
      createStorefrontCategoryInputSchema.parse({
        parentId: CATEGORY,
        name: 'ডায়াবেটিক কর্নার',
        slug: 'Diabetic',
      }).slug,
    ).toBe('diabetic');
  });

  it('asks for a slug when a Bangla name has nothing to make one from', () => {
    const result = createStorefrontCategoryInputSchema.safeParse({
      parentId: '',
      name: 'ডায়াবেটিক কর্নার',
      slug: '',
    });
    expect(errorsOf(result)).toEqual({ slug: ['storefront_slug_required'] });
  });

  it('refuses a slug with spaces on the slug box', () => {
    expect(
      errorsOf(
        updateStorefrontCategoryInputSchema.safeParse({
          parentId: '',
          name: 'Tea',
          slug: 'green tea',
          version: 2,
        }),
      ),
    ).toEqual({ slug: ['storefront_slug_format'] });
  });

  // Step 26h: /c/all is "All Products", answered before any category, so "all" would hide this one
  it.each([
    ['typed', 'All', 'all'],
    ['made from the name', 'All', ''],
  ])('refuses the slug "all" (%s) on the slug box', (_how, name, slug) => {
    const result = createStorefrontCategoryInputSchema.safeParse({ parentId: '', name, slug });
    expect(errorsOf(result)).toEqual({ slug: ['storefront_slug_reserved'] });
    const update = updateStorefrontCategoryInputSchema.safeParse({
      parentId: '',
      name,
      slug,
      version: 3,
    });
    expect(errorsOf(update)).toEqual({ slug: ['storefront_slug_reserved'] });
  });

  it('still takes a longer slug that starts with all', () => {
    expect(
      createStorefrontCategoryInputSchema.parse({ parentId: '', name: 'All Natural', slug: '' })
        .slug,
    ).toBe('all-natural');
  });

  // Step 29b (alt_names, category_icons): the selects' "None" is '', a typed second name is NFC
  it('takes a second name, an icon and a tint, and the empty boxes as none', () => {
    const decomposed = 'মধু'.normalize('NFD');
    expect(
      createStorefrontCategoryInputSchema.parse({
        parentId: '',
        name: 'Honey',
        slug: '',
        altName: ` ${decomposed} `,
        icon: 'honey',
        tint: 'amber',
      }),
    ).toMatchObject({ altName: 'মধু'.normalize('NFC'), icon: 'honey', tint: 'amber' });
    expect(
      updateStorefrontCategoryInputSchema.parse({
        parentId: '',
        name: 'Honey',
        slug: 'honey',
        version: 2,
        altName: '',
        icon: '',
        tint: '',
      }),
    ).toMatchObject({ altName: null, icon: null, tint: null });
  });

  // Decision 7: the DB does not check the lists, so the contract is the only door
  it('refuses an icon or a tint that is not in the lists, and a second name over 80', () => {
    const result = createStorefrontCategoryInputSchema.safeParse({
      parentId: '',
      name: 'Honey',
      slug: '',
      altName: 'ম'.repeat(81),
      icon: 'beehive',
      tint: 'purple',
    });
    expect(Object.keys(errorsOf(result)).sort()).toEqual(['altName', 'icon', 'tint']);
    expect(errorsOf(result).altName).toEqual(['too_long']);
  });
});

// A settings form as the page sends it, before the tenant changes anything
const SETTINGS = {
  subdomain: 'nirvor',
  name: 'Nirvor Pharmacy',
  language: 'bn',
  hotline: '09612-345678',
  address: 'House 12, Road 3, Zindabazar, Sylhet',
  facebookUrl: '',
  instagramUrl: '',
  xUrl: '',
  linkedinUrl: '',
  defaultWarehouseId: '',
  deliveryZones: [],
  freeDeliveryFrom: '',
  minimumOrder: '',
  paymentMethods: ['cod'],
  deliveryVariantId: '',
} as const;

// Step 29d
describe("the shop settings' design extras", () => {
  const SLOT = {
    id: null,
    from: '18:00',
    to: '20:00',
    zoneIds: ['inside-dhaka'],
    cutoffMinutes: 120,
    capacity: null,
  };

  it('leaves out what the form did not send, so the API keeps what is saved', () => {
    const parsed = updateStorefrontSettingsInputSchema.parse({ ...SETTINGS, version: 3 });
    expect(parsed).not.toHaveProperty('onlineChannels');
    expect(parsed).not.toHaveProperty('deliverySlots');
    expect(parsed).not.toHaveProperty('slotDays');
    expect(parsed).not.toHaveProperty('secondLanguageOn');
  });

  it('keeps the channels once each, in the shop order', () => {
    const parsed = createStorefrontSettingsInputSchema.parse({
      ...SETTINGS,
      onlineChannels: ['card', 'bkash', 'card'],
    });
    expect(parsed.onlineChannels).toEqual(['bkash', 'card']);
  });

  it('takes a new slot with its zones once each', () => {
    const parsed = createStorefrontSettingsInputSchema.parse({
      ...SETTINGS,
      deliverySlots: [{ ...SLOT, zoneIds: ['inside-dhaka', 'inside-dhaka'] }],
      slotDays: 3,
    });
    expect(parsed.deliverySlots).toEqual([SLOT]);
    expect(parsed.slotDays).toBe(3);
  });

  it('refuses a slot that ends before it starts, or has no zone, on its own box', () => {
    const result = createStorefrontSettingsInputSchema.safeParse({
      ...SETTINGS,
      deliverySlots: [
        { ...SLOT, from: '20:00', to: '18:00' },
        { ...SLOT, zoneIds: [] },
      ],
    });
    expect(errorsOf(result)).toEqual({
      'deliverySlots.0.to': ['storefront_slot_times'],
      'deliverySlots.1.zoneIds': ['storefront_slot_zone_required'],
    });
  });

  it('refuses a ninth slot and more than a week of days', () => {
    const slots = Array.from({ length: 9 }, () => SLOT);
    expect(
      errorsOf(
        createStorefrontSettingsInputSchema.safeParse({ ...SETTINGS, deliverySlots: slots }),
      ),
    ).toEqual({ deliverySlots: ['too_long'] });
    expect(
      createStorefrontSettingsInputSchema.safeParse({ ...SETTINGS, slotDays: 8 }).success,
    ).toBe(false);
  });

  it('reads an answer from before 29d with nothing saved', () => {
    const answer = storefrontSettingsSchema.parse({
      subdomain: 'nirvor',
      shopUrl: 'https://nirvor.omnivosoft.com',
      name: 'Nirvor Pharmacy',
      language: 'bn',
      hotline: '09612-345678',
      address: 'House 12, Road 3, Zindabazar, Sylhet',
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
      design: 'classic',
      readiness: { warehouse: false, zone: false, listing: false },
      version: 1,
      updatedAt: '2026-12-08T04:00:00.000Z',
    });
    expect(answer).toMatchObject({
      onlineChannels: [],
      deliverySlots: [],
      slotDays: 2,
      secondLanguageOn: false,
    });
  });
});

// Step 36b (decision R5)
describe("the shop settings' description for search engines", () => {
  const parse = (seoDescription: string) =>
    createStorefrontSettingsInputSchema.safeParse({ ...SETTINGS, seoDescription });

  it('folds line breaks and runs of spaces into one space, then trims', () => {
    expect(parse('  Original\n\ncosmetics\u00a0 here  ').data?.seoDescription).toBe(
      'Original cosmetics here',
    );
  });

  it('keeps an empty box, or one of spaces only, as none', () => {
    expect(parse('').data?.seoDescription).toBeNull();
    expect(parse('   \n ').data?.seoDescription).toBeNull();
  });

  // The ERP sends the form's parsed values, so an emptied box arrives as null
  it('takes null as none', () => {
    const parsed = createStorefrontSettingsInputSchema.safeParse({
      ...SETTINGS,
      seoDescription: null,
    });
    expect(parsed.data?.seoDescription).toBeNull();
  });

  it('takes 160 characters and refuses 161 on its own box', () => {
    expect(parse('a'.repeat(STOREFRONT_SEO_DESCRIPTION_MAX)).success).toBe(true);
    expect(errorsOf(parse('a'.repeat(STOREFRONT_SEO_DESCRIPTION_MAX + 1)))).toEqual({
      seoDescription: ['too_long'],
    });
  });

  // The limit is checked after the folding, so it is the length the API keeps
  it('counts the folded line, not what was typed', () => {
    const typed = `${'a'.repeat(79)}\n\n${'b'.repeat(80)}`;
    expect(typed.length).toBe(161);
    expect(parse(typed).data?.seoDescription).toHaveLength(160);
  });

  it('leaves it out when the form did not send it, so the API keeps what is saved', () => {
    const parsed = updateStorefrontSettingsInputSchema.parse({ ...SETTINGS, version: 3 });
    expect(parsed.seoDescription).toBeUndefined();
  });
});

describe('the shop settings', () => {
  it('turns every empty box into null', () => {
    expect(createStorefrontSettingsInputSchema.parse(SETTINGS)).toMatchObject({
      facebookUrl: null,
      defaultWarehouseId: null,
      freeDeliveryFrom: null,
      minimumOrder: null,
      deliveryVariantId: null,
    });
  });

  // Step 27b: the delivery charge's service (decision 4)
  it('keeps a picked delivery service, and refuses one that is not an id', () => {
    const variantId = '0b9f2c4e-7a51-4c3d-9e8f-1a2b3c4d5e6f';
    expect(
      createStorefrontSettingsInputSchema.parse({ ...SETTINGS, deliveryVariantId: variantId })
        .deliveryVariantId,
    ).toBe(variantId);
    expect(
      errorsOf(
        createStorefrontSettingsInputSchema.safeParse({
          ...SETTINGS,
          deliveryVariantId: 'delivery',
        }),
      ),
    ).toEqual({ deliveryVariantId: ['storefront_delivery_product_invalid'] });
  });

  it('keeps a zone id when it has one, and names a new zone null', () => {
    const parsed = updateStorefrontSettingsInputSchema.parse({
      ...SETTINGS,
      version: 3,
      deliveryZones: [
        { id: 'inside-dhaka', name: 'Inside Dhaka', charge: '80' },
        { id: null, name: 'Sylhet city', charge: '0' },
      ],
    });
    expect(parsed.deliveryZones).toEqual([
      { id: 'inside-dhaka', name: 'Inside Dhaka', charge: '80' },
      { id: null, name: 'Sylhet city', charge: '0' },
    ]);
  });

  it('refuses two zones with one name on the second, and a zone with no charge', () => {
    const result = createStorefrontSettingsInputSchema.safeParse({
      ...SETTINGS,
      deliveryZones: [
        { id: null, name: 'Inside Dhaka', charge: '80' },
        { id: null, name: ' inside dhaka ', charge: '' },
      ],
    });
    expect(errorsOf(result)).toEqual({
      'deliveryZones.1.name': ['storefront_zone_name_taken'],
      'deliveryZones.1.charge': ['required'],
    });
  });

  it('refuses a seventh zone', () => {
    const zones = Array.from({ length: 7 }, (_, index) => ({
      id: null,
      name: `Zone ${String(index + 1)}`,
      charge: '60',
    }));
    expect(
      errorsOf(
        createStorefrontSettingsInputSchema.safeParse({ ...SETTINGS, deliveryZones: zones }),
      ),
    ).toEqual({ deliveryZones: ['too_long'] });
  });

  it.each([
    ['http://facebook.com/nirvor', 'storefront_link_https'],
    ['javascript:alert(1)', 'storefront_link_https'],
    ['facebook.com/nirvor', 'storefront_link_https'],
  ])('refuses the social link %s', (link, code) => {
    expect(
      errorsOf(createStorefrontSettingsInputSchema.safeParse({ ...SETTINGS, facebookUrl: link })),
    ).toEqual({ facebookUrl: [code] });
  });

  it('takes an https social link', () => {
    expect(
      createStorefrontSettingsInputSchema.parse({
        ...SETTINGS,
        instagramUrl: 'https://instagram.com/nirvor.pharmacy',
      }).instagramUrl,
    ).toBe('https://instagram.com/nirvor.pharmacy');
  });

  it('refuses free delivery from ৳0, no way to pay, and keeps a method ticked twice once', () => {
    expect(
      errorsOf(
        createStorefrontSettingsInputSchema.safeParse({
          ...SETTINGS,
          freeDeliveryFrom: '0',
          paymentMethods: [],
        }),
      ),
    ).toEqual({
      freeDeliveryFrom: ['too_small'],
      paymentMethods: ['storefront_payment_required'],
    });
    expect(
      createStorefrontSettingsInputSchema.parse({ ...SETTINGS, paymentMethods: ['cod', 'cod'] })
        .paymentMethods,
    ).toEqual(['cod']);
  });
});

// The listing editor as it opens on a draft
const LISTING: StorefrontListingFormValues = {
  version: 1,
  name: 'Himalaya Neem Face Wash',
  slug: '',
  packSize: '150ml',
  categoryId: CATEGORY,
  priceOverride: '',
  sale: null,
  badges: [],
  images: [],
  descriptionSections: [],
  seoTitle: '',
  seoDescription: '',
};

describe('the listing editor', () => {
  it('fills the slug from the name, and the empty boxes as null', () => {
    expect(updateStorefrontListingInputSchema.parse(LISTING)).toMatchObject({
      slug: 'himalaya-neem-face-wash',
      priceOverride: null,
      seoTitle: null,
      seoDescription: null,
      // Step 29b: not in LISTING (the form before 29b) = no second name
      altName: null,
    });
  });

  // Step 29b: shared data, so any shop may save them; the editor shows them by design
  it('takes a second name and the extra badges, in the shop’s order', () => {
    expect(
      updateStorefrontListingInputSchema.parse({
        ...LISTING,
        altName: 'নিম ফেস ওয়াশ',
        badges: ['seasonal', 'new', 'organic'],
      }),
    ).toMatchObject({ altName: 'নিম ফেস ওয়াশ', badges: ['new', 'organic', 'seasonal'] });
  });

  it('keeps each badge once, in the shop’s order', () => {
    expect(
      updateStorefrontListingInputSchema.parse({
        ...LISTING,
        badges: ['new', 'most_picked', 'new'],
      }).badges,
    ).toEqual(['most_picked', 'new']);
  });

  it('refuses a shop price of ৳0, the same photo twice and a photo without its words', () => {
    const result = updateStorefrontListingInputSchema.safeParse({
      ...LISTING,
      priceOverride: '0',
      images: [
        { id: PHOTO, alt: 'Neem face wash, front' },
        { id: PHOTO_2, alt: ' ' },
        { id: PHOTO, alt: 'Neem face wash, again' },
      ],
    });
    expect(errorsOf(result)).toEqual({
      priceOverride: ['too_small'],
      'images.1.alt': ['required'],
      'images.2': ['storefront_image_twice'],
    });
  });

  it('refuses a fifth photo', () => {
    const images = [PHOTO, PHOTO_2, CATEGORY, '3ebc9f85-a051-4eb1-8d84-6c7f5a4b3d44', PHOTO].map(
      (id, index) => ({ id, alt: `Photo ${String(index + 1)}` }),
    );
    expect(errorsOf(updateStorefrontListingInputSchema.safeParse({ ...LISTING, images }))).toEqual({
      images: ['too_long'],
    });
  });

  it('takes a sale with its dates, and refuses one that ends before it starts', () => {
    expect(
      updateStorefrontListingInputSchema.parse({
        ...LISTING,
        sale: { kind: 'percent', value: '10', startsAt: null, endsAt: '2026-11-30T23:59:00+06:00' },
      }).sale,
    ).toEqual({
      kind: 'percent',
      value: '10',
      startsAt: null,
      endsAt: '2026-11-30T23:59:00+06:00',
    });
    expect(
      errorsOf(
        updateStorefrontListingInputSchema.safeParse({
          ...LISTING,
          sale: {
            kind: 'amount',
            value: '21',
            startsAt: '2026-11-20T00:00:00+06:00',
            endsAt: '2026-11-19T00:00:00+06:00',
          },
        }),
      ),
    ).toEqual({ 'sale.endsAt': ['storefront_sale_dates'] });
  });
});

describe('photo uploads', () => {
  it('takes a phone photo up to 8 MB', () => {
    expect(
      createStorefrontUploadInputSchema.safeParse({
        fileName: 'IMG_2041.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 8 * 1024 * 1024,
      }).success,
    ).toBe(true);
  });

  it('refuses an SVG and a photo over 8 MB, each on its own box', () => {
    expect(
      errorsOf(
        createStorefrontUploadInputSchema.safeParse({
          fileName: 'logo.svg',
          contentType: 'image/svg+xml',
          sizeBytes: 8 * 1024 * 1024 + 1,
        }),
      ),
    ).toEqual({
      contentType: ['file_type_not_allowed'],
      sizeBytes: ['storefront_image_file_too_large'],
    });
  });

  // Through POST /attachments a storefront photo would be a file no image job ever makes ready
  it('is not a purpose of the general upload route', () => {
    expect(
      createUploadInputSchema.safeParse({
        purpose: 'storefront_image',
        fileName: 'IMG_2041.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 1000,
      }).success,
    ).toBe(false);
  });
});

describe('the Storefront routes', () => {
  it('all need storefront.manage, which has a group of its own', () => {
    for (const route of Object.values(storefrontRoutes)) {
      expect(route.permission).toBe('storefront.manage');
    }
    expect(PERMISSION_GROUP_OF['storefront.manage']).toBe('storefront');
  });

  // A path like /storefront/listings/candidates would meet /storefront/listings/:id first
  it('keep fixed paths out of the way of an :id', () => {
    const paths = Object.values(storefrontRoutes).map((route) => `${route.method} ${route.path}`);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) {
      expect(path).not.toMatch(/\/listings\/(?!:id)[a-z]/);
    }
  });
});
