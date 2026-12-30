import { Inject, Injectable } from '@nestjs/common';
import {
  type ChatProvider,
  countryName,
  DEFAULT_SETTINGS,
  designHas,
  listingQueryFromParams,
  renderSections,
  sectionsSummary,
  SHOP_GALLERY_MAX,
  SHOP_SITEMAP_MAX,
  SHOP_TEXT_PAGES,
  SHOP_TILES_MAX,
  shopCategorySchema,
  shopDeliverySlotSchema,
  shopDeliveryZoneSchema,
  shopDesignOf,
  type PublicHomeParams,
  type PublicListingParams,
  type PublicShop,
  type ShopCartQuote,
  type ShopCartQuoteRequest,
  type ShopCategory,
  type ShopCheckoutSettings,
  type ShopCodCheck,
  type ShopCollection,
  type ShopDeliverySlot,
  type ShopDesignPreview,
  type HeroBanner,
  type ShopHome,
  type ShopHomeBlock,
  type ShopImage,
  type ShopListing,
  type ShopListingLookup,
  type ShopListingLookupRequest,
  type ShopListingPage,
  type ShopOnlineChannel,
  type ShopPaymentMethod,
  type ShopProductPage,
  type ShopSitemap,
  type ShopTextPage,
  type ShopTextPageSlug,
  type ShopTile,
  type StorefrontImage,
  storefrontImageSchema,
  openSlots,
  slotChoicesOf,
} from '@omnivo/contracts';
import {
  chatChannels,
  storefrontBanners,
  storefrontCategories,
  storefrontCollectionItems,
  storefrontCollections,
  storefrontDesignSettings,
  storefrontHomeBlocks,
  storefrontPages,
  storefrontSettings,
  tenantSettings,
} from '@omnivo/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { notFound } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { CONFIG } from '../infra/tokens.js';
import {
  idIn,
  listingOf,
  listingPage,
  type ListingRow,
  listingWith,
  packOf,
  optionsFor,
  selectListings,
  siblingsOf,
  sitemapListings,
} from './listing-sql.js';
import { quotedCoupon } from './coupon-sql.js';
import { previewInvalid } from './design-previews.js';
import { bannerPictures, shopIconKey, shopImage, type StorefrontImageSize } from './media.js';
import { onlineReady } from './online-ready.js';
import { quoteCart, type QuotedListing } from './quote.js';
import { ShopDb, type ShopScope, storefrontNotFound } from './shop-db.js';
import type { ShopVisit } from './shop-visit.decorator.js';
import { slotTaken } from './slots.js';

type BannerRow = typeof storefrontBanners.$inferSelect;

// A collection row on the home page shows at most this many cards. The row scrolls a page at a
// time; more than this is a category page, and the tenant links to one with a banner
const COLLECTION_MAX = 24;
// "Related Products" (shopProductPageSchema.related.max(12))
const RELATED_MAX = 12;
// The cart's ids are uuids. Anything else is a listing that cannot exist, and must not reach a
// ::uuid cast (a 500)
const uuidSchema = z.uuid();
// Step 45: where a customer writes to the shop's bot. A new provider does not compile without one
const CHAT_URLS: Record<ChatProvider, (username: string) => string> = {
  telegram: (username) => `https://t.me/${username}`,
};

// Step 26f: the eight answers of /public/v1. Every one runs inside ShopDb.read, as omnivo_public in
// the shop's workspace, and answers in the contract's shapes (storefront.ts), so the shop's pages
// are the same whether their data comes from the mock or from here.
// The contract's longest SEO title
const SEO_TITLE_MAX = 120;

// Step 46: "Pond's Bright Beauty (India)". Two products of one name have two pages, and search
// engines show one of two pages with the same title. The country is in the shop's own language; the
// settings are read only for a product that has one
async function defaultTitle(tx: Transaction, shop: ShopScope, row: ListingRow): Promise<string> {
  if (row.origin_country === null) return row.name.slice(0, SEO_TITLE_MAX);
  const [settings] = await tx
    .select({ language: storefrontSettings.language })
    .from(storefrontSettings)
    .where(eq(storefrontSettings.tenantId, shop.tenantId));
  const country = ` (${countryName(row.origin_country, settings?.language ?? 'en')})`;
  return `${row.name.slice(0, SEO_TITLE_MAX - country.length)}${country}`;
}

@Injectable()
export class PublicStorefrontService {
  private readonly mediaUrl: string;

