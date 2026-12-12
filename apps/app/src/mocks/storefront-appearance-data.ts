import {
  canUseDesign,
  type CreateStorefrontBannerInput,
  type CreateStorefrontCollectionInput,
  type CreateStorefrontTileInput,
  type ErrorCode,
  type ShopDesignId,
  shopDesignIdOf,
  type MoveStorefrontHomeBlockInput,
  type PreviewStorefrontDesignInput,
  type SaveStorefrontDesignSettingsInput,
  type SaveStorefrontHeroInput,
  type SaveStorefrontPageInput,
  type SaveStorefrontSpotlightInput,
  type SetStorefrontDesignInput,
  SHOP_DESIGN_IDS,
  SHOP_DESIGN_PREVIEW_MINUTES,
  SHOP_DESIGN_PREVIEW_PARAM,
  SHOP_DESIGNS,
  SHOP_TEXT_PAGES,
  type ShopTextPageSlug,
  STOREFRONT_BANNERS_MAX,
  STOREFRONT_COLLECTIONS_MAX,
  STOREFRONT_HOME_BLOCKS_MAX,
  STOREFRONT_TILES_MAX,
  type StorefrontAppearance,
  type StorefrontBanner,
  type StorefrontCollection,
  type StorefrontCollectionSummary,
  type StorefrontDesignChoice,
  type StorefrontDesignPreviewLink,
  type StorefrontDesignSettings,
  storefrontDesignSettingsSchema,
  type StorefrontHero,
  type StorefrontHomeBlock,
  type StorefrontImage,
  type StorefrontPage,
  type StorefrontPageSummary,
  type StorefrontSection,
  type StorefrontSpotlight,
  type StorefrontTheme,
  type StorefrontTile,
  type UpdateStorefrontBannerInput,
  type UpdateStorefrontCollectionInput,
  type UpdateStorefrontThemeInput,
  type UpdateStorefrontTileInput,
} from '@omnivo/contracts';

import { MockProblem } from './mock';
import {
  isReady,
  notFound,
  notSetUp,
  now,
  shopLinkOf,
  shopUrl,
  showable,
  toSummary,
  viewOf,
} from './storefront-data';
import type {
  MockBanner,
  MockCollection,
  MockHero,
  MockHomeBlock,
  MockShop,
  MockTile,
} from './storefront-seed';
import { checkVersion, diff, record, type WorkspaceData } from './workspace-data';

// Step 26h: Shop appearance and the text pages, with the API's rules
// (apps/api/src/storefront/admin/appearance.service.ts, collections.service.ts, pages.service.ts,
// home-blocks.ts). What it keeps, and Rahman Fashion's look, are in storefront-seed.ts. A file of
// its own beside storefront-data.ts: the two halves of the menu change apart, like the API's
// services.

function requireShop(data: WorkspaceData): MockShop {
  const shop = data.storefront.shop;
  if (shop === null) throw notSetUp();
  return shop;
}

// A refusal for a full list: no box, it belongs to the "Add" button (home-blocks.ts full())
function full(code: ErrorCode): MockProblem {
  return new MockProblem(409, code);
}

// A picture that is not ready (or not this workspace's), on its own box
function imagesNotReady(fields: readonly string[]): MockProblem {
  const fieldErrors: Record<string, ErrorCode[]> = {};
  for (const field of fields) fieldErrors[field] = ['storefront_image_not_ready'];
  return new MockProblem(409, 'storefront_image_not_ready', fieldErrors);
}

// Both pictures ready; a picture the banner has already is not asked again
interface Pictures {
  desktopImage: StorefrontImage;
  phoneImage: StorefrontImage;
  // Step 29b: the hero's tile picture, which may be empty (a picture banner has none)
  tileImage?: StorefrontImage | null;
}

function checkImages(data: WorkspaceData, input: Pictures, before: Pictures | null): void {
  // A picture the row already has is fine whatever its job says now (the API's rule)
  const saved = new Set(
    before === null
      ? []
      : [before.desktopImage.id, before.phoneImage.id, before.tileImage?.id].filter(
          (id) => id !== undefined,
        ),
  );
  const missing = (['desktopImage', 'phoneImage', 'tileImage'] as const).filter((field) => {
    const image = input[field];
    return (
      image !== undefined && image !== null && !saved.has(image.id) && !isReady(data, image.id)
    );
  });
  if (missing.length > 0) throw imagesNotReady(missing);
}

