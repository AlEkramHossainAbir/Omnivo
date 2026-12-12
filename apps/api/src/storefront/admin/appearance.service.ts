import { Inject, Injectable } from '@nestjs/common';
import {
  type CreateStorefrontBannerInput,
  type CreateStorefrontTileInput,
  type ErrorCode,
  type MoveStorefrontHomeBlockInput,
  type SaveStorefrontHeroInput,
  type SaveStorefrontSpotlightInput,
  shopDesignIdOf,
  STOREFRONT_BANNERS_MAX,
  STOREFRONT_TILES_MAX,
  type StorefrontAppearance,
  type StorefrontBanner,
  type StorefrontHero,
  type StorefrontHomeBlock,
  type StorefrontImage,
  storefrontImageSchema,
  type StorefrontSpotlight,
  type StorefrontTheme,
  type StorefrontTile,
  type UpdateStorefrontBannerInput,
  type UpdateStorefrontThemeInput,
  type UpdateStorefrontTileInput,
} from '@omnivo/contracts';
import { storefrontBanners, storefrontSettings } from '@omnivo/db';
import { and, asc, count, eq, sql } from 'drizzle-orm';

import { audit, created, diff } from '../../common/audit/audit.js';
import { isForeignKeyViolation, isUniqueViolation } from '../../common/db/pg-errors.js';
import { AppError, notFound, versionConflict } from '../../common/http/app-error.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { bannerPictures, shopImage } from '../media.js';
import { shopAddressOf } from '../domains/own-domain.js';
import { shopUrl } from '../shop-url.js';
import { StorefrontCollectionsService } from './collections.service.js';
import { StorefrontDesignSettingsService } from './design-settings.service.js';
import {
  appendHomeBlock,
  checkHomeRoom,
  full,
  homeBlockRefs,
  homeBlocksOf,
  lockHome,
  writeHomeBlocks,
} from './home-blocks.js';
import { StorefrontImagesService } from './images.service.js';
import { StorefrontListingsService } from './listings.service.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

type BannerRow = typeof storefrontBanners.$inferSelect;
type SettingsRow = typeof storefrontSettings.$inferSelect;

// A picture that is not ready (or not this workspace's), on its own box. One error per picture
function imagesNotReady(fields: readonly string[]): AppError {
  const fieldErrors: Record<string, ErrorCode[]> = {};
  for (const field of fields) fieldErrors[field] = ['storefront_image_not_ready'];
  return new AppError(409, 'storefront_image_not_ready', 'A picture is not ready yet.', {
    fieldErrors,
  });
}

// Step 29b: a spotlight listing that is not this workspace's (or was deleted a moment ago), on the
// product box
function spotlightInvalid(): AppError {
  return new AppError(
    409,
    'storefront_listing_invalid',
    'Pick a product from the shop’s catalog.',
    {
      fieldErrors: { listingId: ['storefront_listing_invalid'] },
    },
  );
}

// A picture of a form, by the box it belongs to. null = the box is empty (the hero's tile picture
// and a tile's picture are optional)
type PictureField = readonly [field: string, image: StorefrontImage | null];

// The audit's view of a banner: its link and its pictures (the id and the alt text, so a new
// picture and a corrected alt both show). The hero adds its words and colors. Step 29b: the
// pictures are NULL on a tile, and the audit then says null, as for any empty field
function bannerSnapshot(row: BannerRow) {
  return {
    kind: row.kind,
    // Step 33: so a switch between the two layouts shows in the audit log's diff
    layout: row.layout,
    href: row.href,
    desktopImage: row.desktopImage?.id ?? null,
    desktopAlt: row.desktopImage?.alt ?? null,
    phoneImage: row.phoneImage?.id ?? null,
    phoneAlt: row.phoneImage?.alt ?? null,
    headline: row.headline,
    line: row.line,
    eyebrow: row.eyebrow,
    buttonLabel: row.buttonLabel,
    backgroundColor: row.backgroundColor,
    panelColor: row.panelColor,
    buttonColor: row.buttonColor,
    buttonTextColor: row.buttonTextColor,
    // Step 29b: a tile's words color, and the tile picture and highlight a hero or a tile may have
    textColor: row.textColor,
    tileImage: row.tileImage?.id ?? null,
    tileAlt: row.tileImage?.alt ?? null,
    headlineHighlight: row.headlineHighlight,
    highlightColor: row.highlightColor,
  };
}