  constructor(
    private readonly shopDb: ShopDb,
    @Inject(CONFIG) config: Config,
  ) {
    this.mediaUrl = config.storefront.mediaUrl;
  }

  shop(visit: ShopVisit): Promise<PublicShop> {
    return this.shopDb.read(visit, async (tx, shop) => {
      const [settings] = await tx
        .select()
        .from(storefrontSettings)
        .where(eq(storefrontSettings.tenantId, shop.tenantId));
      if (settings === undefined) throw storefrontNotFound();
      const [workspace] = await tx
        .select({ timezone: tenantSettings.timezone })
        .from(tenantSettings)
        .where(eq(tenantSettings.tenantId, shop.tenantId));
      // Step 26h: the pages the tenant has written, so the footer links only those
      const written = await tx
        .select({ slug: storefrontPages.slug })
        .from(storefrontPages)
        .where(eq(storefrontPages.tenantId, shop.tenantId));
      const slugs = new Set(written.map((page) => page.slug));
      // Step 29a: an id this code does not know (written by a newer version, then rolled back) is
      // Classic here, so it never reaches the shop. The shop's own parse is the second net.
      // Step 29e: ShopDb works that out, and puts the previewed design in its place during a
      // preview, so the page, its design settings and the language switch all follow it
      const designId = shop.design;
      // Step 29b: the options of the design the shop draws now. A shop keeps a row per design it
      // has set up, so going back to Classic and later to Bento finds its Bento settings again
      const [designRow] = await tx
        .select({ settings: storefrontDesignSettings.settings })
        .from(storefrontDesignSettings)
        .where(
          and(
            eq(storefrontDesignSettings.tenantId, shop.tenantId),
            eq(storefrontDesignSettings.design, designId),
          ),
        );
      // Step 45: the bots the shop links to. The role reads these columns only, and the table's own
      // policy (migration 0135) leaves out a bot that is not ticked, disconnected or dead
      const bots = await tx
        .select({ provider: chatChannels.provider, username: chatChannels.username })
        .from(chatChannels)
        .where(eq(chatChannels.tenantId, shop.tenantId))
        .orderBy(asc(chatChannels.provider));
      return {
        name: settings.name,
        // The logo's alt text is the shop's name: it is what the logo says
        logo:
          settings.logoImageId === null
            ? null
            : shopImage(this.mediaUrl, { id: settings.logoImageId, alt: settings.name }, 'small'),
        // Shop favicons: the logo's icon. A logo older than the icons gets its file when the worker
        // starts (logo-icons.ts). The shop never links this address: its /favicon.png reads the
        // file and sends it from the shop's own host, or sends the mark while there is none
        icon:
          settings.logoImageId === null
            ? null
            : `${this.mediaUrl}/${shopIconKey(settings.logoImageId)}`,
        language: settings.language,
        theme: { brand: settings.brandColor, accent: settings.accentColor },
        hotline: settings.hotline,
        // A workspace has its settings row from its first day; the default is only for TypeScript
        timeZone: workspace?.timezone ?? DEFAULT_SETTINGS.timezone,
        address: settings.address,
        // Step 36b: the shop decides on which page it shows (decision R2: the main language only)
        seoDescription: settings.seoDescription,
        social: {
          facebook: settings.facebookUrl,
          instagram: settings.instagramUrl,
          x: settings.xUrl,
          linkedin: settings.linkedinUrl,
        },
        // In the footer's order (SHOP_TEXT_PAGES), not the table's: rows come back in any order
        pages: SHOP_TEXT_PAGES.filter((slug) => slugs.has(slug)),
        // No row (a shop that never saved them, every Classic shop) is the design's defaults.
        // shopDesignOf parses the row with the design's schema and its .catch, so a shape an older
        // or a newer version wrote is the defaults too, never a failed answer for every page
        design: shopDesignOf(designId, designRow?.settings ?? {}),
        // Step 29d.3: only when the design draws the button (decision E2's rule): a shop that
        // turned it on under Bento and went back to Classic keeps the setting, and Classic never
        // reads a language cookie
        languageSwitch: settings.secondLanguageOn && designHas(designId, 'language_switch'),
        // Step 29e: the shop draws the preview bar and keeps the page out of every cache
        preview: shop.preview !== null,
        // Step 29f: the active own domain. On the subdomain, the shop's server answers 301 to it
        // (G5); on the domain itself, it is the shop's own name
        ownDomain: shop.ownDomain,
        // Step 35a: the owner's switch (decision A3)
        accounts: settings.accountsOn,
        // Step 45: whole addresses, so the shop needs to know no app's address rule
        chats: bots.map((bot) => ({
          provider: bot.provider,
          url: CHAT_URLS[bot.provider](bot.username),
        })),
      };
    });
  }