// ---------------------------------------------------------------------------------------------
// The audit's views (the API's bannerSnapshot(), snapshot() and headings())

function bannerSnapshot(kind: 'hero' | 'image', banner: MockBanner | MockHero) {
  const hero = 'headline' in banner ? banner : null;
  return {
    kind,
    // Step 33, like the API's bannerSnapshot(): a picture banner is always the panel
    layout: hero?.layout ?? 'panel',
    href: banner.href,
    desktopImage: banner.desktopImage.id,
    desktopAlt: banner.desktopImage.alt,
    phoneImage: banner.phoneImage.id,
    phoneAlt: banner.phoneImage.alt,
    headline: hero?.headline ?? null,
    line: hero?.line ?? null,
    eyebrow: hero?.eyebrow ?? null,
    buttonLabel: hero?.buttonLabel ?? null,
    backgroundColor: hero?.backgroundColor ?? null,
    panelColor: hero?.panelColor ?? null,
    buttonColor: hero?.buttonColor ?? null,
    buttonTextColor: hero?.buttonTextColor ?? null,
    // Step 29b: the hero's tile picture and highlight (the API's bannerSnapshot names them too)
    tileImage: hero?.tileImage?.id ?? null,
    tileAlt: hero?.tileImage?.alt ?? null,
    headlineHighlight: hero?.headlineHighlight ?? null,
    highlightColor: hero?.highlightColor ?? null,
  };
}

// Step 29b: a tile's view, with the same names as the API's bannerSnapshot() of a tile row (its
// desktop and phone pictures are NULL there, so they say null here too)
function tileSnapshot(tile: MockTile) {
  return {
    kind: 'tile',
    href: tile.href,
    eyebrow: tile.eyebrow,
    headline: tile.headline,
    backgroundColor: tile.backgroundColor,
    textColor: tile.textColor,
    tileImage: tile.image?.id ?? null,
    tileAlt: tile.image?.alt ?? null,
  };
}

// Every field to null, the kind too, so a deleted hero reads as the hero
function gone(snapshot: Record<string, string | null>): Record<string, null> {
  return Object.fromEntries(Object.keys(snapshot).map((key) => [key, null]));
}

function collectionSnapshot(
  collection: { title: string; subtitle: string | null; icon: string | null },
  ids: string[],
) {
  return {
    title: collection.title,
    subtitle: collection.subtitle,
    icon: collection.icon,
    listings: ids.join(', '),
  };
}

function headings(sections: readonly StorefrontSection[] | undefined): string | null {
  return sections === undefined ? null : sections.map((section) => section.heading).join(', ');
}

// ---------------------------------------------------------------------------------------------
// Reads

function toTheme(data: WorkspaceData, shop: MockShop): StorefrontTheme {
  const { logoImageId, brandColor, accentColor } = data.storefront.theme;
  return {
    logo:
      logoImageId === null
        ? null
        : { id: logoImageId, url: viewOf(data, { id: logoImageId, alt: shop.name }).url },
    brandColor,
    accentColor,
    name: shop.name,
    version: shop.version,
    updatedAt: shop.updatedAt,
  };
}

function toBanner(data: WorkspaceData, banner: MockBanner): StorefrontBanner {
  return {
    ...banner,
    desktopImage: viewOf(data, banner.desktopImage),
    phoneImage: viewOf(data, banner.phoneImage),
  };
}

function toHero(data: WorkspaceData, hero: MockHero): StorefrontHero {
  return {
    ...hero,
    desktopImage: viewOf(data, hero.desktopImage),
    phoneImage: viewOf(data, hero.phoneImage),
    tileImage: hero.tileImage === null ? null : viewOf(data, hero.tileImage),
  };
}

