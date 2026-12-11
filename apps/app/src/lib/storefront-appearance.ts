import { zodResolver } from '@hookform/resolvers/zod';
import {
  contractErrorMap,
  type CreateStorefrontTileInput,
  createStorefrontTileInputSchema,
  routes,
  type SaveStorefrontHeroInput,
  saveStorefrontHeroInputSchema,
  STOREFRONT_HERO_DEFAULT_COLORS,
  STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
  STOREFRONT_TILE_DEFAULT_COLORS,
  type StorefrontBanner,
  type StorefrontBannerFormValues,
  type StorefrontCollection,
  type StorefrontHero,
  type StorefrontHeroFormValues,
  type StorefrontHomeBlock,
  type StorefrontPage,
  type StorefrontPageFormValues,
  type StorefrontAppearance,
  type StorefrontSpotlight,
  type StorefrontSpotlightFormValues,
  type StorefrontTheme,
  type StorefrontThemeFormValues,
  type StorefrontTile,
  type StorefrontTileFormValues,
} from '@omnivo/contracts';
import { keepPreviousData, queryOptions, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { Resolver } from 'react-hook-form';

import { call } from './api';
import { useTenantId } from './workspace';

// Step 26h: the reads and the form values of Shop appearance, a collection, and the text pages.
// Its own file, like storefront.ts: only these pages load it. The keys start with
// ['storefront', tenantId] like the rest of the menu, so useStorefrontRefresh() reads them again
// after any save (a collection's count on the Appearance page changes when a listing is published).

// ---------------------------------------------------------------------------------------------
// Reads

// The page's read in the cache, changed in place after a save so the page does not wait for a
// second read; useStorefrontRefresh() still reads the menu again in the background. Step 29b: here,
// not in the page, because the design cards and the tile dialog (lazy chunks of their own) use it too
export function useAppearanceCache(): (
  change: (current: StorefrontAppearance) => StorefrontAppearance,
) => void {
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  return useCallback(
    (change) => {
      queryClient.setQueryData(storefrontAppearanceQuery(tenantId).queryKey, (current) =>
        current === undefined ? current : change(current),
      );
    },
    [queryClient, tenantId],
  );
}

export function storefrontAppearanceQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'appearance'],
    queryFn: () => call(routes.storefrontAppearance.getAppearance),
  });
}

export function storefrontCollectionQuery(tenantId: string, id: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'collection', id],
    queryFn: () => call(routes.storefrontAppearance.getCollection, { params: { id } }),
  });
}

export function storefrontPagesQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'pages'],
    queryFn: async () => (await call(routes.storefrontAppearance.listPages)).items,
  });
}

export function storefrontPageQuery(tenantId: string, slug: StorefrontPage['slug']) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'page', slug],
    queryFn: () => call(routes.storefrontAppearance.getPage, { params: { slug } }),
  });
}

// The product pickers (a collection's "Product to add", a link to a product): the catalog's own
// list, drafts too, 20 at a time, A to Z. The search also matches the slug (26g), which is how a
// saved "/p/<slug>" link finds its listing's name again
export function storefrontListingSearchQuery(tenantId: string, search: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'listing-search', search],
    queryFn: async () =>
      (
        await call(routes.storefront.listListings, {
          query: { limit: 20, sort: 'name', ...(search !== '' && { search }) },
        })
      ).items,
    // A new search keeps the old matches on screen until its answer comes: no flash of "Nothing"
    placeholderData: keepPreviousData,
  });
}

// The two product cards of the colors' preview: the shop's own listings that are in the shop,
// the last changed first. Two rows, so it costs nothing next to the page's own read
export function storefrontPreviewListingsQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['storefront', tenantId, 'preview-listings'],
    queryFn: async () =>
      (
        await call(routes.storefront.listListings, {
          query: { limit: 2, status: 'published', sort: '-updated' },
        })
      ).items,
  });
}

// ---------------------------------------------------------------------------------------------
// Form values

export function themeFormValues(theme: StorefrontTheme): StorefrontThemeFormValues {
  return {
    version: theme.version,
    logoImageId: theme.logo?.id ?? null,
    brandColor: theme.brandColor,
    accentColor: theme.accentColor,
  };
}