  // Step 29e (11.2): the shop's server asks this once, when a preview link is opened, and sets its
  // cookie to end when the token does. ShopDb.read does the whole check (the token, the shop the
  // host names, the two being the same shop); a token that opens nothing never gets here
  // (shop_preview_invalid). A visit without a token is not a preview, so it is the same 404
  openPreview(visit: ShopVisit): Promise<ShopDesignPreview> {
    return this.shopDb.read(visit, (_tx, shop) => {
      if (shop.preview === null) throw previewInvalid();
      return Promise.resolve({
        design: shop.design,
        expiresAt: shop.preview.expiresAt.toISOString(),
      });
    });
  }

  categories(visit: ShopVisit): Promise<ShopCategory[]> {
    return this.shopDb.read(visit, (tx, shop) => categoriesOf(tx, shop));
  }

  listings(visit: ShopVisit, params: PublicListingParams): Promise<ShopListingPage> {
    return this.shopDb.read(visit, async (tx, shop) =>
      listingPage(
        tx,
        shop,
        listingQueryFromParams(params),
        await categoriesOf(tx, shop),
        this.mediaUrl,
      ),
    );
  }

  // Step 29b.4: `params.group` ('product') groups the grid, the collections and the spotlight, for
  // a design with variant_chips. Without it the answer is the one from before 29b.4
  home(visit: ShopVisit, params: PublicHomeParams): Promise<ShopHome> {
    const group = params.group === 'product';
    return this.shopDb.read(visit, async (tx, shop) => {
      const banners = await tx
        .select()
        .from(storefrontBanners)
        .where(eq(storefrontBanners.tenantId, shop.tenantId))
        // Step 29b: a tile has no place in the home blocks, so the order it was added in is its
        // order (oldest first). The id breaks a tie, so the answer never changes between two calls
        .orderBy(asc(storefrontBanners.createdAt), asc(storefrontBanners.id));
      const hero = banners.find((banner) => banner.kind === 'hero');

      // Decision 18: the grid is the first page of /c/all, so "Load More" under it continues
      // exactly where it stops
      const featured = await listingPage(
        tx,
        shop,
        listingQueryFromParams({ group: params.group }),
        await categoriesOf(tx, shop),
        this.mediaUrl,
      );

      return {
        // The 26f.3 decision: no hero is a home page without one, never an error
        hero: hero === undefined ? null : this.heroOf(hero),
        featured: featured.items,
        hasMoreFeatured: featured.nextCursor !== null,
        featuredCursor: featured.nextCursor,
        blocks: await this.blocks(tx, shop, banners, group),
        // Step 29b: never in `blocks` above (which takes only image banners), so Classic's list is
        // the same with or without tiles. A broken row is left out before the cap, so it never
        // takes the place of a good tile
        tiles: banners
          .flatMap((banner) => {
            const tile = banner.kind === 'tile' ? this.tileOf(banner) : null;
            return tile === null ? [] : [tile];
          })
          .slice(0, SHOP_TILES_MAX),
        spotlight: await this.spotlight(tx, shop, group),
      };
    });
  }

  product(visit: ShopVisit, slug: string): Promise<ShopProductPage> {
    return this.shopDb.read(visit, async (tx, shop) => {
      const [row] = await selectListings(tx, shop, sql`WHERE shown.slug = ${slug}`);
      if (row === undefined) throw notFound('Product');
      // Step 29b.4: always, with no query: the page is one product, and its chips are links to the
      // other sizes' own pages (decision 2). A design without chips ignores them. Related cards
      // stay plain: they are other products, and the row draws no chips
      const siblings = await siblingsOf(tx, shop, [row.product_id]);
      const related = await selectListings(
        tx,
        shop,
        sql`WHERE shown.offered AND shown.category_id = ${row.category_id}::uuid AND shown.id <> ${row.id}::uuid
            ORDER BY shown.published_at DESC, shown.id DESC
            LIMIT ${RELATED_MAX}`,
      );
      return {
        product: {
          // The gallery's photos, large; the database keeps at most four (SHOP_GALLERY_MAX)
          ...listingWith(
            row,
            shop,
            row.images.slice(0, SHOP_GALLERY_MAX).map((image) => this.image(image, 'large')),
          ),
          options: optionsFor(row, siblings.get(row.product_id), shop),
          sku: row.sku === null || row.sku === '' ? null : row.sku,
          unitName: row.pack_unit_name ?? row.base_unit_name,
          pack: packOf(row),
          descriptionHtml: renderSections(row.description_sections),
          // Decision 14: the API decides, so the shop never does. The name is cut to the
          // contract's 120 characters; the tenant's own SEO title is already that short (0063)
          seo: {
            title: row.seo_title ?? (await defaultTitle(tx, shop, row)),
            description: row.seo_description ?? sectionsSummary(row.description_sections),
          },
        },
        related: related.map((listing) => listingOf(listing, shop, this.mediaUrl)),
      };
    });
  }

