import {
  createStorefrontTileInputSchema,
  saveStorefrontHeroInputSchema,
  STOREFRONT_HERO_DEFAULT_COLORS,
  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
  STOREFRONT_TILE_DEFAULT_COLORS,
  type StorefrontBanner,
  type StorefrontCollectionSummary,
  type StorefrontHero,
  type StorefrontHomeBlock,
  type StorefrontTile,
} from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  bannerFormValues,
  heroFormInput,
  heroFormValues,
  homeRoom,
  spotlightFormValues,
  tileFormInput,
  tileFormValues,
} from './storefront-appearance';

const IMAGE = {
  id: '0199a3f0-0000-7000-8000-000000000001',
  alt: 'Make-up',
  url: 'https://f/x.webp',
};
const NOW = '2026-11-17T04:00:00.000Z';

const banner = (n: number): StorefrontHomeBlock => ({
  kind: 'banner',
  banner: {
    id: `0199a3f0-0000-7000-8000-00000000010${String(n)}`,
    href: '/c/all',
    desktopImage: IMAGE,
    phoneImage: IMAGE,
    version: 1,
    updatedAt: NOW,
  } satisfies StorefrontBanner,
});
const collection = (n: number): StorefrontHomeBlock => ({
  kind: 'collection',
  collection: {
    id: `0199a3f0-0000-7000-8000-00000000020${String(n)}`,
    title: `Row ${String(n)}`,
    subtitle: null,
    icon: null,
    listingCount: 3,
    publishedCount: 3,
    version: 1,
    updatedAt: NOW,
  } satisfies StorefrontCollectionSummary,
});
const LIMITS = { banners: 2, collections: 2, blocks: 3 };

describe('heroFormValues', () => {
  it('starts a new hero from the Figma colors, with no version (decision 13)', () => {
    const values = heroFormValues(null);
    expect(values.version).toBeNull();
    expect(values).toMatchObject(STOREFRONT_HERO_DEFAULT_COLORS);
    // Empty pictures: the schema refuses them, the box then says "Upload a picture"
    expect(saveStorefrontHeroInputSchema.safeParse(values).success).toBe(false);
  });

  it("puts a saved hero's null line and tag back as empty boxes", () => {
    const hero: StorefrontHero = {
      id: '0199a3f0-0000-7000-8000-000000000301',
      layout: 'panel',
      href: '/c/cosmetics',
      headline: 'Get 10% cash-back',
      line: null,
      eyebrow: null,
      buttonLabel: 'Shop now',
      desktopImage: IMAGE,
      phoneImage: IMAGE,
      ...STOREFRONT_HERO_DEFAULT_COLORS,
      headlineHighlight: null,
      highlightColor: null,
      tileImage: null,
      version: 4,
      updatedAt: NOW,
    };
    const values = heroFormValues(hero);
    expect(values).toMatchObject({ line: '', eyebrow: '', version: 4 });
    // The picture's address stays out of the form: the API takes {id, alt}
    expect(values.desktopImage).toEqual({ id: IMAGE.id, alt: IMAGE.alt });
    // Step 29b: the empty tile picture is a box with nothing in it, and the highlight's color box
    // starts on the default, so the color picker has a color to show
    expect(values.tileImage).toEqual({ id: '', alt: '' });
    expect(values.highlightColor).toBe(STOREFRONT_HIGHLIGHT_DEFAULT_COLOR);
    // heroFormInput() turns the empty box into the null the contract wants (the resolver's step)
    const parsed = saveStorefrontHeroInputSchema.safeParse(heroFormInput(values));
    expect(parsed.success && parsed.data).toMatchObject({ tileImage: null, highlightColor: null });
  });

  // Step 29b: Classic shows no box for these, so the form must carry them, or a save from a
  // Classic shop would wipe what a Bento shop typed
  it("keeps a saved hero's highlight and tile picture through a save", () => {
    const hero: StorefrontHero = {
      id: '0199a3f0-0000-7000-8000-000000000302',
      layout: 'panel',
      href: '/c/honey',
      headline: 'Honey straight from the hive',
      line: null,
      eyebrow: null,
      buttonLabel: 'Shop now',
      desktopImage: IMAGE,
      phoneImage: IMAGE,
      ...STOREFRONT_HERO_DEFAULT_COLORS,
      headlineHighlight: 'straight from the hive',
      highlightColor: '#f2b35a',
      tileImage: IMAGE,
      version: 2,
      updatedAt: NOW,
    };
    const parsed = saveStorefrontHeroInputSchema.safeParse(heroFormInput(heroFormValues(hero)));
    expect(parsed.success && parsed.data).toMatchObject({
      headlineHighlight: 'straight from the hive',
      highlightColor: '#f2b35a',
      tileImage: { id: IMAGE.id, alt: IMAGE.alt },
    });
  });
});

