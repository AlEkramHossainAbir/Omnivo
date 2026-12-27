import { Inject, Injectable } from '@nestjs/common';
import {
  addMoney,
  type CreateStorefrontListingInput,
  type ErrorCode,
  listingNameOf,
  listingPricing,
  ownPrice,
  plainQuantity,
  SHOP_BADGES,
  slugFromName,
  STOREFRONT_LISTING_SORTS,
  STOREFRONT_SALE_KINDS,
  STOREFRONT_SLUG_MAX,
  type StorefrontBulkPublished,
  type StorefrontBulkPublishInput,
  type StorefrontCandidate,
  type StorefrontListing,
  type StorefrontListingSort,
  type StorefrontListingSummary,
  type StorefrontPublishSkip,
  type StorefrontSale,
  storefrontCandidateQuerySchema,
  storefrontImagesSchema,
  storefrontListingQuerySchema,
  storefrontSectionsSchema,
  type UpdateStorefrontListingInput,
} from '@omnivo/contracts';
import { storefrontKeptListings, storefrontListings } from '@omnivo/db';
import { and, eq, isNull, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';

import { audit, created, diff } from '../../common/audit/audit.js';
import { containsPattern } from '../../common/db/search.js';
import { isUniqueViolation } from '../../common/db/pg-errors.js';
import { AppError, notFound, versionConflict } from '../../common/http/app-error.js';
import { decodeCursor, toPage } from '../../common/pagination/cursor.js';
import { currentPrincipal, getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../../common/tenant/with-tenant.js';
import type { Config } from '../../config.js';
import { CONFIG, WITH_TENANT } from '../../infra/tokens.js';
import { idIn, isoText } from '../listing-sql.js';
import { shopAddressOf } from '../domains/own-domain.js';
import { type ShopAddress, shopUrl } from '../shop-url.js';
import { slugTaken, StorefrontCategoriesService } from './categories.service.js';
import { StorefrontImagesService } from './images.service.js';
import { notSetUp, StorefrontSettingsService } from './settings.service.js';

// One listing as the catalog and the editor read it, straight from SQL: the listing, its
// category's name, the product and variant it sells, and whether the shop's warehouse has it.
// Checked like any answer from the database (listing-sql.ts does the same for the shop)
const rowSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  pack_size: z.string(),
  // Step 29b (alt_names)
  alt_name: z.string().nullable(),
  category_id: z.uuid(),
  category_name: z.string(),
  price_override: z.string().nullable(),
  sale_kind: z.enum(STOREFRONT_SALE_KINDS).nullable(),
  sale_value: z.string().nullable(),
  sale_starts_at: z.iso.datetime().nullable(),
  sale_ends_at: z.iso.datetime().nullable(),
  badges: z.array(z.enum(SHOP_BADGES)),
  images: storefrontImagesSchema,
  description_sections: storefrontSectionsSchema,
  seo_title: z.string().nullable(),
  seo_description: z.string().nullable(),
  published_at: z.iso.datetime().nullable(),
  updated_at: z.iso.datetime(),
  version: z.number().int(),
  product_id: z.uuid(),
  product_name: z.string(),
  archived: z.boolean(),
  variant_id: z.uuid(),
  sku: z.string(),
  option_values: z.array(z.string()),
  // The product's price for one of the listing's unit: the piece's, or the pack's (step 43)
  sale_price: z.string().nullable(),
  // Step 43: the pack it sells; NULL and 1 = the base unit
  unit_id: z.uuid().nullable(),
  factor: z.string(),
  pack_code: z.string().nullable(),
  pack_name: z.string().nullable(),
  base_code: z.string(),
  // null while the shop has no warehouse
  in_stock: z.boolean().nullable(),
  // The sort's key as Postgres wrote it, for the next cursor (see ORDERS)
  sort_key: z.string(),
});
type Row = z.infer<typeof rowSchema>;

// Each sort's key. A Record: a sort added to STOREFRONT_LISTING_SORTS without a line here does
// not compile. "-updated" uses the microseconds (isoText), so two listings saved in one
// millisecond are not skipped by a cursor. The name sorts use the first 60 characters, as the
// shop's "Name: A to Z" does (26f, decision 30): the key goes into a cursor of at most 512
// characters. Ties go by id, so the order is total and a cursor is exact
const ORDERS: Record<StorefrontListingSort, { key: SQL; text: SQL; desc: boolean; cast: SQL }> = {
  '-updated': {
    key: sql`l.updated_at`,
    text: isoText(sql`l.updated_at`),
    desc: true,
    cast: sql`timestamptz`,
  },
  name: {
    key: sql`left(lower(l.name), 60)`,
    text: sql`left(lower(l.name), 60)`,
    desc: false,
    cast: sql`text`,
  },
  '-name': {
    key: sql`left(lower(l.name), 60)`,
    text: sql`left(lower(l.name), 60)`,
    desc: true,
    cast: sql`text`,
  },
};