  quote(visit: ShopVisit, request: ShopCartQuoteRequest): Promise<ShopCartQuote> {
    return this.shopDb.read(visit, async (tx, shop) => {
      const listings = await quotedListings(tx, shop, request.lines, this.mediaUrl);
      // Step 27c: the coupon the code names, with its uses now. No lock: a quote promises nothing,
      // and placing the order judges the code again under the coupon's lock
      return quoteCart(
        request,
        listings,
        await checkoutSettingsOf(tx, shop),
        await quotedCoupon(tx, shop, request.couponCode),
      );
    });
  }

  // Step 29d.4: the saved items page (wishlist). The same shown listings as every card (published,
  // the shop's prices and stock now), so a draft or a deleted listing is simply not found and the
  // page drops its id. Plain cards: the page draws no size chips. The answer keeps the order asked
  // (the device's order, newest saved first), never the database's
  lookup(visit: ShopVisit, request: ShopListingLookupRequest): Promise<ShopListingLookup> {
    return this.shopDb.read(visit, async (tx, shop) => {
      // Any id that is not a uuid can't be a listing, and must not reach a ::uuid cast (a 500)
      const ids = request.ids.filter((id) => uuidSchema.safeParse(id).success);
      const rows = await selectListings(tx, shop, sql`WHERE ${idIn(sql`shown.id`, ids)}`);
      const byId = new Map(rows.map((row) => [row.id, row]));
      return {
        items: ids.flatMap((id) => {
          const row = byId.get(id);
          return row === undefined ? [] : [listingOf(row, shop, this.mediaUrl)];
        }),
      };
    });
  }

  // Step 29d.3: the rules plus the slots a shopper may still pick, which only this answer needs:
  // the quote and the payment routes read the rules alone, so they never count orders
  checkoutSettings(visit: ShopVisit): Promise<ShopCheckoutSettings> {
    return this.shopDb.read(visit, async (tx, shop) => {
      const rules = await checkoutSettingsOf(tx, shop);
      const { deliverySlots, slotDays, timeZone } = rules;
      const open = openSlots(deliverySlots, slotDays, timeZone, shop.now);
      const first = open[0];
      const last = open.at(-1);
      // Counted only when some slot is open and one of them has a limit: a shop with no capacity
      // set never runs the count, and Classic (no slots at all) runs nothing
      const counted =
        first !== undefined && last !== undefined && open.some((o) => o.slot.capacity !== null);
      const taken = counted
        ? await slotTaken(tx, first.date, last.date)
        : new Map<string, number>();
      // Field by field: the rules hold more than a shopper's page needs (slots, time zone, step
      // 34a's check)
      return {
        zones: rules.zones,
        paymentMethods: rules.paymentMethods,
        freeDeliveryFrom: rules.freeDeliveryFrom,
        minimumOrder: rules.minimumOrder,
        onlineChannels: rules.onlineChannels,
        slots: slotChoicesOf(open, taken),
      };
    });
  }

  textPage(visit: ShopVisit, slug: ShopTextPageSlug): Promise<ShopTextPage> {
    return this.shopDb.read(visit, async (tx, shop) => {
      const [page] = await tx
        .select({ sections: storefrontPages.sections, updatedAt: storefrontPages.updatedAt })
        .from(storefrontPages)
        .where(and(eq(storefrontPages.tenantId, shop.tenantId), eq(storefrontPages.slug, slug)));
      // A page the tenant has not written is not there (the shop's "page not found")
      if (page === undefined) throw notFound('Page');
      return {
        slug,
        html: renderSections(page.sections),
        updatedAt: page.updatedAt.toISOString(),
      };
    });
  }