// Step 29b: a tile, its picture as the page shows it
function toTile(data: WorkspaceData, tile: MockTile): StorefrontTile {
  return { ...tile, image: tile.image === null ? null : viewOf(data, tile.image) };
}

// The counts: every listing in it, and those the shop shows now (the launch checklist's
// "published": not a draft, its product and variant not archived)
function toCollectionSummary(
  data: WorkspaceData,
  collection: MockCollection,
): StorefrontCollectionSummary {
  const { listingIds, ...fields } = collection;
  const listings = data.storefront.listings.filter((listing) => listingIds.includes(listing.id));
  return {
    ...fields,
    listingCount: listings.length,
    publishedCount: listings.filter((listing) => showable(data, listing)).length,
  };
}

function toCollection(data: WorkspaceData, collection: MockCollection): StorefrontCollection {
  return {
    ...toCollectionSummary(data, collection),
    listings: collection.listingIds.flatMap((id) => {
      const listing = data.storefront.listings.find((item) => item.id === id);
      return listing === undefined ? [] : [toSummary(data, listing)];
    }),
  };
}

function blocksOf(data: WorkspaceData): StorefrontHomeBlock[] {
  return data.storefront.home.flatMap((block): StorefrontHomeBlock[] => {
    if (block.kind === 'banner') {
      const banner = data.storefront.banners.find((item) => item.id === block.id);
      return banner === undefined ? [] : [{ kind: 'banner', banner: toBanner(data, banner) }];
    }
    const collection = data.storefront.collections.find((item) => item.id === block.id);
    return collection === undefined
      ? []
      : [{ kind: 'collection', collection: toCollectionSummary(data, collection) }];
  });
}

export function appearanceOf(data: WorkspaceData): StorefrontAppearance {
  const shop = requireShop(data);
  const hero = data.storefront.hero;
  return {
    shopUrl: shopLinkOf(data, shop.subdomain),
    theme: toTheme(data, shop),
    hero: hero === null ? null : toHero(data, hero),
    blocks: blocksOf(data),
    // Step 29b: the tiles oldest first, the spotlight (a listing that is gone reads as none, like
    // the API's SET NULL), and the options of the shop's design, read through its schema
    tiles: data.storefront.tiles.map((tile) => toTile(data, tile)),
    spotlight: spotlightOf(data, shop),
    designSettings: designSettingsOf(data, shop),
  };
}

function spotlightOf(data: WorkspaceData, shop: MockShop): StorefrontAppearance['spotlight'] {
  const { listingId, eyebrow } = data.storefront.spotlight;
  const listing = data.storefront.listings.find((item) => item.id === listingId);
  return {
    listing: listing === undefined ? null : toSummary(data, listing),
    eyebrow,
    version: shop.version,
  };
}

function designSettingsOf(
  data: WorkspaceData,
  shop: MockShop,
): StorefrontAppearance['designSettings'] {
  const design = shopDesignIdOf(shop.design);
  const row = data.storefront.designSettings.get(design);
  return storefrontDesignSettingsSchema.parse({
    design,
    settings: row?.settings ?? {},
    version: row?.version ?? null,
    updatedAt: row?.updatedAt ?? null,
  });
}

// ---------------------------------------------------------------------------------------------
// The logo and the colors

export function updateTheme(
  data: WorkspaceData,
  tenantId: string,
  input: UpdateStorefrontThemeInput,
): StorefrontTheme {
  const shop = requireShop(data);
  // The settings row's version (decision 12): a save on Shop settings meanwhile is a conflict
  checkVersion(shop.version, input.version);
  const before = data.storefront.theme;
  if (
    input.logoImageId !== null &&
    input.logoImageId !== before.logoImageId &&
    !isReady(data, input.logoImageId)
  ) {
    throw imagesNotReady(['logoImageId']);
  }
  const after = {
    logoImageId: input.logoImageId,
    brandColor: input.brandColor,
    accentColor: input.accentColor,
  };
  data.storefront.theme = after;
  const updated: MockShop = { ...shop, version: shop.version + 1, updatedAt: now() };
  data.storefront.shop = updated;
  record(data, 'storefront.theme_updated', 'storefront', tenantId, diff({ ...before }, after));
  return toTheme(data, updated);
}