// A cursor is [sort, key, id]; the sort is in it, so a cursor from one order sent with another is
// refused instead of landing in the middle of a different list
const cursorSchema = z.tuple([z.enum(STOREFRONT_LISTING_SORTS), z.string().max(300), z.uuid()]);

function invalidCursor(): AppError {
  return new AppError(400, 'invalid_cursor', 'The cursor is not valid for this list.');
}

// The SQL every read starts from. `sort` picks the key column; `where` and `rest` finish it
function listingsSql(
  warehouseId: string | null,
  sort: StorefrontListingSort,
  where: SQL,
  rest: SQL,
) {
  // The shop's rule for "in stock" (26f, decision 27): more than nothing in its warehouse, summed
  // over the batches. Step 43: for a pack, a whole one
  const inStock =
    warehouseId === null
      ? sql`NULL::boolean`
      : sql`(SELECT coalesce(sum(b.quantity), 0) > 0
                    AND (l.unit_id IS NULL OR coalesce(sum(b.quantity), 0) >= pk.factor)
               FROM stock_balances b
              WHERE b.tenant_id = l.tenant_id AND b.variant_id = l.variant_id
                AND b.warehouse_id = ${warehouseId}::uuid)`;
  return sql`
    SELECT l.id::text, l.slug, l.name, l.pack_size, l.alt_name, l.category_id::text,
           c.name AS category_name,
           l.price_override::text, l.sale_kind, l.sale_value::text,
           ${isoText(sql`l.sale_starts_at`)} AS sale_starts_at,
           ${isoText(sql`l.sale_ends_at`)} AS sale_ends_at,
           l.badges, l.images, l.description_sections, l.seo_title, l.seo_description,
           ${isoText(sql`l.published_at`)} AS published_at,
           ${isoText(sql`l.updated_at`)} AS updated_at, l.version,
           p.id::text AS product_id, p.name AS product_name,
           (p.archived_at IS NOT NULL OR v.archived_at IS NOT NULL) AS archived,
           v.id::text AS variant_id, v.sku, v.option_values,
           CASE WHEN l.unit_id IS NULL THEN v.sale_price
                ELSE coalesce(pk.sale_price, round(v.sale_price * pk.factor, 4)) END::text AS sale_price,
           l.unit_id::text, coalesce(pk.factor, 1)::text AS factor, pu.code AS pack_code,
           pu.name AS pack_name, bu.code AS base_code,
           ${inStock} AS in_stock, ${ORDERS[sort].text} AS sort_key
      FROM storefront_listings l
      JOIN storefront_categories c ON c.tenant_id = l.tenant_id AND c.id = l.category_id
      JOIN product_variants v ON v.tenant_id = l.tenant_id AND v.id = l.variant_id
      JOIN products p ON p.tenant_id = l.tenant_id AND p.id = l.product_id
      JOIN units bu ON bu.tenant_id = p.tenant_id AND bu.id = p.base_unit_id
      LEFT JOIN product_units pk
        ON pk.tenant_id = l.tenant_id AND pk.product_id = l.product_id AND pk.unit_id = l.unit_id
      LEFT JOIN units pu ON pu.tenant_id = pk.tenant_id AND pu.id = pk.unit_id
     WHERE l.tenant_id = ${getTenantId()}::uuid AND ${where}
     ${rest}`;
}

// The sale as the tenant typed it, back into the form's shape. A percent comes as "10.0000"
// (numeric(19,4)); the form's box takes a whole number, so it goes back as "10"
function saleOf(row: Row): StorefrontSale | null {
  if (row.sale_kind === null || row.sale_value === null) return null;
  const dates = { startsAt: row.sale_starts_at, endsAt: row.sale_ends_at };
  return row.sale_kind === 'percent'
    ? { kind: 'percent', value: String(Number(row.sale_value)), ...dates }
    : { kind: row.sale_kind, value: row.sale_value, ...dates };
}

// Step 43: a pack the shop can sell: more than one base unit, and a number of them the base unit's
// decimals can count (stock never holds 2.5 pcs). `pk` is product_units, `bu` the base unit
const SELLABLE_PACK = sql`pk.factor > 1 AND pk.factor = round(pk.factor, bu.decimals)`;

// "Box (42 pcs)": the words a new pack listing starts with under its name
function packText(pack: ListablePack): string {
  return `${pack.name} (${pack.factor} ${pack.baseUnitCode})`;
}

// The variant's options in words ("150ml · Neem"); '' for a product with one variant
function optionsText(values: readonly string[]): string {
  return values.join(' · ');
}

// A sale's start or end for the table: the form sends an ISO time with any offset, or null
function dateOrNull(value: string | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value);
}

// What a shopper pays: the listing's own price, else the variant's (26f, decision 2)
function regularOf(priceOverride: string | null, salePrice: string | null): string | null {
  return priceOverride ?? salePrice;
}

// A refusal that belongs to one box of the form
function fieldError(code: ErrorCode, field: string, detail: string): AppError {
  return new AppError(409, code, detail, { fieldErrors: { [field]: [code] } });
}