  // Step 36: the shop's /sitemap.xml. Through ShopDb.read like every public read, so it runs as
  // omnivo_public inside this shop's workspace and a host can never list another shop's products.
  // The feature, never the design's id, decides the grouping ("Features, not ids")
  sitemap(visit: ShopVisit): Promise<ShopSitemap> {
    return this.shopDb.read(visit, async (tx, shop) => ({
      listings: await sitemapListings(
        tx,
        shop,
        designHas(shop.design, 'variant_chips'),
        SHOP_SITEMAP_MAX,
      ),
    }));
  }

  // Step 29b (spotlight): the listing the tenant picked, if the shop shows it now. It is read
  // through `shown` like every card, so a draft, an archived product or a listing with no price is
  // null (the design draws its own fallback), and so is another workspace's listing (the FK refuses
  // it anyway). Out of stock still shows: the listing is in the shop, and its card says so
  // Step 29b.4: with chips when grouped, like every other card on that home page
  private async spotlight(
    tx: Transaction,
    shop: ShopScope,
    group: boolean,
  ): Promise<ShopHome['spotlight']> {
    const [settings] = await tx
      .select({
        listingId: storefrontSettings.spotlightListingId,
        eyebrow: storefrontSettings.spotlightEyebrow,
      })
      .from(storefrontSettings)
      .where(eq(storefrontSettings.tenantId, shop.tenantId));
    // The row is there (ShopDb found the shop by it); `?.` is only for TypeScript
    const listingId = settings?.listingId ?? null;
    if (listingId === null) return null;
    const [row] = await selectListings(
      tx,
      shop,
      sql`WHERE shown.offered AND shown.id = ${listingId}::uuid`,
    );
    if (row === undefined) return null;
    // Only the first photo, but large: the spotlight is drawn big (Bento: a tile two rows high),
    // and a 480px card photo would look soft there. One photo keeps the home answer light
    const [first] = row.images;
    const listing = listingWith(row, shop, first === undefined ? [] : [this.image(first, 'large')]);
    if (!group) return { eyebrow: settings?.eyebrow ?? null, listing };
    const siblings = await siblingsOf(tx, shop, [row.product_id]);
    return {
      eyebrow: settings?.eyebrow ?? null,
      listing: { ...listing, options: optionsFor(row, siblings.get(row.product_id), shop) },
    };
  }

  // The banners and collections under the grid, in the tenant's order (shopHomeSchema.blocks)
  private async blocks(
    tx: Transaction,
    shop: ShopScope,
    banners: BannerRow[],
    group: boolean,
  ): Promise<ShopHomeBlock[]> {
    const blocks = await tx
      .select()
      .from(storefrontHomeBlocks)
      .where(eq(storefrontHomeBlocks.tenantId, shop.tenantId))
      .orderBy(asc(storefrontHomeBlocks.position));
    const collections = await this.collections(tx, shop, group);
    const bannerById = new Map(banners.map((banner) => [banner.id, banner]));

    return blocks.flatMap((block): ShopHomeBlock[] => {
      if (block.bannerId !== null) {
        const banner = bannerById.get(block.bannerId);
        // Decision 21: the hero has its own place at the top. A hero put in the blocks as well
        // (the database cannot refuse it) is left out here, so it never shows twice
        if (banner?.kind !== 'image') return [];
        // Step 29b: an image banner has both pictures (storefront_banners_images_check). A row
        // that broke it is left out, like a hero missing its words: the page still draws
        const pictures = bannerPictures(banner);
        if (pictures === null) return [];
        return [
          {
            id: banner.id,
            kind: 'image',
            href: banner.href,
            desktopImage: this.image(pictures.desktopImage, 'wide'),
            phoneImage: this.image(pictures.phoneImage, 'large'),
          },
        ];
      }
      const collection =
        block.collectionId === null ? undefined : collections.get(block.collectionId);
      // A row whose listings are all hidden now (unpublished, archived, no price) is left out:
      // a collection has at least one card (shopCollectionSchema)
      return collection === undefined ? [] : [{ kind: 'collection', collection }];
    });
  }