// ---------------------------------------------------------------------------------------------
// The hero

export function saveHero(data: WorkspaceData, input: SaveStorefrontHeroInput): StorefrontHero {
  requireShop(data);
  const before = data.storefront.hero;
  // version null = "no hero yet" (decision 13): a hero made or deleted in another tab meanwhile
  if ((before === null) !== (input.version === null)) {
    throw new MockProblem(409, 'version_conflict');
  }
  if (before !== null && input.version !== null) checkVersion(before.version, input.version);
  checkImages(data, input, before);
  const after: MockHero = {
    id: before?.id ?? crypto.randomUUID(),
    layout: input.layout,
    href: input.href,
    headline: input.headline,
    line: input.line,
    eyebrow: input.eyebrow,
    buttonLabel: input.buttonLabel,
    desktopImage: input.desktopImage,
    phoneImage: input.phoneImage,
    backgroundColor: input.backgroundColor,
    panelColor: input.panelColor,
    buttonColor: input.buttonColor,
    buttonTextColor: input.buttonTextColor,
    // Step 29b: the schema already dropped the color of a hero with no highlight
    headlineHighlight: input.headlineHighlight,
    highlightColor: input.highlightColor,
    tileImage: input.tileImage,
    version: before === null ? 1 : before.version + 1,
    updatedAt: now(),
  };
  data.storefront.hero = after;
  record(
    data,
    before === null ? 'storefront_banner.created' : 'storefront_banner.updated',
    'storefront_banner',
    after.id,
    diff(before === null ? {} : bannerSnapshot('hero', before), bannerSnapshot('hero', after)),
  );
  return toHero(data, after);
}

export function deleteHero(data: WorkspaceData, version: number): void {
  const before = data.storefront.hero;
  if (before === null) throw notFound();
  checkVersion(before.version, version);
  data.storefront.hero = null;
  const snapshot = bannerSnapshot('hero', before);
  record(
    data,
    'storefront_banner.deleted',
    'storefront_banner',
    before.id,
    diff(snapshot, gone(snapshot)),
  );
}

// ---------------------------------------------------------------------------------------------
// The home page's blocks

// Room for one more block (decision 6); the banners and the collections count apart too
function checkHomeRoom(data: WorkspaceData): void {
  if (data.storefront.home.length >= STOREFRONT_HOME_BLOCKS_MAX) {
    throw full('storefront_home_full');
  }
}

function dropBlock(data: WorkspaceData, block: MockHomeBlock): void {
  data.storefront.home = data.storefront.home.filter(
    (item) => item.kind !== block.kind || item.id !== block.id,
  );
}

// A swap with the block above or below, answered with the whole page. Already first or last: a
// no-op, like the API
export function moveBlock(
  data: WorkspaceData,
  input: MoveStorefrontHomeBlockInput,
): { blocks: StorefrontHomeBlock[] } {
  const order = [...data.storefront.home];
  const from = order.findIndex((block) => block.kind === input.kind && block.id === input.id);
  const block = order[from];
  if (block === undefined) throw notFound();
  const to = input.direction === 'up' ? from - 1 : from + 1;
  const neighbour = order[to];
  if (neighbour === undefined) return { blocks: blocksOf(data) };
  order[from] = neighbour;
  order[to] = block;
  data.storefront.home = order;
  record(
    data,
    'storefront.home_moved',
    input.kind === 'banner' ? 'storefront_banner' : 'storefront_collection',
    input.id,
    diff({ position: from + 1 }, { position: to + 1 }),
  );
  return { blocks: blocksOf(data) };
}

// ---------------------------------------------------------------------------------------------
// Picture banners

function findBanner(data: WorkspaceData, id: string): MockBanner {
  const found = data.storefront.banners.find((banner) => banner.id === id);
  if (!found) throw notFound();
  return found;
}