// Step 33 (decision P4): a full picture is named once, by the headline box
describe('heroFormInput with a full picture', () => {
  const filled = {
    ...heroFormValues(null),
    headline: '10% cash-back this week',
    buttonLabel: 'Shop now',
    href: '/c/all',
    desktopImage: { id: IMAGE.id, alt: '' },
    phoneImage: { id: IMAGE.id, alt: 'typed before the switch' },
  };

  it('gives both pictures the headline as their alt text', () => {
    const input = heroFormInput({ ...filled, layout: 'picture' });
    expect(input.desktopImage.alt).toBe('10% cash-back this week');
    expect(input.phoneImage.alt).toBe('10% cash-back this week');
    expect(saveStorefrontHeroInputSchema.safeParse(input).success).toBe(true);
  });

  it('leaves the panel’s own alt texts alone', () => {
    const input = heroFormInput({ ...filled, layout: 'panel' });
    expect(input.desktopImage.alt).toBe('');
    expect(input.phoneImage.alt).toBe('typed before the switch');
  });
});

// Step 29b
describe('tileFormValues', () => {
  it('starts a new tile on the default colors with no picture', () => {
    const values = tileFormValues(null);
    expect(values).toMatchObject({ ...STOREFRONT_TILE_DEFAULT_COLORS, image: { id: '', alt: '' } });
    // Empty words are refused; the empty picture is not: it is optional
    const parsed = createStorefrontTileInputSchema.safeParse(
      tileFormInput({ ...values, href: '/c/honey', headline: 'Honey week' }),
    );
    expect(parsed.success && parsed.data).toMatchObject({ image: null, eyebrow: null });
  });

  // The version is not a box: the dialog sends the tile's own version with the update
  it("keeps a saved tile's words and picture", () => {
    const tile: StorefrontTile = {
      id: '0199a3f0-0000-7000-8000-000000000401',
      href: '/c/honey',
      eyebrow: 'This week',
      headline: 'Honey week',
      ...STOREFRONT_TILE_DEFAULT_COLORS,
      image: IMAGE,
      version: 3,
      updatedAt: NOW,
    };
    const values = tileFormValues(tile);
    expect(values).toMatchObject({ href: '/c/honey', eyebrow: 'This week' });
    expect(values.image).toEqual({ id: IMAGE.id, alt: IMAGE.alt });
  });
});

describe('spotlightFormValues', () => {
  it('puts no product and no word back as empty boxes', () => {
    expect(spotlightFormValues({ listing: null, eyebrow: null, version: 7 })).toEqual({
      version: 7,
      listingId: '',
      eyebrow: '',
    });
  });
});

describe('bannerFormValues', () => {
  it('has empty pictures for a new banner', () => {
    expect(bannerFormValues(null)).toEqual({
      href: '',
      desktopImage: { id: '', alt: '' },
      phoneImage: { id: '', alt: '' },
    });
  });
});

describe('homeRoom', () => {
  it('lets both kinds in while there is room', () => {
    expect(homeRoom([banner(1)], LIMITS)).toEqual({ banner: 'ok', collection: 'ok' });
  });

  it('stops one kind at its own limit', () => {
    expect(homeRoom([banner(1), banner(2)], LIMITS)).toEqual({
      banner: 'banners',
      collection: 'ok',
    });
    expect(homeRoom([collection(1), collection(2)], LIMITS)).toEqual({
      banner: 'ok',
      collection: 'collections',
    });
  });

  it('names the block limit first: it is the one to fix', () => {
    expect(homeRoom([banner(1), banner(2), collection(1)], LIMITS)).toEqual({
      banner: 'blocks',
      collection: 'blocks',
    });
  });
});