  // Every collection with the cards it shows now, in its order. A listing the shop does not show
  // is simply not in `shown`, so the join leaves it out of its row (0064's comment).
  // Step 29b.4, grouped: the tenant's picks stay the faces (a collection is the tenant's choice,
  // never re-ranked), a second pick of a product already in the row is dropped (its size is one of
  // the first card's chips), and every card gets its chips
  private async collections(
    tx: Transaction,
    shop: ShopScope,
    group: boolean,
  ): Promise<Map<string, ShopCollection>> {
    const heads = await tx
      .select()
      .from(storefrontCollections)
      .where(eq(storefrontCollections.tenantId, shop.tenantId));
    const items = await tx
      .select({
        collectionId: storefrontCollectionItems.collectionId,
        listingId: storefrontCollectionItems.listingId,
      })
      .from(storefrontCollectionItems)
      .where(eq(storefrontCollectionItems.tenantId, shop.tenantId))
      .orderBy(
        asc(storefrontCollectionItems.collectionId),
        asc(storefrontCollectionItems.position),
      );
    const ids = [...new Set(items.map((item) => item.listingId))];
    const rows = await selectListings(
      tx,
      shop,
      sql`WHERE shown.offered AND ${idIn(sql`shown.id`, ids)}`,
    );
    const rowById = new Map(rows.map((row) => [row.id, row]));
    // One sibling query for every row of the home page, and none when not grouped
    const siblings = group
      ? await siblingsOf(
          tx,
          shop,
          rows.map((row) => row.product_id),
        )
      : null;

    const result = new Map<string, ShopCollection>();
    for (const head of heads) {
      // Per row: the same product may be the face of two different rows
      const products = new Set<string>();
      const listings = items
        .filter((item) => item.collectionId === head.id)
        .flatMap((item): ShopListing[] => {
          const row = rowById.get(item.listingId);
          if (row === undefined) return [];
          const card = listingOf(row, shop, this.mediaUrl);
          if (!group) return [card];
          if (products.has(row.product_id)) return [];
          products.add(row.product_id);
          return [{ ...card, options: optionsFor(row, siblings?.get(row.product_id), shop) }];
        })
        // After the drop, so a dropped second size never takes one of the 24 places
        .slice(0, COLLECTION_MAX);
      if (listings.length > 0) {
        // Step 29b: the subtitle goes to every design; only one with collection_subtitles draws it
        result.set(head.id, {
          id: head.id,
          title: head.title,
          subtitle: head.subtitle,
          icon: head.icon,
          listings,
        });
      }
    }
    return result;
  }

  // The hero's words, colours and pictures are there whenever kind is 'hero'
  // (storefront_banners_kind_check and _images_check); the checks below are what lets TypeScript
  // know it. A row that breaks them shows no hero
  private heroOf(banner: BannerRow): HeroBanner | null {
    const { headline, buttonLabel, backgroundColor, panelColor, buttonColor, buttonTextColor } =
      banner;
    const pictures = bannerPictures(banner);
    if (
      pictures === null ||
      headline === null ||
      buttonLabel === null ||
      backgroundColor === null ||
      panelColor === null ||
      buttonColor === null ||
      buttonTextColor === null
    ) {
      return null;
    }
    return {
      id: banner.id,
      kind: 'hero',
      // Step 33. A picture hero keeps its words and colors too (the kind check), so the guard above
      // lets it through, and an older shop that does not know 'picture' still parses it
      layout: banner.layout,
      href: banner.href,
      headline,
      line: banner.line,
      eyebrow: banner.eyebrow,
      buttonLabel,
      desktopImage: this.image(pictures.desktopImage, 'wide'),
      phoneImage: this.image(pictures.phoneImage, 'large'),
      colors: {
        background: backgroundColor,
        panel: panelColor,
        button: buttonColor,
        buttonText: buttonTextColor,
      },
      // Step 29b (spotlight). The two come together (storefront_banners_kind_check), and the API
      // checks on save that the highlight is a part of the headline. A headline changed by hand in
      // the database could lose that part, so it is checked again here: a design that looks for
      // the part and does not find it would draw nothing special, but sending neither is clearer
      ...(banner.headlineHighlight !== null &&
      banner.highlightColor !== null &&
      headline.includes(banner.headlineHighlight)
        ? { headlineHighlight: banner.headlineHighlight, highlightColor: banner.highlightColor }
        : { headlineHighlight: null, highlightColor: null }),
      // Large: a design that draws the hero as a tile draws it two columns wide (Bento: about
      // 650px), so it needs the 1200px file for a sharp screen
      tileImage: this.optionalImage(banner.tileImage, 'large'),
    };
  }