// Step 32: why a listing can't be shown in the shop, or null when it can. One rule for the single
// publish (which answers it as a 409) and the bulk one (which skips the listing and says why), so
// the two can never disagree. Archived first: a photo would not help that one
export type PublishBlocker = Exclude<StorefrontPublishSkip, 'changed'>;

export function publishBlocker(row: {
  archived: boolean;
  images: readonly unknown[];
  price_override: string | null;
  sale_price: string | null;
}): PublishBlocker | null {
  if (row.archived) return 'archived';
  if (row.images.length === 0) return 'needs_photo';
  if (regularOf(row.price_override, row.sale_price) === null) return 'needs_price';
  return null;
}

function publishError(blocker: PublishBlocker): AppError {
  switch (blocker) {
    case 'archived':
      return new AppError(
        409,
        'storefront_variant_archived',
        'The product or its variant is archived in the ERP.',
      );
    case 'needs_photo':
      return new AppError(409, 'storefront_listing_needs_photo', 'Add a photo first.');
    case 'needs_price':
      return new AppError(409, 'storefront_listing_no_price', 'Give it a price first.');
  }
}

// Step 32: a variant on its way into the shop, as insertDraft() needs it
export interface ListableVariant {
  id: string;
  productId: string;
  productName: string;
  optionValues: string[];
  sku: string;
}

// Step 43: the pack a new listing sells
export interface ListablePack {
  unitId: string;
  name: string;
  factor: string;
  baseUnitCode: string;
}

// The audit's view of a listing: plain values only. The sale and the photos as short text, so a
// change shows as "10% → 15%" and "2 photos → 3 photos" in the log
function snapshot(row: {
  name: string;
  slug: string;
  packSize: string;
  altName: string | null;
  categoryId: string;
  priceOverride: string | null;
  sale: StorefrontSale | null;
  badges: readonly string[];
  imageIds: readonly string[];
  sections: number;
  seoTitle: string | null;
  seoDescription: string | null;
}) {
  const sale = row.sale;
  return {
    name: row.name,
    slug: row.slug,
    packSize: row.packSize,
    altName: row.altName,
    categoryId: row.categoryId,
    // Like the table: "229" and "229.0000" are one price (addMoney writes 4 decimals)
    priceOverride: row.priceOverride === null ? null : addMoney(row.priceOverride, '0'),
    sale:
      sale === null
        ? null
        : [
            sale.kind,
            sale.kind === 'percent' ? sale.value : addMoney(sale.value, '0'),
            sale.startsAt === null ? '-' : new Date(sale.startsAt).toISOString(),
            sale.endsAt === null ? '-' : new Date(sale.endsAt).toISOString(),
          ].join(' '),
    badges: row.badges.join(', '),
    images: row.imageIds.join(', '),
    sections: row.sections,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  };
}

function snapshotOf(row: Row) {
  return snapshot({
    name: row.name,
    slug: row.slug,
    packSize: row.pack_size,
    altName: row.alt_name,
    categoryId: row.category_id,
    priceOverride: row.price_override,
    sale: saleOf(row),
    badges: row.badges,
    imageIds: row.images.map((image) => image.id),
    sections: row.description_sections.length,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
  });
}