// A picture box before anything is uploaded. The id stays '' until the upload has one; the schema
// then refuses it (an id is a uuid), and the box says "Upload a picture" (PictureField)
const NO_PICTURE = { id: '', alt: '' };

// Step 29b: a picture box that may stay empty (the hero's tile picture, a tile's picture). The box
// registers its alt text input on `<picture>.alt`, which needs an object to write into, so the form
// keeps NO_PICTURE while the box is empty, as a required picture does. The contract wants null for
// "no picture": the form's resolver turns an empty box into null before the schema reads it. An
// alt text typed with no picture is dropped with the box
function pictureOrNull(
  picture: { id: string; alt: string } | null | undefined,
): { id: string; alt: string } | null {
  return picture === undefined || picture === null || picture.id === '' ? null : picture;
}

// A new hero starts from the Figma hero's colors (they pass both checks) and empty words.
// version null = "there is no hero yet" (decision 13)
export function heroFormValues(hero: StorefrontHero | null): StorefrontHeroFormValues {
  if (hero === null) {
    return {
      version: null,
      // Step 33: set even though the schema has a default, so useWatch never reads it undefined
      layout: 'panel',
      href: '',
      headline: '',
      line: '',
      eyebrow: '',
      buttonLabel: '',
      desktopImage: NO_PICTURE,
      phoneImage: NO_PICTURE,
      ...STOREFRONT_HERO_DEFAULT_COLORS,
      headlineHighlight: '',
      // Step 29b: the highlight's box starts with a color that keeps 3:1 on the default panel, so
      // typing the words is enough. With no words the schema saves no color
      highlightColor: STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
      tileImage: NO_PICTURE,
    };
  }
  return {
    version: hero.version,
    layout: hero.layout,
    href: hero.href,
    headline: hero.headline,
    // The API keeps "no line" as null; the box shows it empty, and '' goes back as null
    line: hero.line ?? '',
    eyebrow: hero.eyebrow ?? '',
    buttonLabel: hero.buttonLabel,
    desktopImage: { id: hero.desktopImage.id, alt: hero.desktopImage.alt },
    phoneImage: { id: hero.phoneImage.id, alt: hero.phoneImage.alt },
    backgroundColor: hero.backgroundColor,
    panelColor: hero.panelColor,
    buttonColor: hero.buttonColor,
    buttonTextColor: hero.buttonTextColor,
    // Step 29b: what only a tile layout shows goes back with every save, so a shop whose design
    // has no box for it (Classic) never wipes it
    headlineHighlight: hero.headlineHighlight ?? '',
    highlightColor: hero.highlightColor ?? STOREFRONT_HIGHLIGHT_DEFAULT_COLOR,
    tileImage:
      hero.tileImage === null ? NO_PICTURE : { id: hero.tileImage.id, alt: hero.tileImage.alt },
  };
}

// What the hero's schema reads: the form's values with an empty tile picture as null. Step 33: a
// full picture has one name, the headline box ("What the banner says"); the pictures' alt boxes
// are hidden then, so both alt texts take it (decision P4). Done here, in the resolver, so what it
// outputs (and onSubmit sends) already has them. The headline is at most 60 letters and an alt
// text 200, so the copy never fails on length
export function heroFormInput(values: StorefrontHeroFormValues): StorefrontHeroFormValues {
  const input = { ...values, tileImage: pictureOrNull(values.tileImage) };
  if (values.layout !== 'picture') return input;
  return {
    ...input,
    desktopImage: { ...values.desktopImage, alt: values.headline },
    phoneImage: { ...values.phoneImage, alt: values.headline },
  };
}

const resolveHero = zodResolver(saveStorefrontHeroInputSchema, { error: contractErrorMap });

// The hero form's resolver: zod's, after heroFormInput. A wrapper, not a second schema: the
// contract stays the one place that checks a hero, and its errors keep their paths
// (tileImage.alt), so they land on the boxes as before
export const heroResolver: Resolver<StorefrontHeroFormValues, unknown, SaveStorefrontHeroInput> = (
  values,
  context,
  options,
) => resolveHero(heroFormInput(values), context, options);