  // Step 29b (tiles): a tile's headline and its two colours are there whenever kind is 'tile'
  // (storefront_banners_kind_check); the checks below are what lets TypeScript know it. A row that
  // breaks them is left out, like a hero missing its words
  private tileOf(banner: BannerRow): ShopTile | null {
    const { headline, backgroundColor, textColor } = banner;
    if (headline === null || backgroundColor === null || textColor === null) return null;
    return {
      id: banner.id,
      kind: 'tile',
      href: banner.href,
      eyebrow: banner.eyebrow,
      headline,
      colors: { background: backgroundColor, text: textColor },
      // Small (480px): a tile is one column of the bento grid (about 315px), and its picture only
      // part of it
      image: this.optionalImage(banner.tileImage, 'small'),
    };
  }

  // A listing's photos come checked from listing-sql.ts. A banner's pictures are jsonb objects
  // that the database checks only to be objects (storefront_banners_images_check), so their
  // shape is checked here
  private image(value: StorefrontImage, size: StorefrontImageSize) {
    return shopImage(this.mediaUrl, storefrontImageSchema.parse(value), size);
  }

  // Step 29b: a picture the answer may leave out (a tile's, the hero's square one). A broken one is
  // left out (null) instead of failing the whole home page: null is already a picture "not set",
  // and the design draws without it. A required picture keeps image()'s parse, which fails
  private optionalImage(
    value: StorefrontImage | null,
    size: StorefrontImageSize,
  ): ShopImage | null {
    if (value === null) return null;
    const parsed = storefrontImageSchema.safeParse(value);
    return parsed.success ? shopImage(this.mediaUrl, parsed.data, size) : null;
  }
}

// Every category of the shop, in the tenant's order: siblings by position, then by name
async function categoriesOf(tx: Transaction, shop: ShopScope): Promise<ShopCategory[]> {
  const rows = await tx
    .select({
      id: storefrontCategories.id,
      slug: storefrontCategories.slug,
      name: storefrontCategories.name,
      parentId: storefrontCategories.parentId,
      altName: storefrontCategories.altName,
      icon: storefrontCategories.icon,
      tint: storefrontCategories.tint,
    })
    .from(storefrontCategories)
    .where(eq(storefrontCategories.tenantId, shop.tenantId))
    .orderBy(
      asc(storefrontCategories.position),
      asc(sql`lower(${storefrontCategories.name})`),
      asc(storefrontCategories.id),
    );
  // Step 29b: the icon and the tint are keys with no DB check (decision 7), so a key this code does
  // not know (written by a newer version, then rolled back) is null here, with the contract's own
  // .catch: one rule for the API and the shop. Their parse also narrows text to the key types
  return rows.map((row) => ({
    ...row,
    icon: shopCategorySchema.shape.icon.parse(row.icon),
    tint: shopCategorySchema.shape.tint.parse(row.tint),
  }));
}

// The cart's listings as the quote needs them, by id. Step 27a: shared with placing an order
// (orders/shop-orders.service.ts), so the order is priced from exactly the rows a quote reads.
// The cart's ids are checked first: anything that is not a uuid is a listing that cannot exist
export async function quotedListings(
  tx: Transaction,
  shop: ShopScope,
  lines: readonly { listingId: string }[],
  mediaUrl: string,
): Promise<Map<string, QuotedListing & { row: ListingRow }>> {
  const ids = lines.map((line) => line.listingId).filter((id) => uuidSchema.safeParse(id).success);
  const rows = await selectListings(tx, shop, sql`WHERE ${idIn(sql`shown.id`, ids)}`);
  const listings = new Map<string, QuotedListing & { row: ListingRow }>();
  for (const row of rows) {
    const listing = listingOf(row, shop, mediaUrl);
    // The card's photo (the first, small) is the cart line's photo too. It is always there
    // (listingRowSchema: at least one); TypeScript only cannot know it
    const [image] = listing.images;
    if (image !== undefined) {
      listings.set(row.id, {
        listing,
        image,
        free: row.free,
        variantId: row.variant_id,
        factor: row.factor,
        row,
      });
    }
  }
  return listings;
}

// Step 29d.3: what the checkout's rules hold besides the answer's fields. The saved slots, not the
// open choices: placing an order checks one slot again against its capacity, and the answer
// works the choices out from these (checkoutSettings above)
export interface CheckoutRules extends Omit<ShopCheckoutSettings, 'slots'> {
  // Empty unless the design has delivery_slots (decision E2)
  deliverySlots: ShopDeliverySlot[];
  slotDays: number;
  // The workspace's, which is the shop's: slots are wall-clock hours there
  timeZone: string;
  // Step 34a: whether Cash on Delivery waits for a phone code. Only placing an order asks; the
  // checkout's own answer leaves it out
  codCheck: ShopCodCheck;
}