// Step 26h: the Appearance page (decision 2). The logo and the two colors live on the settings
// row; the hero and the picture banners are rows of storefront_banners (kind hero / image); the
// collections have their own service. The home page's order is shared (home-blocks.ts).
// Step 29b: the tiles are banners too (kind tile), the spotlight is two columns of the settings
// row, and a design's own options have their own service.
@Injectable()
export class StorefrontAppearanceService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    private readonly settings: StorefrontSettingsService,
    private readonly images: StorefrontImagesService,
    private readonly collections: StorefrontCollectionsService,
    private readonly listings: StorefrontListingsService,
    private readonly designSettings: StorefrontDesignSettingsService,
  ) {}

  get(): Promise<StorefrontAppearance> {
    return this.withTenant(async (tx) => {
      const shop = await this.requireShop(tx);
      const [hero] = await tx
        .select()
        .from(storefrontBanners)
        .where(
          and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.kind, 'hero')),
        );
      return {
        shopUrl: shopUrl(this.config.storefront, await shopAddressOf(tx, shop.subdomain)),
        theme: this.toTheme(shop),
        hero: hero === undefined ? null : this.toHero(hero),
        blocks: await this.blocks(tx),
        // Step 29b: read for every shop, whatever its design. The page decides what to show
        // (designHas), so the answer never changes shape with the design
        tiles: (await this.tileRows(tx)).map((row) => this.toTile(row)),
        spotlight: await this.spotlightOf(tx, shop),
        designSettings: await this.designSettings.of(tx, shopDesignIdOf(shop.design)),
      };
    });
  }

  async updateTheme(input: UpdateStorefrontThemeInput): Promise<StorefrontTheme> {
    try {
      return await this.withTenant(async (tx) => {
        const before = await this.settings.find(tx, true);
        if (before === null) throw notSetUp();
        if (before.version !== input.version) throw versionConflict();
        // Only a new logo is asked: the saved one was ready when it was saved, and its files never
        // change
        if (input.logoImageId !== null && input.logoImageId !== before.logoImageId) {
          const ready = await this.images.readyIds(tx, [input.logoImageId]);
          if (!ready.has(input.logoImageId)) throw imagesNotReady(['logoImageId']);
        }
        const [after] = await tx
          .update(storefrontSettings)
          .set({
            logoImageId: input.logoImageId,
            brandColor: input.brandColor,
            accentColor: input.accentColor,
            // The settings row's one version (decision 12): Shop settings and this card cannot
            // overwrite each other unseen
            version: sql`${storefrontSettings.version} + 1`,
            updatedBy: currentPrincipal().userId,
          })
          .where(eq(storefrontSettings.tenantId, getTenantId()))
          .returning();
        if (!after) throw notSetUp();
        const view = (row: SettingsRow) => ({
          logoImageId: row.logoImageId,
          brandColor: row.brandColor,
          accentColor: row.accentColor,
        });
        await audit(tx, {
          action: 'storefront.theme_updated',
          entityType: 'storefront',
          entityId: after.tenantId,
          changes: diff(view(before), view(after)),
        });
        return this.toTheme(after);
      });
    } catch (error) {
      // The FK (26h.2) behind the check above: a photo of another workspace never gets this far,
      // so this is a race with nothing today (photos are never deleted yet). Said on the box anyway
      if (isForeignKeyViolation(error, 'storefront_settings_logo_fk')) {
        throw imagesNotReady(['logoImageId']);
      }
      throw error;
    }
  }

  // version null makes the hero, a number changes it (decision 13)
  async saveHero(input: SaveStorefrontHeroInput): Promise<StorefrontHero> {
    try {
      return await this.withTenant(async (tx) => {
        await this.requireShop(tx);
        const before = await this.findHero(tx);
        // No hero and a version: another tab deleted it. A hero and no version: another tab made
        // one. Either way this form shows something that is not there any more
        if ((before === null) !== (input.version === null)) throw versionConflict();
        if (before !== null && before.version !== input.version) throw versionConflict();
        await this.checkImages(
          tx,
          [
            ['desktopImage', input.desktopImage],
            ['phoneImage', input.phoneImage],
            ['tileImage', input.tileImage],
          ],
          before,
        );
        const columns = {
          // Step 33. The contract's type goes into Drizzle's enum here, so a layout the contract has
          // and the table does not stops this line from type checking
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
          // Step 29b: the contract made sure the highlight is in the headline and that its color
          // comes with it (NULL without it), as the table's kind check wants
          headlineHighlight: input.headlineHighlight,
          highlightColor: input.highlightColor,
          tileImage: input.tileImage,
          updatedBy: currentPrincipal().userId,
        };
        const [after] =
          before === null
            ? await tx
                .insert(storefrontBanners)
                .values({ tenantId: getTenantId(), kind: 'hero', ...columns })
                .returning()
            : await tx
                .update(storefrontBanners)
                .set({ ...columns, version: sql`${storefrontBanners.version} + 1` })
                .where(
                  and(
                    eq(storefrontBanners.tenantId, getTenantId()),
                    eq(storefrontBanners.id, before.id),
                  ),
                )
                .returning();
        if (!after) throw new Error('Hero save returned no row');
        await audit(tx, {
          action: before === null ? 'storefront_banner.created' : 'storefront_banner.updated',
          entityType: 'storefront_banner',
          entityId: after.id,
          changes:
            before === null
              ? created(bannerSnapshot(after))
              : diff(bannerSnapshot(before), bannerSnapshot(after)),
        });
        return this.toHero(after);
      });
    } catch (error) {
      // Two first saves at once: both saw no hero, and the one-hero index stopped the second
      if (isUniqueViolation(error, 'storefront_banners_hero_idx')) throw versionConflict();
      throw error;
    }
  }

  deleteHero(version: number): Promise<void> {
    return this.withTenant(async (tx) => {
      const before = await this.findHero(tx);
      if (before === null) throw notFound('Hero');
      if (before.version !== version) throw versionConflict();
      await this.deleteBannerRow(tx, before);
    });
  }

  createBanner(input: CreateStorefrontBannerInput): Promise<StorefrontBanner> {
    return this.withTenant(async (tx) => {
      await lockHome(tx);
      await this.requireShop(tx);
      const [counted] = await tx
        .select({ total: count() })
        .from(storefrontBanners)
        .where(
          and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.kind, 'image')),
        );
      if ((counted?.total ?? 0) >= STOREFRONT_BANNERS_MAX) {
        throw full('storefront_banners_full', 'The shop has 6 picture banners. Remove one first.');
      }
      await checkHomeRoom(tx);
      await this.checkImages(
        tx,
        [
          ['desktopImage', input.desktopImage],
          ['phoneImage', input.phoneImage],
        ],
        null,
      );
      const [row] = await tx
        .insert(storefrontBanners)
        .values({
          tenantId: getTenantId(),
          kind: 'image',
          href: input.href,
          desktopImage: input.desktopImage,
          phoneImage: input.phoneImage,
          updatedBy: currentPrincipal().userId,
        })
        .returning();
      if (!row) throw new Error('Banner insert returned no row');
      await appendHomeBlock(tx, { bannerId: row.id, collectionId: null });
      await audit(tx, {
        action: 'storefront_banner.created',
        entityType: 'storefront_banner',
        entityId: row.id,
        changes: created(bannerSnapshot(row)),
      });
      return this.toBanner(row);
    });
  }

  updateBanner(id: string, input: UpdateStorefrontBannerInput): Promise<StorefrontBanner> {
    return this.withTenant(async (tx) => {
      const before = await this.findBanner(tx, id);
      if (before.version !== input.version) throw versionConflict();
      await this.checkImages(
        tx,
        [
          ['desktopImage', input.desktopImage],
          ['phoneImage', input.phoneImage],
        ],
        before,
      );
      const [after] = await tx
        .update(storefrontBanners)
        .set({
          href: input.href,
          desktopImage: input.desktopImage,
          phoneImage: input.phoneImage,
          version: sql`${storefrontBanners.version} + 1`,
          updatedBy: currentPrincipal().userId,
        })
        .where(and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.id, id)))
        .returning();
      if (!after) throw notFound('Banner');
      await audit(tx, {
        action: 'storefront_banner.updated',
        entityType: 'storefront_banner',
        entityId: id,
        changes: diff(bannerSnapshot(before), bannerSnapshot(after)),
      });
      return this.toBanner(after);
    });
  }

  deleteBanner(id: string, version: number): Promise<void> {
    return this.withTenant(async (tx) => {
      await lockHome(tx);
      const before = await this.findBanner(tx, id);
      if (before.version !== version) throw versionConflict();
      await this.deleteBannerRow(tx, before);
      // Its block went with it (the FK cascades); the gap closes, as after a collection's delete
      await writeHomeBlocks(tx, await homeBlockRefs(tx));
    });
  }

  // Step 29b (tiles): a new tile goes after the others. Not a home block, so no place on the page
  // and no room to check there: only the four of its own kind. lockHome, because it is the look's
  // one lock: two adds at once for the fourth place wait for each other, and then count again
  createTile(input: CreateStorefrontTileInput): Promise<StorefrontTile> {
    return this.withTenant(async (tx) => {
      await lockHome(tx);
      await this.requireShop(tx);
      if ((await this.tileRows(tx)).length >= STOREFRONT_TILES_MAX) {
        throw full('storefront_tiles_full', 'The shop has 4 tiles. Remove one first.');
      }
      await this.checkImages(tx, [['image', input.image]], null);
      const [row] = await tx
        .insert(storefrontBanners)
        .values({ tenantId: getTenantId(), kind: 'tile', ...this.tileColumns(input) })
        .returning();
      if (!row) throw new Error('Tile insert returned no row');
      await audit(tx, {
        action: 'storefront_banner.created',
        entityType: 'storefront_banner',
        entityId: row.id,
        changes: created(bannerSnapshot(row)),
      });
      return this.toTile(row);
    });
  }

  updateTile(id: string, input: UpdateStorefrontTileInput): Promise<StorefrontTile> {
    return this.withTenant(async (tx) => {
      const before = await this.findTile(tx, id);
      if (before.version !== input.version) throw versionConflict();
      await this.checkImages(tx, [['image', input.image]], before);
      const [after] = await tx
        .update(storefrontBanners)
        .set({ ...this.tileColumns(input), version: sql`${storefrontBanners.version} + 1` })
        .where(and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.id, id)))
        .returning();
      if (!after) throw notFound('Tile');
      await audit(tx, {
        action: 'storefront_banner.updated',
        entityType: 'storefront_banner',
        entityId: id,
        changes: diff(bannerSnapshot(before), bannerSnapshot(after)),
      });
      return this.toTile(after);
    });
  }

  deleteTile(id: string, version: number): Promise<void> {
    return this.withTenant(async (tx) => {
      await lockHome(tx);
      const before = await this.findTile(tx, id);
      if (before.version !== version) throw versionConflict();
      await this.deleteBannerRow(tx, before);
    });
  }

  // Step 29b (spotlight): two columns of the settings row, saved on its version (decision 12's
  // one version), like the logo and the colors
  async saveSpotlight(input: SaveStorefrontSpotlightInput): Promise<StorefrontSpotlight> {
    try {
      return await this.withTenant(async (tx) => {
        const before = await this.settings.find(tx, true);
        if (before === null) throw notSetUp();
        if (before.version !== input.version) throw versionConflict();
        // A listing of this workspace, drafts too: the card says the shop shows it once it is
        // published. The saved one is not asked again: had it been deleted, the FK's SET NULL
        // would have emptied the column, and then it is "new" here
        if (input.listingId !== null && input.listingId !== before.spotlightListingId) {
          const found = await this.listings.summaries(tx, [input.listingId]);
          if (!found.has(input.listingId)) throw spotlightInvalid();
        }
        const [after] = await tx
          .update(storefrontSettings)
          .set({
            spotlightListingId: input.listingId,
            spotlightEyebrow: input.eyebrow,
            version: sql`${storefrontSettings.version} + 1`,
            updatedBy: currentPrincipal().userId,
          })
          .where(eq(storefrontSettings.tenantId, getTenantId()))
          .returning();
        if (!after) throw notSetUp();
        const view = (row: SettingsRow) => ({
          spotlightListingId: row.spotlightListingId,
          spotlightEyebrow: row.spotlightEyebrow,
        });
        await audit(tx, {
          action: 'storefront.spotlight_updated',
          entityType: 'storefront',
          entityId: after.tenantId,
          changes: diff(view(before), view(after)),
        });
        return this.spotlightOf(tx, after);
      });
    } catch (error) {
      // The FK (migration 0102) behind the check above: the listing was deleted between the two
      if (isForeignKeyViolation(error, 'storefront_settings_spotlight_fk')) {
        throw spotlightInvalid();
      }
      throw error;
    }
  }

  // Decision 14: a swap with the block above or below, answered with the whole page
  moveBlock(input: MoveStorefrontHomeBlockInput): Promise<{ blocks: StorefrontHomeBlock[] }> {
    return this.withTenant(async (tx) => {
      await lockHome(tx);
      const refs = await homeBlockRefs(tx);
      const from = refs.findIndex((ref) =>
        input.kind === 'banner' ? ref.bannerId === input.id : ref.collectionId === input.id,
      );
      const block = refs[from];
      if (block === undefined) throw notFound(input.kind === 'banner' ? 'Banner' : 'Collection');
      const to = input.direction === 'up' ? from - 1 : from + 1;
      const neighbour = refs[to];
      // Already first or last: the button is disabled there, and a second click is a no-op
      if (neighbour === undefined) return { blocks: await this.blocks(tx) };
      const order = [...refs];
      order[from] = neighbour;
      order[to] = block;
      await writeHomeBlocks(tx, order);
      // The block's own entity, so the log's link opens what moved; the page's order is the shop's
      await audit(tx, {
        action: 'storefront.home_moved',
        entityType: input.kind === 'banner' ? 'storefront_banner' : 'storefront_collection',
        entityId: input.id,
        changes: diff({ position: from + 1 }, { position: to + 1 }),
      });
      return { blocks: await this.blocks(tx) };
    });
  }

  private async requireShop(tx: Transaction): Promise<SettingsRow> {
    const shop = await this.settings.find(tx, false);
    if (shop === null) throw notSetUp();
    return shop;
  }

  private async findHero(tx: Transaction): Promise<BannerRow | null> {
    const [row] = await tx
      .select()
      .from(storefrontBanners)
      .where(and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.kind, 'hero')))
      .for('update');
    return row ?? null;
  }

  // Step 29b: a tile, locked. A hero or a picture banner through these routes is "not found", and
  // a tile through the banners' routes too (findBanner asks for kind image)
  private async findTile(tx: Transaction, id: string): Promise<BannerRow> {
    const [row] = await tx
      .select()
      .from(storefrontBanners)
      .where(
        and(
          eq(storefrontBanners.tenantId, getTenantId()),
          eq(storefrontBanners.id, id),
          eq(storefrontBanners.kind, 'tile'),
        ),
      )
      .for('update');
    if (!row) throw notFound('Tile');
    return row;
  }

  // The shop's tiles in the order a design draws them: oldest first, as the public answer
  // (public-storefront.service.ts, 29b.3), so "the first two" means the same here and in the shop
  private tileRows(tx: Transaction): Promise<BannerRow[]> {
    return tx
      .select()
      .from(storefrontBanners)
      .where(and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.kind, 'tile')))
      .orderBy(asc(storefrontBanners.createdAt), asc(storefrontBanners.id));
  }

  // A tile's columns from its form. The hero's other columns stay NULL, as the kind check wants
  private tileColumns(input: CreateStorefrontTileInput) {
    return {
      href: input.href,
      eyebrow: input.eyebrow,
      headline: input.headline,
      backgroundColor: input.backgroundColor,
      textColor: input.textColor,
      tileImage: input.image,
      updatedBy: currentPrincipal().userId,
    };
  }

  // The spotlight as the card shows it. A listing deleted since is already NULL (the FK)
  private async spotlightOf(tx: Transaction, shop: SettingsRow): Promise<StorefrontSpotlight> {
    const id = shop.spotlightListingId;
    const listing = id === null ? undefined : (await this.listings.summaries(tx, [id])).get(id);
    return { listing: listing ?? null, eyebrow: shop.spotlightEyebrow, version: shop.version };
  }

  // A picture banner. The hero has its own routes: through these it is "not found"
  private async findBanner(tx: Transaction, id: string): Promise<BannerRow> {
    const [row] = await tx
      .select()
      .from(storefrontBanners)
      .where(
        and(
          eq(storefrontBanners.tenantId, getTenantId()),
          eq(storefrontBanners.id, id),
          eq(storefrontBanners.kind, 'image'),
        ),
      )
      .for('update');
    if (!row) throw notFound('Banner');
    return row;
  }

  private async deleteBannerRow(tx: Transaction, before: BannerRow): Promise<void> {
    await tx
      .delete(storefrontBanners)
      .where(
        and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.id, before.id)),
      );
    const snapshot = bannerSnapshot(before);
    await audit(tx, {
      action: 'storefront_banner.deleted',
      entityType: 'storefront_banner',
      entityId: before.id,
      // Every field to null, the kind too ("kind: hero → none"), so a deleted hero reads as the hero
      changes: diff(snapshot, Object.fromEntries(Object.keys(snapshot).map((key) => [key, null]))),
    });
  }

  // Every picture of the form is this workspace's and ready. A picture the banner has already is
  // not asked again (the listings' rule, listings.service.ts checkImages). Step 29b: a list of
  // boxes, because a hero now has three pictures and a tile one, and a box may be empty (null).
  // The saved ones are any of the row's three: a picture moved from one box to another is still
  // one this banner was allowed to have
  private async checkImages(
    tx: Transaction,
    fields: readonly PictureField[],
    before: BannerRow | null,
  ): Promise<void> {
    const saved = new Set(
      [before?.desktopImage, before?.phoneImage, before?.tileImage].flatMap((image) =>
        image === null || image === undefined ? [] : [image.id],
      ),
    );
    const filled = fields.flatMap(([field, image]) =>
      image === null || saved.has(image.id) ? [] : [{ field, id: image.id }],
    );
    const ready = await this.images.readyIds(
      tx,
      filled.map((box) => box.id),
    );
    const missing = filled.filter((box) => !ready.has(box.id)).map((box) => box.field);
    if (missing.length > 0) throw imagesNotReady(missing);
  }

  // The page's blocks: the picture banners and the collections, in the page's order
  private async blocks(tx: Transaction): Promise<StorefrontHomeBlock[]> {
    const rows = await tx
      .select()
      .from(storefrontBanners)
      .where(
        and(eq(storefrontBanners.tenantId, getTenantId()), eq(storefrontBanners.kind, 'image')),
      );
    const banners = new Map(rows.map((row) => [row.id, this.toBanner(row)]));
    return homeBlocksOf(await homeBlockRefs(tx), banners, await this.collections.summaries(tx));
  }

  private toTheme(row: SettingsRow): StorefrontTheme {
    return {
      logo:
        row.logoImageId === null
          ? null
          : {
              id: row.logoImageId,
              url: shopImage(
                this.config.storefront.mediaUrl,
                { id: row.logoImageId, alt: row.name },
                'small',
              ).url,
            },
      brandColor: row.brandColor,
      accentColor: row.accentColor,
      name: row.name,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // The pictures are jsonb that the database checks only to be objects; their shape is checked
  // here, as the shop's side does (public-storefront.service.ts image())
  private picture(value: StorefrontImage) {
    return this.images.view(storefrontImageSchema.parse(value));
  }

  // Step 29b: only for heroes and image banners, which have both pictures
  // (storefront_banners_images_check). A row without them is a bug worth an error, like toHero's
  private toBanner(row: BannerRow): StorefrontBanner {
    const pictures = bannerPictures(row);
    if (pictures === null) throw new Error(`Banner ${row.id} is missing its pictures`);
    return {
      id: row.id,
      href: row.href,
      desktopImage: this.picture(pictures.desktopImage),
      phoneImage: this.picture(pictures.phoneImage),
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // A hero row has its words and colors (storefront_banners_kind_check); the guard tells
  // TypeScript, and a row that broke it would be a bug worth an error, not a hero shown half
  private toHero(row: BannerRow): StorefrontHero {
    const { headline, buttonLabel, backgroundColor, panelColor, buttonColor, buttonTextColor } =
      row;
    if (
      headline === null ||
      buttonLabel === null ||
      backgroundColor === null ||
      panelColor === null ||
      buttonColor === null ||
      buttonTextColor === null
    ) {
      throw new Error(`Hero ${row.id} is missing its words or colors`);
    }
    return {
      ...this.toBanner(row),
      layout: row.layout,
      headline,
      line: row.line,
      eyebrow: row.eyebrow,
      buttonLabel,
      backgroundColor,
      panelColor,
      buttonColor,
      buttonTextColor,
      headlineHighlight: row.headlineHighlight,
      highlightColor: row.highlightColor,
      tileImage: row.tileImage === null ? null : this.picture(row.tileImage),
    };
  }

  // Step 29b: a tile row has its headline and its two colors (storefront_banners_kind_check). The
  // guard tells TypeScript; a row that broke it would be a bug worth an error, like toHero's
  private toTile(row: BannerRow): StorefrontTile {
    const { headline, backgroundColor, textColor } = row;
    if (headline === null || backgroundColor === null || textColor === null) {
      throw new Error(`Tile ${row.id} is missing its words or colors`);
    }
    return {
      id: row.id,
      href: row.href,
      eyebrow: row.eyebrow,
      headline,
      backgroundColor,
      textColor,
      image: row.tileImage === null ? null : this.picture(row.tileImage),
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