// Step 26g: the shop's listings (decision 16): a variant put in the shop as a draft ("Add to
// shop"), edited as one form, then published. A listing never changes the product: the ERP keeps
// the stock item, and the listing adds what only a shop needs.
@Injectable()
export class StorefrontListingsService {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    private readonly settings: StorefrontSettingsService,
    private readonly categories: StorefrontCategoriesService,
    private readonly images: StorefrontImagesService,
  ) {}

  // The query as the route parsed it (z.output: the defaults filled in)
  list(q: z.output<typeof storefrontListingQuerySchema>): Promise<{
    items: StorefrontListingSummary[];
    nextCursor: string | null;
  }> {
    return this.withTenant(async (tx) => {
      const shop = await this.settings.find(tx, false);
      const order = ORDERS[q.sort];
      const filters: SQL[] = [sql`true`];
      if (q.search !== undefined && q.search !== '') {
        const pattern = containsPattern(q.search.normalize('NFC'));
        filters.push(
          sql`(lower(l.name) LIKE ${pattern} OR l.slug LIKE ${pattern} OR lower(v.sku) LIKE ${pattern})`,
        );
      }
      if (q.status === 'published') filters.push(sql`l.published_at IS NOT NULL`);
      if (q.status === 'draft') filters.push(sql`l.published_at IS NULL`);
      if (q.categoryId !== undefined) filters.push(sql`l.category_id = ${q.categoryId}::uuid`);

      const cursor = decodeCursor(q.cursor, cursorSchema);
      if (cursor !== undefined) {
        const [sort, key, id] = cursor;
        if (sort !== q.sort) throw invalidCursor();
        // The key goes into SQL with a cast; a bad one would be Postgres's cast error, a 500
        if (q.sort === '-updated' && Number.isNaN(Date.parse(key))) throw invalidCursor();
        const op = order.desc ? sql`<` : sql`>`;
        filters.push(sql`(${order.key}, l.id) ${op} (${key}::${order.cast}, ${id}::uuid)`);
      }
      const direction = order.desc ? sql`DESC` : sql`ASC`;
      const rows = await this.select(
        tx,
        shop?.defaultWarehouseId ?? null,
        q.sort,
        sql.join(filters, sql` AND `),
        sql`ORDER BY ${order.key} ${direction}, l.id ${direction} LIMIT ${q.limit + 1}`,
      );
      const page = toPage(rows, q.limit, (last) => [q.sort, last.sort_key, last.id]);
      return { items: page.items.map((row) => this.toSummary(row)), nextCursor: page.nextCursor };
    });
  }

  // Decision 14: "Add to shop"'s search. Active goods (a service has no stock to sell online),
  // not listed yet, by name or SKU, A to Z. Its own cursor: [name key, variant id]. Step 43: a
  // variant is there while its base unit or any of its packs is not in the shop
  candidates(
    q: z.output<typeof storefrontCandidateQuerySchema>,
  ): Promise<{ items: StorefrontCandidate[]; nextCursor: string | null }> {
    return this.withTenant(async (tx) => {
      const tenantId = getTenantId();
      const filters: SQL[] = [
        sql`v.tenant_id = ${tenantId}::uuid`,
        sql`p.type = 'goods'`,
        sql`p.archived_at IS NULL AND v.archived_at IS NULL`,
        sql`n.units IS NOT NULL`,
      ];
      if (q.search !== undefined && q.search !== '') {
        const pattern = containsPattern(q.search.normalize('NFC'));
        filters.push(sql`(lower(p.name) LIKE ${pattern} OR lower(v.sku) LIKE ${pattern})`);
      }
      const cursor = decodeCursor(q.cursor, z.tuple([z.string().max(300), z.uuid()]));
      if (cursor !== undefined) {
        filters.push(sql`(left(lower(p.name), 60), v.id) > (${cursor[0]}, ${cursor[1]}::uuid)`);
      }
      const rows = z
        .array(
          z.object({
            variant_id: z.uuid(),
            product_id: z.uuid(),
            product_name: z.string(),
            option_values: z.array(z.string()),
            sku: z.string(),
            sale_price: z.string().nullable(),
            base_code: z.string(),
            units: z.array(
              z.object({
                id: z.uuid().nullable(),
                code: z.string(),
                name: z.string(),
                factor: z.string(),
                price: z.string().nullable(),
              }),
            ),
            sort_key: z.string(),
          }),
        )
        .parse(
          await tx.execute(sql`
            SELECT v.id::text AS variant_id, p.id::text AS product_id, p.name AS product_name,
                   v.option_values, v.sku, v.sale_price::text, bu.code AS base_code, n.units,
                   left(lower(p.name), 60) AS sort_key
              FROM product_variants v
              JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
              JOIN units bu ON bu.tenant_id = p.tenant_id AND bu.id = p.base_unit_id
              CROSS JOIN LATERAL (
                SELECT jsonb_agg(jsonb_build_object('id', o.id, 'code', o.code, 'name', o.name,
                                                    'factor', o.factor::text, 'price', o.price::text)
                                 ORDER BY o.position) AS units
                  FROM (SELECT NULL::uuid AS id, bu.code, bu.name, 1::numeric AS factor,
                               v.sale_price AS price, -1 AS position
                        UNION ALL
                        SELECT pk.unit_id, u.code, u.name, pk.factor,
                               coalesce(pk.sale_price, round(v.sale_price * pk.factor, 4)), pk.position
                          FROM product_units pk
                          JOIN units u ON u.tenant_id = pk.tenant_id AND u.id = pk.unit_id
                         WHERE pk.tenant_id = p.tenant_id AND pk.product_id = p.id
                           AND ${SELLABLE_PACK}) o
                 WHERE NOT EXISTS (SELECT 1 FROM storefront_listings l
                                    WHERE l.tenant_id = v.tenant_id AND l.variant_id = v.id
                                      AND l.unit_id IS NOT DISTINCT FROM o.id)) n
             WHERE ${sql.join(filters, sql` AND `)}
             ORDER BY left(lower(p.name), 60), v.id
             LIMIT ${q.limit + 1}`),
        );
      const page = toPage(rows, q.limit, (last) => [last.sort_key, last.variant_id]);
      return {
        items: page.items.map((row) => ({
          variantId: row.variant_id,
          productId: row.product_id,
          name: [row.product_name, optionsText(row.option_values)].filter(Boolean).join(' · '),
          sku: row.sku,
          salePrice: row.sale_price,
          units: row.units.map((unit) => ({ ...unit, factor: plainQuantity(unit.factor) })),
          baseUnitCode: row.base_code,
        })),
        nextCursor: page.nextCursor,
      };
    });
  }

  async create(input: CreateStorefrontListingInput): Promise<StorefrontListing> {
    try {
      return await this.withTenant(async (tx) => {
        const shop = await this.settings.find(tx, false);
        if (shop === null) throw notSetUp();
        const variant = await this.variant(tx, input.variantId);
        if (!(await this.categories.exists(tx, input.categoryId))) {
          throw fieldError('storefront_category_invalid', 'categoryId', 'Pick a category.');
        }
        const pack =
          input.unitId === null ? null : await this.pack(tx, variant.productId, input.unitId);
        const id = await this.insertDraft(tx, variant, input.categoryId, pack);
        // It is in the shop already, or a second click's row got there first
        if (id === null) {
          throw fieldError('storefront_variant_listed', 'variantId', 'It is in the shop already.');
        }
        const listing = await this.load(tx, id, shop.defaultWarehouseId);
        await audit(tx, {
          action: 'storefront_listing.created',
          entityType: 'storefront_listing',
          entityId: id,
          changes: created({
            ...snapshotOf(listing),
            variant: variant.sku,
            ...(pack === null ? {} : { soldAs: packText(pack) }),
          }),
        });
        return this.toListing(listing, await shopAddressOf(tx, shop.subdomain));
      });
    } catch (error) {
      // Another member's add took the same link at the same moment: a click more finds a free one
      if (isUniqueViolation(error, 'storefront_listings_slug_idx')) throw slugTaken();
      throw error;
    }
  }

  // Step 32: one variant into the shop as a draft, for the single add and the bulk one. null = the
  // variant is listed already (in that unit, step 43). "Do nothing" and not a caught error: a unique violation would end
  // the whole transaction, and the bulk add must go on. Only that index is named, so a link
  // (slug) taken in a race is still an error, never a draft that silently was not made
  async insertDraft(
    tx: Transaction,
    variant: ListableVariant,
    categoryId: string,
    pack: ListablePack | null = null,
  ): Promise<string | null> {
    const unitId = pack?.unitId ?? null;
    // The product's name and the variant's options, in NFC (26f, decision 34)
    const name = listingNameOf(variant.productName, variant.optionValues);
    const keptRow = and(
      eq(storefrontKeptListings.tenantId, getTenantId()),
      eq(storefrontKeptListings.variantId, variant.id),
      unitId === null
        ? isNull(storefrontKeptListings.unitId)
        : eq(storefrontKeptListings.unitId, unitId),
    );
    // Its photos and description from the last time it was in the shop (remove() keeps them)
    const [kept] = await tx
      .select({
        images: storefrontKeptListings.images,
        descriptionSections: storefrontKeptListings.descriptionSections,
      })
      .from(storefrontKeptListings)
      .where(keptRow);
    const [row] = await tx
      .insert(storefrontListings)
      .values({
        tenantId: getTenantId(),
        productId: variant.productId,
        variantId: variant.id,
        unitId,
        categoryId,
        slug: await this.freeSlug(tx, pack === null ? name : `${name} ${pack.name}`, variant.sku),
        name,
        // The piece's and the pack's cards have one name, so the words under it tell them apart
        ...(pack === null ? {} : { packSize: packText(pack).slice(0, 40) }),
        images: kept?.images ?? [],
        descriptionSections: kept?.descriptionSections ?? [],
        updatedBy: currentPrincipal().userId,
      })
      .onConflictDoNothing({
        target: [
          storefrontListings.tenantId,
          storefrontListings.variantId,
          storefrontListings.unitId,
        ],
      })
      .returning({ id: storefrontListings.id });
    if (row === undefined) return null;
    if (kept !== undefined) await tx.delete(storefrontKeptListings).where(keptRow);
    return row.id;
  }

  get(id: string): Promise<StorefrontListing> {
    return this.withTenant(async (tx) => {
      const shop = await this.settings.find(tx, false);
      if (shop === null) throw notSetUp();
      return this.toListing(
        await this.load(tx, id, shop.defaultWarehouseId),
        await shopAddressOf(tx, shop.subdomain),
      );
    });
  }

  async update(id: string, input: UpdateStorefrontListingInput): Promise<StorefrontListing> {
    try {
      return await this.withTenant(async (tx) => {
        const shop = await this.settings.find(tx, false);
        if (shop === null) throw notSetUp();
        const before = await this.load(tx, id, shop.defaultWarehouseId, true);
        if (before.version !== input.version) throw versionConflict();
        if (input.categoryId !== before.category_id) {
          if (!(await this.categories.exists(tx, input.categoryId))) {
            throw fieldError('storefront_category_invalid', 'categoryId', 'Pick a category.');
          }
        }
        await this.checkImages(tx, input.images, before);
        const published = before.published_at !== null;
        // A published listing stays one the shop can show: a photo (the table's
        // storefront_listings_published_check) and a price (the shop leaves a listing without
        // one out, so it would vanish without a word)
        if (published && input.images.length === 0) {
          throw fieldError('storefront_listing_needs_photo', 'images', 'Keep one photo.');
        }
        const regular = regularOf(input.priceOverride, before.sale_price);
        if (published && regular === null) {
          throw fieldError('storefront_listing_no_price', 'priceOverride', 'Type a price.');
        }
        this.checkSale(input.sale, regular);

        await tx
          .update(storefrontListings)
          .set({
            name: input.name.normalize('NFC'),
            slug: input.slug,
            packSize: input.packSize,
            altName: input.altName,
            categoryId: input.categoryId,
            // The product's own price typed here is no price of its own: it follows the product
            priceOverride: ownPrice(input.priceOverride, before.sale_price),
            saleKind: input.sale?.kind ?? null,
            saleValue: input.sale?.value ?? null,
            saleStartsAt: dateOrNull(input.sale?.startsAt),
            saleEndsAt: dateOrNull(input.sale?.endsAt),
            badges: input.badges,
            images: input.images,
            descriptionSections: input.descriptionSections,
            seoTitle: input.seoTitle,
            seoDescription: input.seoDescription,
            version: sql`${storefrontListings.version} + 1`,
            updatedBy: currentPrincipal().userId,
          })
          .where(
            and(eq(storefrontListings.tenantId, getTenantId()), eq(storefrontListings.id, id)),
          );
        const after = await this.load(tx, id, shop.defaultWarehouseId);
        await audit(tx, {
          action: 'storefront_listing.updated',
          entityType: 'storefront_listing',
          entityId: id,
          changes: diff(snapshotOf(before), snapshotOf(after)),
        });
        return this.toListing(after, await shopAddressOf(tx, shop.subdomain));
      });
    } catch (error) {
      if (isUniqueViolation(error, 'storefront_listings_slug_idx')) throw slugTaken();
      throw error;
    }
  }

  // Step 26h: these listings as the catalog shows them, by id, for a collection's page and its
  // save. An id that is not this workspace's listing is missing from the map, which is how the
  // collection's save finds one (storefront_listing_invalid). Drafts and archived products are
  // there too: a collection may hold them, and the shop leaves them out until they can be shown
  async summaries(
    tx: Transaction,
    ids: readonly string[],
  ): Promise<Map<string, StorefrontListingSummary>> {
    if (ids.length === 0) return new Map();
    const shop = await this.settings.find(tx, false);
    const rows = await this.select(
      tx,
      shop?.defaultWarehouseId ?? null,
      '-updated',
      idIn(sql`l.id`, ids),
      sql``,
    );
    return new Map(rows.map((row) => [row.id, this.toSummary(row)]));
  }

  publish(id: string, version: number): Promise<StorefrontListing> {
    return this.setPublished(id, version, true);
  }

  unpublish(id: string, version: number): Promise<StorefrontListing> {
    return this.setPublished(id, version, false);
  }

  remove(id: string, version: number): Promise<void> {
    return this.withTenant(async (tx) => {
      const before = await this.load(tx, id, null, true);
      if (before.version !== version) throw versionConflict();
      // Its photos and description stay with the variant, for the next time it is added
      if (before.images.length > 0 || before.description_sections.length > 0) {
        const kept = {
          images: before.images,
          descriptionSections: before.description_sections,
        };
        await tx
          .insert(storefrontKeptListings)
          .values({
            tenantId: getTenantId(),
            productId: before.product_id,
            variantId: before.variant_id,
            unitId: before.unit_id,
            ...kept,
          })
          .onConflictDoUpdate({
            target: [
              storefrontKeptListings.tenantId,
              storefrontKeptListings.variantId,
              storefrontKeptListings.unitId,
            ],
            set: kept,
          });
      }
      // Its collection rows go with it (their FK cascades, 26f); the product stays in the ERP
      await tx
        .delete(storefrontListings)
        .where(and(eq(storefrontListings.tenantId, getTenantId()), eq(storefrontListings.id, id)));
      await audit(tx, {
        action: 'storefront_listing.deleted',
        entityType: 'storefront_listing',
        entityId: id,
        changes: diff({ name: before.name, slug: before.slug }, { name: null, slug: null }),
      });
    });
  }

  private setPublished(id: string, version: number, on: boolean): Promise<StorefrontListing> {
    return this.withTenant(async (tx) => {
      const shop = await this.settings.find(tx, false);
      if (shop === null) throw notSetUp();
      const before = await this.load(tx, id, shop.defaultWarehouseId, true);
      if (before.version !== version) throw versionConflict();
      // Already so (a second click, two tabs): what both wanted
      if ((before.published_at !== null) === on)
        return this.toListing(before, await shopAddressOf(tx, shop.subdomain));
      if (on) {
        const blocker = publishBlocker(before);
        if (blocker !== null) throw publishError(blocker);
      }
      await this.writePublished(tx, id, on);
      return this.toListing(
        await this.load(tx, id, shop.defaultWarehouseId),
        await shopAddressOf(tx, shop.subdomain),
      );
    });
  }

  // Step 32 (K7): the ready ones of these drafts into the shop, and why each other one stayed. The
  // rows are locked in the order of their ids, whatever order they were asked in, so two members
  // showing overlapping lists wait for each other instead of deadlocking
  publishMany(items: StorefrontBulkPublishInput['items']): Promise<StorefrontBulkPublished> {
    return this.withTenant(async (tx) => {
      const shop = await this.settings.find(tx, false);
      if (shop === null) throw notSetUp();
      const versions = new Map(items.map((item) => [item.id, item.version]));
      const rows = await this.select(
        tx,
        null,
        '-updated',
        idIn(sql`l.id`, [...versions.keys()]),
        sql`ORDER BY l.id FOR UPDATE OF l`,
      );
      const answer: StorefrontBulkPublished = { published: [], skipped: [] };
      for (const row of rows) {
        // In the shop already (a second click): what they wanted
        if (row.published_at !== null) {
          answer.published.push(row.id);
          continue;
        }
        const reason = row.version === versions.get(row.id) ? publishBlocker(row) : 'changed';
        if (reason !== null) {
          answer.skipped.push({ id: row.id, reason });
          continue;
        }
        await this.writePublished(tx, row.id, true);
        answer.published.push(row.id);
      }
      return answer;
    });
  }

  // One audit row per listing, from the bulk publish too: what shoppers see changed, and "when did
  // this go live?" must find it
  private async writePublished(tx: Transaction, id: string, on: boolean): Promise<void> {
    await tx
      .update(storefrontListings)
      .set({
        // The "Newest" sort's time: a listing published again goes back to the top
        publishedAt: on ? new Date() : null,
        version: sql`${storefrontListings.version} + 1`,
        updatedBy: currentPrincipal().userId,
      })
      .where(and(eq(storefrontListings.tenantId, getTenantId()), eq(storefrontListings.id, id)));
    await audit(tx, {
      action: on ? 'storefront_listing.published' : 'storefront_listing.unpublished',
      entityType: 'storefront_listing',
      entityId: id,
      changes: diff({ published: !on }, { published: on }),
    });
  }

  // Every photo is this workspace's, ready, and (for a new one) made by the job. The photos the
  // listing has already are not asked again: they were ready when saved, and their files never
  // change. One error per photo that is not, on its own box
  private async checkImages(
    tx: Transaction,
    images: UpdateStorefrontListingInput['images'],
    before: Row,
  ): Promise<void> {
    const saved = new Set(before.images.map((image) => image.id));
    const asked = images.filter((image) => !saved.has(image.id)).map((image) => image.id);
    const ready = await this.images.readyIds(tx, asked);
    const fieldErrors: Record<string, ErrorCode[]> = {};
    images.forEach((image, index) => {
      if (!saved.has(image.id) && !ready.has(image.id)) {
        fieldErrors[`images.${String(index)}`] = ['storefront_image_not_ready'];
      }
    });
    if (Object.keys(fieldErrors).length > 0) {
      throw new AppError(409, 'storefront_image_not_ready', 'A photo is not ready yet.', {
        fieldErrors,
      });
    }
  }

  // A sale must take something off and leave something to pay, at the price it is for. Its dates
  // do not matter here: a sale that starts next week must already be lower. listingPricing() is
  // the shop's own rule (26f), so the form's preview, this check and the shop agree
  private checkSale(sale: StorefrontSale | null, regular: string | null): void {
    if (sale === null) return;
    if (regular === null) {
      throw fieldError('storefront_listing_no_price', 'priceOverride', 'Type a price first.');
    }
    const priced = listingPricing(regular, { ...sale, startsAt: null, endsAt: null }, new Date());
    if (priced.compareAtPrice === null) {
      throw fieldError('storefront_sale_not_lower', 'sale.value', 'Take less off the price.');
    }
  }

  // A variant that may go into the shop: this workspace's, goods, not archived
  private async variant(tx: Transaction, variantId: string): Promise<ListableVariant> {
    const [variant] = z
      .array(
        z.object({
          id: z.uuid(),
          product_id: z.uuid(),
          product_name: z.string(),
          option_values: z.array(z.string()),
          sku: z.string(),
          type: z.string(),
          archived: z.boolean(),
        }),
      )
      .parse(
        await tx.execute(sql`
          SELECT v.id::text, p.id::text AS product_id, p.name AS product_name, v.option_values,
                 v.sku, p.type, (p.archived_at IS NOT NULL OR v.archived_at IS NOT NULL) AS archived
            FROM product_variants v
            JOIN products p ON p.tenant_id = v.tenant_id AND p.id = v.product_id
           WHERE v.tenant_id = ${getTenantId()}::uuid AND v.id = ${variantId}::uuid`),
      );
    // Another workspace's variant is "not found" like a made-up one, and so is a service
    if (variant?.type !== 'goods') {
      throw fieldError('required', 'variantId', 'Pick a product.');
    }
    if (variant.archived) {
      throw fieldError('storefront_variant_archived', 'variantId', 'The product is archived.');
    }
    return {
      id: variant.id,
      productId: variant.product_id,
      productName: variant.product_name,
      optionValues: variant.option_values,
      sku: variant.sku,
    };
  }

  // Step 43: one of the product's packs that the shop can sell
  private async pack(tx: Transaction, productId: string, unitId: string): Promise<ListablePack> {
    const [row] = z
      .array(z.object({ name: z.string(), factor: z.string(), base_code: z.string() }))
      .parse(
        await tx.execute(sql`
          SELECT u.name, pk.factor::text, bu.code AS base_code
            FROM product_units pk
            JOIN units u ON u.tenant_id = pk.tenant_id AND u.id = pk.unit_id
            JOIN products p ON p.tenant_id = pk.tenant_id AND p.id = pk.product_id
            JOIN units bu ON bu.tenant_id = p.tenant_id AND bu.id = p.base_unit_id
           WHERE pk.tenant_id = ${getTenantId()}::uuid AND pk.product_id = ${productId}::uuid
             AND pk.unit_id = ${unitId}::uuid AND ${SELLABLE_PACK}`),
      );
    if (row === undefined) {
      throw fieldError('storefront_pack_invalid', 'unitId', 'Pick one of the product’s packs.');
    }
    return {
      unitId,
      name: row.name,
      factor: plainQuantity(row.factor),
      baseUnitCode: row.base_code,
    };
  }

  // Decision 16: a slug made from the name, or from the SKU when the name has no Latin letter
  // (a Bangla name), else "listing"; then the first of slug, slug-2, slug-3… nobody has. Cut so
  // the number still fits in 100 characters. The unique index has the last word: a race between
  // two adds is a storefront_slug_taken the person can fix in the editor
  private async freeSlug(tx: Transaction, name: string, sku: string): Promise<string> {
    const base = slugFromName(name) || slugFromName(sku) || 'listing';
    const rows = z.array(z.object({ slug: z.string() })).parse(
      await tx.execute(sql`
          SELECT slug FROM storefront_listings
           WHERE tenant_id = ${getTenantId()}::uuid
             AND (slug = ${base} OR slug LIKE ${`${base.slice(0, STOREFRONT_SLUG_MAX - 5)}-%`})`),
    );
    const taken = new Set(rows.map((row) => row.slug));
    for (let n = 1; ; n += 1) {
      const suffix = n === 1 ? '' : `-${String(n)}`;
      const slug = `${base.slice(0, STOREFRONT_SLUG_MAX - suffix.length).replace(/-+$/, '')}${suffix}`;
      if (!taken.has(slug)) return slug;
    }
  }

  private async select(
    tx: Transaction,
    warehouseId: string | null,
    sort: StorefrontListingSort,
    where: SQL,
    rest: SQL,
  ): Promise<Row[]> {
    return z.array(rowSchema).parse(await tx.execute(listingsSql(warehouseId, sort, where, rest)));
  }

  private async load(
    tx: Transaction,
    id: string,
    warehouseId: string | null,
    forUpdate = false,
  ): Promise<Row> {
    const [row] = await this.select(
      tx,
      warehouseId,
      '-updated',
      sql`l.id = ${id}::uuid`,
      forUpdate ? sql`FOR UPDATE OF l` : sql``,
    );
    if (!row) throw notFound('Listing');
    return row;
  }

  private toSummary(row: Row): StorefrontListingSummary {
    const [first] = row.images;
    const regular = regularOf(row.price_override, row.sale_price);
    const priced = regular === null ? null : listingPricing(regular, saleOf(row), new Date());
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      packSize: row.pack_size,
      sku: row.sku,
      categoryId: row.category_id,
      categoryName: row.category_name,
      image: first === undefined ? null : this.images.view(first),
      price: priced?.price ?? null,
      compareAtPrice: priced?.compareAtPrice ?? null,
      inStock: row.in_stock,
      status: row.published_at === null ? 'draft' : 'published',
      publishedAt: row.published_at,
      version: row.version,
      updatedAt: row.updated_at,
    };
  }

  private toListing(row: Row, address: ShopAddress): StorefrontListing {
    return {
      id: row.id,
      product: {
        id: row.product_id,
        name: row.product_name,
        // The stock item as one: archived when its product or this variant is
        status: row.archived ? 'archived' : 'active',
      },
      variant: {
        id: row.variant_id,
        sku: row.sku,
        name: optionsText(row.option_values),
        salePrice: row.sale_price,
      },
      pack:
        row.unit_id === null || row.pack_code === null || row.pack_name === null
          ? null
          : {
              unitId: row.unit_id,
              unitCode: row.pack_code,
              unitName: row.pack_name,
              factor: plainQuantity(row.factor),
              baseUnitCode: row.base_code,
            },
      categoryId: row.category_id,
      slug: row.slug,
      name: row.name,
      packSize: row.pack_size,
      altName: row.alt_name,
      priceOverride: row.price_override,
      sale: saleOf(row),
      badges: row.badges,
      images: row.images.map((image) => this.images.view(image)),
      descriptionSections: row.description_sections,
      seoTitle: row.seo_title,
      seoDescription: row.seo_description,
      inStock: row.in_stock,
      status: row.published_at === null ? 'draft' : 'published',
      publishedAt: row.published_at,
      shopUrl: shopUrl(this.config.storefront, address, `/p/${row.slug}`),
      version: row.version,
      updatedAt: row.updated_at,
    };
  }
}