// A slot whose zones are all gone is offered nowhere, and a zone id that is not the shop's any
// more is left out of it. The settings' save keeps them in step (settings.service.ts); this is the
// net under it, because jsonb holds whatever was written
function liveSlots(slots: readonly ShopDeliverySlot[], zoneIds: ReadonlySet<string>) {
  return slots.flatMap((slot) => {
    const zones = slot.zoneIds.filter((id) => zoneIds.has(id));
    return zones.length === 0 ? [] : [{ ...slot, zoneIds: zones }];
  });
}

// The checkout's settings, also what the quote applies. Step 27a: exported for placing an order.
// Step 29d.3: with the design's extras, each only when the shop's design has its feature
// (decision E2), so a Classic shop gets exactly the answer it had before 29d, and a shop that goes
// back from Bento to Classic is never refused for a slot its checkout cannot ask
export async function checkoutSettingsOf(tx: Transaction, shop: ShopScope): Promise<CheckoutRules> {
  const [settings] = await tx
    .select({
      zones: storefrontSettings.deliveryZones,
      paymentMethods: storefrontSettings.paymentMethods,
      freeDeliveryFrom: storefrontSettings.freeDeliveryFrom,
      minimumOrder: storefrontSettings.minimumOrder,
      onlineChannels: storefrontSettings.onlineChannels,
      deliverySlots: storefrontSettings.deliverySlots,
      slotDays: storefrontSettings.slotDays,
      codCheck: storefrontSettings.codCheck,
      timeZone: tenantSettings.timezone,
    })
    .from(storefrontSettings)
    .leftJoin(tenantSettings, eq(tenantSettings.tenantId, storefrontSettings.tenantId))
    .where(eq(storefrontSettings.tenantId, shop.tenantId));
  if (settings === undefined) throw storefrontNotFound();
  // A launched shop has one to six (storefront_settings_launch_check and zones_check); each
  // zone's shape is checked here, because jsonb holds whatever was written
  const zones = z.array(shopDeliveryZoneSchema).parse(settings.zones);
  const paymentMethods = offeredMethods(settings.paymentMethods, await onlineReady(tx));
  // Step 29e: the scope's design, which is the previewed one during a preview, so a preview of
  // Bento shows Bento's checkout. Placing an order (ShopDb.orders) never previews: there it is
  // always the saved design, read as before
  const design = shop.design;
  // The buttons only while Pay online is offered: they are Pay online, split
  const onlineChannels: ShopOnlineChannel[] =
    designHas(design, 'online_channels') && paymentMethods.includes('online')
      ? settings.onlineChannels
      : [];
  // A slot of a shape this code does not read (written by a newer version) is dropped, not a
  // failed checkout: the same tolerance as the badges
  const saved = designHas(design, 'delivery_slots')
    ? settings.deliverySlots.flatMap((slot) => {
        const parsed = shopDeliverySlotSchema.safeParse(slot);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
  return {
    zones,
    paymentMethods,
    freeDeliveryFrom: settings.freeDeliveryFrom,
    minimumOrder: settings.minimumOrder,
    onlineChannels,
    deliverySlots: liveSlots(saved, new Set(zones.map((zone) => zone.id))),
    slotDays: settings.slotDays,
    codCheck: settings.codCheck,
    // A workspace has its settings row from its first day; the default is only for TypeScript
    timeZone: settings.timeZone ?? DEFAULT_SETTINGS.timezone,
  };
}

// Step 27a: the payment methods the checkout offers. Step 27d: Pay online only while the shop's
// gateway is ready (storefront_online_ready(): saved, and both accounts still fit), so unticking it
// or archiving one of its accounts takes it off the checkout within the shop's one-minute cache. A
// shop that ticked Pay online alone keeps it (the contract needs at least one method), and placing
// such an order is refused as shop_payment_unavailable, which is true
export function offeredMethods(
  methods: readonly ShopPaymentMethod[],
  onlineReady: boolean,
): ShopPaymentMethod[] {
  const working = methods.filter((method) => method !== 'online' || onlineReady);
  return working.length > 0 ? working : [...methods];
}