export function createBanner(
  data: WorkspaceData,
  input: CreateStorefrontBannerInput,
): StorefrontBanner {
  requireShop(data);
  if (data.storefront.banners.length >= STOREFRONT_BANNERS_MAX) {
    throw full('storefront_banners_full');
  }
  checkHomeRoom(data);
  checkImages(data, input, null);
  const banner: MockBanner = {
    id: crypto.randomUUID(),
    href: input.href,
    desktopImage: input.desktopImage,
    phoneImage: input.phoneImage,
    version: 1,
    updatedAt: now(),
  };
  data.storefront.banners.push(banner);
  // At the end of the page (decision 2: everything is on it)
  data.storefront.home.push({ kind: 'banner', id: banner.id });
  record(
    data,
    'storefront_banner.created',
    'storefront_banner',
    banner.id,
    diff({}, bannerSnapshot('image', banner)),
  );
  return toBanner(data, banner);
}

export function updateBanner(
  data: WorkspaceData,
  id: string,
  input: UpdateStorefrontBannerInput,
): StorefrontBanner {
  const before = findBanner(data, id);
  checkVersion(before.version, input.version);
  checkImages(data, input, before);
  const after: MockBanner = {
    ...before,
    href: input.href,
    desktopImage: input.desktopImage,
    phoneImage: input.phoneImage,
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.banners = data.storefront.banners.map((banner) =>
    banner.id === id ? after : banner,
  );
  record(
    data,
    'storefront_banner.updated',
    'storefront_banner',
    id,
    diff(bannerSnapshot('image', before), bannerSnapshot('image', after)),
  );
  return toBanner(data, after);
}

export function deleteBanner(data: WorkspaceData, id: string, version: number): void {
  const before = findBanner(data, id);
  checkVersion(before.version, version);
  data.storefront.banners = data.storefront.banners.filter((banner) => banner.id !== id);
  // Its block goes with it (the FK cascades), and the page closes the gap
  dropBlock(data, { kind: 'banner', id });
  const snapshot = bannerSnapshot('image', before);
  record(
    data,
    'storefront_banner.deleted',
    'storefront_banner',
    id,
    diff(snapshot, gone(snapshot)),
  );
}

// ---------------------------------------------------------------------------------------------
// Step 29b: tiles, the spotlight and the design's own options (the API's createTile(),
// updateTile(), deleteTile(), saveSpotlight() and StorefrontDesignSettingsService.save())

function findTile(data: WorkspaceData, id: string): MockTile {
  const found = data.storefront.tiles.find((tile) => tile.id === id);
  if (!found) throw notFound();
  return found;
}

// A tile's picture is optional: only a picture that is there and new is asked about, on its box
function checkTileImage(
  data: WorkspaceData,
  image: StorefrontImage | null,
  before: MockTile | null,
) {
  if (image === null || image.id === before?.image?.id) return;
  if (!isReady(data, image.id)) throw imagesNotReady(['image']);
}

// After the others, and not a home block: only the four of its own kind are counted
export function createTile(data: WorkspaceData, input: CreateStorefrontTileInput): StorefrontTile {
  requireShop(data);
  if (data.storefront.tiles.length >= STOREFRONT_TILES_MAX) throw full('storefront_tiles_full');
  checkTileImage(data, input.image, null);
  const tile: MockTile = {
    id: crypto.randomUUID(),
    href: input.href,
    eyebrow: input.eyebrow,
    headline: input.headline,
    backgroundColor: input.backgroundColor,
    textColor: input.textColor,
    image: input.image,
    version: 1,
    updatedAt: now(),
  };
  data.storefront.tiles.push(tile);
  record(
    data,
    'storefront_banner.created',
    'storefront_banner',
    tile.id,
    diff({}, tileSnapshot(tile)),
  );
  return toTile(data, tile);
}

export function updateTile(
  data: WorkspaceData,
  id: string,
  input: UpdateStorefrontTileInput,
): StorefrontTile {
  const before = findTile(data, id);
  checkVersion(before.version, input.version);
  checkTileImage(data, input.image, before);
  const after: MockTile = {
    ...before,
    href: input.href,
    eyebrow: input.eyebrow,
    headline: input.headline,
    backgroundColor: input.backgroundColor,
    textColor: input.textColor,
    image: input.image,
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.tiles = data.storefront.tiles.map((tile) => (tile.id === id ? after : tile));
  record(
    data,
    'storefront_banner.updated',
    'storefront_banner',
    id,
    diff(tileSnapshot(before), tileSnapshot(after)),
  );
  return toTile(data, after);
}

export function deleteTile(data: WorkspaceData, id: string, version: number): void {
  const before = findTile(data, id);
  checkVersion(before.version, version);
  data.storefront.tiles = data.storefront.tiles.filter((tile) => tile.id !== id);
  const snapshot = tileSnapshot(before);
  record(
    data,
    'storefront_banner.deleted',
    'storefront_banner',
    id,
    diff(snapshot, gone(snapshot)),
  );
}

// Two columns of the settings row, on its one version, like the logo and the colors. A listing of
// this workspace, drafts too; the saved one is not asked again
export function saveSpotlight(
  data: WorkspaceData,
  tenantId: string,
  input: SaveStorefrontSpotlightInput,
): StorefrontSpotlight {
  const shop = requireShop(data);
  checkVersion(shop.version, input.version);
  const before = data.storefront.spotlight;
  if (
    input.listingId !== null &&
    input.listingId !== before.listingId &&
    !data.storefront.listings.some((listing) => listing.id === input.listingId)
  ) {
    throw new MockProblem(409, 'storefront_listing_invalid', {
      listingId: ['storefront_listing_invalid'],
    });
  }
  const after = { listingId: input.listingId, eyebrow: input.eyebrow };
  data.storefront.spotlight = after;
  const updated: MockShop = { ...shop, version: shop.version + 1, updatedAt: now() };
  data.storefront.shop = updated;
  record(
    data,
    'storefront.spotlight_updated',
    'storefront',
    tenantId,
    diff(
      { spotlightListingId: before.listingId, spotlightEyebrow: before.eyebrow },
      { spotlightListingId: after.listingId, spotlightEyebrow: after.eyebrow },
    ),
  );
  return spotlightOf(data, updated);
}

// version null makes the row, a number changes it (the hero's rule). The settings arrive already
// in the design's shape: the contract's union checked them
export function saveDesignSettings(
  data: WorkspaceData,
  tenantId: string,
  input: SaveStorefrontDesignSettingsInput,
): StorefrontDesignSettings {
  requireShop(data);
  const before = data.storefront.designSettings.get(input.design);
  if ((before === undefined) !== (input.version === null)) {
    throw new MockProblem(409, 'version_conflict');
  }
  if (before !== undefined && input.version !== null) checkVersion(before.version, input.version);
  const after = {
    settings: input.settings,
    version: before === undefined ? 1 : before.version + 1,
    updatedAt: now(),
  };
  data.storefront.designSettings.set(input.design, after);
  const changed =
    before === undefined || JSON.stringify(before.settings) !== JSON.stringify(after.settings);
  record(data, 'storefront.design_settings_saved', 'storefront', tenantId, {
    design: { from: null, to: input.design },
    ...(changed && { settings: { from: null, to: 'changed' } }),
  });
  return storefrontDesignSettingsSchema.parse({ design: input.design, ...after });
}

// ---------------------------------------------------------------------------------------------
// Step 29e: the Design card (the API's StorefrontDesignService)

// The mock shop's own preview tokens (apps/shop/src/data/mock/design-preview.ts), so a link from
// `pnpm dev:mock` opens the mock shop in that design. The mock shop accepts no other token
const MOCK_PREVIEW_TOKENS: Record<ShopDesignId, string> = {
  classic: 'mock-preview-classic00',
  bento: 'mock-preview-bento0000',
};

// The same answer as the API's toChoice(): the designs the shop may pick, its own always among them
export function designChoiceOf(data: WorkspaceData): StorefrontDesignChoice {
  const shop = requireShop(data);
  const design = shopDesignIdOf(shop.design);
  const { brandColor, accentColor } = data.storefront.theme;
  return {
    design,
    designs: SHOP_DESIGN_IDS.filter(
      (id) => id === design || canUseDesign(id, data.storefront.designGrants),
    ),
    brandColor,
    accentColor,
    version: shop.version,
    updatedAt: shop.updatedAt,
  };
}

function designNotGranted(): MockProblem {
  return new MockProblem(403, 'storefront_design_not_granted');
}

export function setDesign(
  data: WorkspaceData,
  tenantId: string,
  input: SetStorefrontDesignInput,
): StorefrontDesignChoice {
  const shop = requireShop(data);
  // The version first, then the grant: the API's order (a revoke between the two is its race)
  checkVersion(shop.version, input.version);
  if (!canUseDesign(input.design, data.storefront.designGrants)) throw designNotGranted();
  const { brandColor, accentColor } = data.storefront.theme;
  // Decision F4: the design's own pair, or the shop's colors as they are
  const colors = input.useDesignColors
    ? SHOP_DESIGNS[input.design].colors
    : { brandColor, accentColor };
  const changes = diff(
    { design: shop.design, brandColor, accentColor },
    { design: input.design, ...colors },
  );
  // Nothing changes: no new version and no audit row, like the API
  if (Object.keys(changes).length === 0) return designChoiceOf(data);
  data.storefront.theme = { ...data.storefront.theme, ...colors };
  data.storefront.shop = {
    ...shop,
    design: input.design,
    version: shop.version + 1,
    updatedAt: now(),
  };
  record(data, 'storefront.design_changed', 'storefront', tenantId, changes);
  return designChoiceOf(data);
}

export function previewDesign(
  data: WorkspaceData,
  tenantId: string,
  input: PreviewStorefrontDesignInput,
): StorefrontDesignPreviewLink {
  const shop = requireShop(data);
  if (!canUseDesign(input.design, data.storefront.designGrants)) throw designNotGranted();
  record(data, 'storefront.design_previewed', 'storefront', tenantId, {
    design: { from: null, to: input.design },
  });
  const query = new URLSearchParams({
    [SHOP_DESIGN_PREVIEW_PARAM]: MOCK_PREVIEW_TOKENS[input.design],
  });
  return {
    url: shopUrl(shop.subdomain, `/?${query.toString()}`),
    expiresAt: new Date(Date.now() + SHOP_DESIGN_PREVIEW_MINUTES * 60_000).toISOString(),
  };
}

// ---------------------------------------------------------------------------------------------
// Collections

function findCollection(data: WorkspaceData, id: string): MockCollection {
  const found = data.storefront.collections.find((collection) => collection.id === id);
  if (!found) throw notFound();
  return found;
}

// Every id is a listing of this workspace, named on its own box (listingIds.3)
function checkListings(data: WorkspaceData, ids: readonly string[]): void {
  const fieldErrors: Record<string, ErrorCode[]> = {};
  ids.forEach((id, index) => {
    if (!data.storefront.listings.some((listing) => listing.id === id)) {
      fieldErrors[`listingIds.${String(index)}`] = ['storefront_listing_invalid'];
    }
  });
  if (Object.keys(fieldErrors).length > 0) {
    throw new MockProblem(409, 'storefront_listing_invalid', fieldErrors);
  }
}

export function collectionOf(data: WorkspaceData, id: string): StorefrontCollection {
  requireShop(data);
  return toCollection(data, findCollection(data, id));
}

export function createCollection(
  data: WorkspaceData,
  input: CreateStorefrontCollectionInput,
): StorefrontCollection {
  requireShop(data);
  if (data.storefront.collections.length >= STOREFRONT_COLLECTIONS_MAX) {
    throw full('storefront_collections_full');
  }
  checkHomeRoom(data);
  checkListings(data, input.listingIds);
  const collection: MockCollection = {
    id: crypto.randomUUID(),
    title: input.title.normalize('NFC'),
    subtitle: input.subtitle === null ? null : input.subtitle.normalize('NFC'),
    icon: input.icon,
    listingIds: [...input.listingIds],
    version: 1,
    updatedAt: now(),
  };
  data.storefront.collections.push(collection);
  data.storefront.home.push({ kind: 'collection', id: collection.id });
  record(
    data,
    'storefront_collection.created',
    'storefront_collection',
    collection.id,
    diff({}, collectionSnapshot(collection, collection.listingIds)),
  );
  return toCollection(data, collection);
}

export function updateCollection(
  data: WorkspaceData,
  id: string,
  input: UpdateStorefrontCollectionInput,
): StorefrontCollection {
  requireShop(data);
  const before = findCollection(data, id);
  checkVersion(before.version, input.version);
  checkListings(data, input.listingIds);
  const after: MockCollection = {
    ...before,
    title: input.title.normalize('NFC'),
    subtitle: input.subtitle === null ? null : input.subtitle.normalize('NFC'),
    icon: input.icon,
    listingIds: [...input.listingIds],
    // The listings are part of it: a form open on it should know they changed
    version: before.version + 1,
    updatedAt: now(),
  };
  data.storefront.collections = data.storefront.collections.map((collection) =>
    collection.id === id ? after : collection,
  );
  record(
    data,
    'storefront_collection.updated',
    'storefront_collection',
    id,
    diff(
      collectionSnapshot(before, before.listingIds),
      collectionSnapshot(after, after.listingIds),
    ),
  );
  return toCollection(data, after);
}

export function deleteCollection(data: WorkspaceData, id: string, version: number): void {
  const before = findCollection(data, id);
  checkVersion(before.version, version);
  data.storefront.collections = data.storefront.collections.filter((item) => item.id !== id);
  // Its block and its rows go with it; the listings stay
  dropBlock(data, { kind: 'collection', id });
  record(
    data,
    'storefront_collection.deleted',
    'storefront_collection',
    id,
    diff(collectionSnapshot(before, before.listingIds), {
      title: null,
      subtitle: null,
      icon: null,
      listings: null,
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// The text pages

function toPage(data: WorkspaceData, shop: MockShop, slug: ShopTextPageSlug): StorefrontPage {
  const page = data.storefront.pages.get(slug);
  return {
    slug,
    sections: page?.sections ?? [],
    shopUrl: shopLinkOf(data, shop.subdomain, `/pages/${slug}`),
    version: page?.version ?? null,
    updatedAt: page?.updatedAt ?? null,
  };
}

// Always the four, in the footer's order, written or not
export function pageList(data: WorkspaceData): { items: StorefrontPageSummary[] } {
  const shop = requireShop(data);
  return {
    items: SHOP_TEXT_PAGES.map((slug) => {
      const { sections, ...page } = toPage(data, shop, slug);
      return { ...page, sectionCount: sections.length };
    }),
  };
}

export function textPageOf(data: WorkspaceData, slug: ShopTextPageSlug): StorefrontPage {
  return toPage(data, requireShop(data), slug);
}

export function savePage(
  data: WorkspaceData,
  tenantId: string,
  slug: ShopTextPageSlug,
  input: SaveStorefrontPageInput,
): StorefrontPage {
  const shop = requireShop(data);
  const before = data.storefront.pages.get(slug);
  // As the hero: null = "not written yet"; a page written or deleted in another tab meanwhile
  if ((before === undefined) !== (input.version === null)) {
    throw new MockProblem(409, 'version_conflict');
  }
  if (before !== undefined && input.version !== null) checkVersion(before.version, input.version);
  data.storefront.pages.set(slug, {
    sections: input.sections,
    version: before === undefined ? 1 : before.version + 1,
    updatedAt: now(),
  });
  // Keyed by the slug and built by hand, like the API: a change of the text only keeps the headings
  record(data, 'storefront.page_saved', 'storefront', tenantId, {
    [slug]: { from: headings(before?.sections), to: headings(input.sections) },
  });
  return toPage(data, shop, slug);
}

export function deletePage(
  data: WorkspaceData,
  tenantId: string,
  slug: ShopTextPageSlug,
  version: number,
): void {
  const before = data.storefront.pages.get(slug);
  if (before === undefined) throw notFound();
  checkVersion(before.version, version);
  data.storefront.pages.delete(slug);
  record(data, 'storefront.page_deleted', 'storefront', tenantId, {
    [slug]: { from: headings(before.sections), to: null },
  });
}