// Step 29b (tiles): a new tile starts from honey on cream (8.4:1) and empty words
export function tileFormValues(tile: StorefrontTile | null): StorefrontTileFormValues {
  if (tile === null) {
    return {
      href: '',
      eyebrow: '',
      headline: '',
      ...STOREFRONT_TILE_DEFAULT_COLORS,
      image: NO_PICTURE,
    };
  }
  return {
    href: tile.href,
    eyebrow: tile.eyebrow ?? '',
    headline: tile.headline,
    backgroundColor: tile.backgroundColor,
    textColor: tile.textColor,
    image: tile.image === null ? NO_PICTURE : { id: tile.image.id, alt: tile.image.alt },
  };
}

export function tileFormInput(values: StorefrontTileFormValues): StorefrontTileFormValues {
  return { ...values, image: pictureOrNull(values.image) };
}

const resolveTile = zodResolver(createStorefrontTileInputSchema, { error: contractErrorMap });

// The create schema for both: an edit adds the tile's version to the body, like a picture banner
export const tileResolver: Resolver<
  StorefrontTileFormValues,
  unknown,
  CreateStorefrontTileInput
> = (values, context, options) => resolveTile(tileFormInput(values), context, options);

// Step 29b (spotlight): the product box's "None" is '', the word's empty box is the design's own
export function spotlightFormValues(spotlight: StorefrontSpotlight): StorefrontSpotlightFormValues {
  return {
    version: spotlight.version,
    listingId: spotlight.listing?.id ?? '',
    eyebrow: spotlight.eyebrow ?? '',
  };
}

export function bannerFormValues(banner: StorefrontBanner | null): StorefrontBannerFormValues {
  if (banner === null) return { href: '', desktopImage: NO_PICTURE, phoneImage: NO_PICTURE };
  return {
    href: banner.href,
    desktopImage: { id: banner.desktopImage.id, alt: banner.desktopImage.alt },
    phoneImage: { id: banner.phoneImage.id, alt: banner.phoneImage.alt },
  };
}

// The collection's form: the update schema's fields. A new one has no version; the create route
// never reads it (the page leaves it out), and 1 passes the update schema's check meanwhile
export interface CollectionFormValues {
  version: number;
  title: string;
  // Step 29b: '' = none, as the schema reads it; kept even where the design shows no box for it
  subtitle: string;
  icon: 'fire' | null;
  listingIds: string[];
}

export function collectionFormValues(
  collection: StorefrontCollection | null,
): CollectionFormValues {
  if (collection === null) {
    return { version: 1, title: '', subtitle: '', icon: null, listingIds: [] };
  }
  return {
    version: collection.version,
    title: collection.title,
    subtitle: collection.subtitle ?? '',
    icon: collection.icon,
    listingIds: collection.listings.map((listing) => listing.id),
  };
}

export function pageFormValues(page: StorefrontPage): StorefrontPageFormValues {
  return { version: page.version, sections: page.sections };
}

// ---------------------------------------------------------------------------------------------
// The home page's blocks

// What a block is called in labels ("Move Hot & Trending Right Now up"). A banner has no title:
// it is named by the words of its computer picture (26h.5 decision 35)
export function homeBlockKey(block: StorefrontHomeBlock): string {
  return block.kind === 'banner'
    ? `banner-${block.banner.id}`
    : `collection-${block.collection.id}`;
}

export function homeBlockId(block: StorefrontHomeBlock): string {
  return block.kind === 'banner' ? block.banner.id : block.collection.id;
}

// Whether "Add picture banner" and "Add collection" can add one more (decision 6). The API
// checks again under its lock; the page only says why a button is disabled
export function homeRoom(
  blocks: readonly StorefrontHomeBlock[],
  limits: { banners: number; collections: number; blocks: number },
): { banner: 'ok' | 'banners' | 'blocks'; collection: 'ok' | 'collections' | 'blocks' } {
  const banners = blocks.filter((block) => block.kind === 'banner').length;
  const collections = blocks.length - banners;
  const full = blocks.length >= limits.blocks;
  return {
    banner: full ? 'blocks' : banners >= limits.banners ? 'banners' : 'ok',
    collection: full ? 'blocks' : collections >= limits.collections ? 'collections' : 'ok',
  };
}
