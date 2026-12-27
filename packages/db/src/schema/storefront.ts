import {
  LANGUAGE_CODES,
  SHOP_COD_CHECKS,
  SHOP_DESIGN_ID_PATTERN,
  SHOP_ONLINE_CHANNELS,
  SHOP_PAYMENT_METHODS,
  SHOP_SLOT_DAYS_DEFAULT,
  SHOP_SLOT_DAYS_MAX,
  SHOP_SLOTS_MAX,
  SHOP_TEXT_PAGES,
  STOREFRONT_IMAGE_FAILURES,
  STOREFRONT_IMAGE_MAX_PIXELS,
  STOREFRONT_COLLECTION_ITEMS_MAX,
  STOREFRONT_HOME_BLOCKS_MAX,
  STOREFRONT_IMAGE_MIN_SIDE,
  STOREFRONT_SALE_KINDS,
  type ShopBadge,
  type ShopDeliverySlot,
  type ShopDeliveryZone,
  type ShopOnlineChannel,
  type ShopPaymentMethod,
  type StorefrontImage,
  type StorefrontSection,
} from '@omnivo/contracts';
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { attachments } from './attachments.js';
import { productUnits, productVariants } from './products.js';
import { tenants } from './tenants.js';
import { units } from './units.js';
import { warehouses } from './warehouses.js';

// Step 26f: the tenant's online shop (apps/shop), as the ERP keeps it. The shop's pages read it
// through /public/v1 as the omnivo_public role, which sees only what a shopper may see (migration
// 0064). Step 26g's Storefront screens write it as omnivo_app, like every other table. What the
// shopper gets (storefront.ts in the contracts) is worked out from these rows by the API: a price
// from the variant and the sale, HTML from the sections, an address from an image id.

// The rules every slug here follows: the contract's slugParamSchema, so a slug the ERP saves is
// always one the public API's routes accept
const SLUG_PATTERN = '^[a-z0-9]+(-[a-z0-9]+)*$';
// A colour as the shop's CSS takes it. Either case: the contract's hexColorSchema allows both
const HEX_PATTERN = '^#[0-9a-fA-F]{6}$';
// A link the tenant typed: a page of the shop itself or another https site. "//x.com" is not a
// path, so a path's second character is never "/" (the contract's linkSchema)
const LINK_PATTERN = '^(/([^/]|$)|https://)';
// Step 29a: a design id's shape. The same as the contract's SHOP_DESIGN_ID_PATTERN (a string here,
// because sql.raw takes the pattern's text)
const DESIGN_ID_PATTERN = SHOP_DESIGN_ID_PATTERN.source;

// `value ~ 'pattern'`, for the checks. sql.raw, because a CHECK cannot take a bound parameter ($1),
// and drizzle would make one of a plain string. Safe here: the patterns are this file's constants,
// never input
function matches(value: SQLWrapper, pattern: string): SQL {
  return sql`${value} ~ ${sql.raw(`'${pattern}'`)}`;
}

// A jsonb array's length, or NULL when the value is not an array. jsonb_array_length() of an
// object throws (22023) instead of returning false, and Postgres may run both sides of an AND in
// any order, so "jsonb_typeof(x) = 'array' AND jsonb_array_length(x) <= 4" can still throw. With
// this, the length check passes on NULL and the type check beside it refuses the row as a normal
// check_violation, which the API can turn into an error code
function arrayLength(value: SQLWrapper): SQL {
  return sql`CASE WHEN jsonb_typeof(${value}) = 'array' THEN jsonb_array_length(${value}) END`;
}

// One row per workspace that has a shop. The row is made by step 26g's first save, and the shop
// answers once launched_at is set ("Open the shop"); until then its address is a 404, so a
// half-made shop is never on the internet. There is no way to close it again (step 26e: a shop is
// always open).
export const storefrontSettings = pgTable(
  'storefront_settings',
  {
    // One shop per workspace, so the tenant is the key (like tenant_settings)
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id),
    // The shop's own name in its address: "acme" in acme.omnivo.shop. Only the label, never the
    // whole host: dev (acme.localhost), staging and production put a different domain after it
    // (the API's SHOP_BASE_DOMAIN), and the same row works in all of them. Step 26g starts it as
    // the workspace's slug. A custom domain (www.acme.com.bd) is a later step with its own table.
    subdomain: text('subdomain').notNull(),
    // The name in the header and the footer. Its own column, not tenants.name: the shop may trade
    // under another name than the company, and omnivo_public never reads the tenants table
    name: text('name').notNull(),
    language: text('language', { enum: LANGUAGE_CODES }).notNull().default('en'),
    // An uploaded picture (StorefrontImage's id, step 26g); its alt text is the shop's name. NULL:
    // the Omnivo mark is drawn next to the name. Step 26h's Appearance page writes it
    logoImageId: uuid('logo_image_id'),
    // The two colours a tenant may change (CLAUDE.md → Storefront color tokens). The defaults are
    // Figma's. That they keep 4.5:1 between them is checked by step 26g's form, not here: a
    // contrast ratio is arithmetic SQL should not do
    brandColor: text('brand_color').notNull().default('#005859'),
    accentColor: text('accent_color').notNull().default('#b8ef69'),
    // Step 29a: the shop's design (packages/contracts → storefront-designs.ts). The API checks it
    // against SHOP_DESIGN_IDS; the DB checks only its shape, so adding a design needs no migration.
    // Every shop starts on, and stays on, Classic until the tenant picks another (step 29e)
    design: text('design').notNull().default('classic'),
    hotline: text('hotline').notNull(),
    address: text('address').notNull(),
    // One column per network, not a jsonb object: each can then be checked to be https
    facebookUrl: text('facebook_url'),
    instagramUrl: text('instagram_url'),
    xUrl: text('x_url'),
    linkedinUrl: text('linkedin_url'),
    // Where the shop's stock is counted (decision 3) and, from step 27, where its orders are
    // picked. NULL only before the launch: every listing would be out of stock
    defaultWarehouseId: uuid('default_warehouse_id'),
    // The checkout's radio cards ("Inside Dhaka — ৳80"). A list edited as one, read whole by the
    // checkout and the quote, and at most six: a jsonb array, not a table
    deliveryZones: jsonb('delivery_zones').$type<ShopDeliveryZone[]>().notNull().default([]),
    // NULL: never free / any order size. Per the subtotal, like shopCheckoutSettingsSchema
    freeDeliveryFrom: numeric('free_delivery_from', { precision: 19, scale: 4 }),
    minimumOrder: numeric('minimum_order', { precision: 19, scale: 4 }),
    paymentMethods: text('payment_methods', { enum: SHOP_PAYMENT_METHODS })
      .array()
      .$type<ShopPaymentMethod[]>()
      .notNull()
      .default(sql`'{cod}'::text[]`),
    // Step 27b: the service product the sales order's delivery charge line names (decision 4).
    // NULL until the first order with a charge makes "Delivery charge", or the tenant picks one.
    // Both ids, because a sales order line names a variant by its product too (the variant FK
    // below is the lines' own)
    deliveryProductId: uuid('delivery_product_id'),
    deliveryVariantId: uuid('delivery_variant_id'),
    // Step 29b (spotlight): the listing a design shows large on the home page. NULL = the design's
    // own choice. Its FK, (tenant_id, spotlight_listing_id) with ON DELETE SET NULL of this one
    // column, is in migration 0102: drizzle cannot write a column list after SET NULL
    spotlightListingId: uuid('spotlight_listing_id'),
    // The words above it ("Best seller"). NULL = the design's own word
    spotlightEyebrow: text('spotlight_eyebrow'),
    // Step 29d (online_channels): "Pay online" as separate buttons (bKash, Nagad, Card), in
    // SHOP_ONLINE_CHANNELS' order. Empty = the one "Pay online" button, as before. A text[] like
    // payment_methods, not jsonb: it is a short list of fixed words, and the check below can test
    // it with one operator. Kept while the design lacks the feature (decision E2), so a shop that
    // goes back to Bento finds its buttons again
    onlineChannels: text('online_channels', { enum: SHOP_ONLINE_CHANNELS })
      .array()
      .$type<ShopOnlineChannel[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    // Step 29d (delivery_slots): the shop's delivery time slots (shopDeliverySlotSchema), at most
    // SHOP_SLOTS_MAX. A jsonb array like delivery_zones, for the same reason: a short list edited
    // as one and read whole by the checkout. Which zones and hours a slot has is the API's check
    // (its zones must be saved zones, its hours in order); the database checks only the shape
    deliverySlots: jsonb('delivery_slots').$type<ShopDeliverySlot[]>().notNull().default([]),
    // How many days ahead the checkout offers slots: 2 = today and tomorrow
    slotDays: smallint('slot_days').notNull().default(SHOP_SLOT_DAYS_DEFAULT),
    // Step 29d (language_switch): the header offers the other language (the one that is not
    // `language`). Off by default: a shop that writes its pages in one language only would show
    // half its words in the other
    secondLanguageOn: boolean('second_language_on').notNull().default(false),
    // Step 34a: how a Cash on Delivery order is checked before the shop works on it
    // (SHOP_COD_CHECKS). The default is what every shop had before 34a, so a deploy changes no
    // shop (decision S5); the API writes 'call' on a new shop's first save
    codCheck: text('cod_check', { enum: SHOP_COD_CHECKS }).notNull().default('sms_code'),
    // Step 35a (decision A3): shoppers may make an account. Off by default, so the deploy changes no
    // shop; the owner turns it on
    accountsOn: boolean('accounts_on').notNull().default(false),
    // Step 36b: the owner's own line for search engines, on the home page (meta description).
    // NULL: the shop writes one from its name and hotline (36a). In the shop's main language only
    // (decision R2). 1 to 160 characters: about what Google shows before it cuts the line
    seoDescription: text('seo_description'),
    launchedAt: timestamp('launched_at', { withTimezone: true }),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    // One address, one shop, across every workspace: the host lookup reads this index
    uniqueIndex('storefront_settings_subdomain_idx').on(table.subdomain),
    // A DNS label in lower case: 1 to 63 letters, digits and hyphens, never starting or ending
    // with a hyphen. Lower case only, so "Acme" and "acme" can never be two shops
    check(
      'storefront_settings_subdomain_check',
      sql`${table.subdomain} ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'`,
    ),
    check(
      'storefront_settings_colors_check',
      sql`${matches(table.brandColor, HEX_PATTERN)} AND ${matches(table.accentColor, HEX_PATTERN)}`,
    ),
    // Step 29a: SHOP_DESIGN_ID_PATTERN, the shape of an id, not the list of designs
    check('storefront_settings_design_check', sql`${matches(table.design, DESIGN_ID_PATTERN)}`),
    // Each link ends up in an <a href> on every page: never javascript: or plain http
    check(
      'storefront_settings_social_check',
      sql`coalesce(${table.facebookUrl}, 'https://') LIKE 'https://%' AND coalesce(${table.instagramUrl}, 'https://') LIKE 'https://%' AND coalesce(${table.xUrl}, 'https://') LIKE 'https://%' AND coalesce(${table.linkedinUrl}, 'https://') LIKE 'https://%'`,
    ),
    check(
      'storefront_settings_zones_check',
      sql`jsonb_typeof(${table.deliveryZones}) = 'array' AND ${arrayLength(table.deliveryZones)} <= 6`,
    ),
    check(
      'storefront_settings_amounts_check',
      sql`coalesce(${table.freeDeliveryFrom}, 1) > 0 AND coalesce(${table.minimumOrder}, 1) > 0`,
    ),
    // At least one way to pay, or no order can be placed
    check('storefront_settings_payment_check', sql`cardinality(${table.paymentMethods}) >= 1`),
    // Step 36b: never an empty string (empty is NULL) and never longer than the form allows. The
    // API trims it and folds line breaks first; this is the last net for a script that skips it
    check(
      'storefront_settings_seo_description_check',
      sql`${table.seoDescription} IS NULL OR char_length(${table.seoDescription}) BETWEEN 1 AND 160`,
    ),
    // A launched shop can sell: it counts stock somewhere and delivers somewhere. Before the
    // launch the tenant may save the form half-filled
    check(
      'storefront_settings_launch_check',
      sql`${table.launchedAt} IS NULL OR (${table.defaultWarehouseId} IS NOT NULL AND ${arrayLength(table.deliveryZones)} >= 1)`,
    ),
    // A warehouse of this workspace. No ON DELETE: warehouses are archived, never deleted
    foreignKey({
      name: 'storefront_settings_warehouse_fk',
      columns: [table.tenantId, table.defaultWarehouseId],
      foreignColumns: [warehouses.tenantId, warehouses.id],
    }),
    // Step 26h: the logo is a photo of this workspace. The pair, so another workspace's photo id is
    // refused here whatever the API checks first. No ON DELETE: a photo in use as the logo cannot
    // be deleted (the later unused-photo cleanup must skip it anyway). NULL skips the check, as in
    // every composite FK here. storefrontImages is defined further down; drizzle reads this list
    // only after the whole file has run
    // A variant of this workspace. A composite FK is skipped when any of its columns is NULL, so
    // the check makes the two ids go together: a product id alone would skip the FK and name
    // nothing. Whether it is an active service is the API's rule (27b.3): a product can be
    // archived later, and the next order then says so instead of failing here
    foreignKey({
      name: 'storefront_settings_delivery_variant_fk',
      columns: [table.tenantId, table.deliveryProductId, table.deliveryVariantId],
      foreignColumns: [productVariants.tenantId, productVariants.productId, productVariants.id],
    }),
    check(
      'storefront_settings_delivery_check',
      sql`(${table.deliveryProductId} IS NULL) = (${table.deliveryVariantId} IS NULL)`,
    ),
    // Step 29b: NULL passes (char_length(NULL) is NULL); '' is not a word, so the API saves NULL
    check(
      'storefront_settings_spotlight_eyebrow_check',
      sql`char_length(${table.spotlightEyebrow}) BETWEEN 1 AND 30`,
    ),
    // Step 29d: only the channels the contracts know. `<@` is "every item is in this list", so
    // an empty array passes. Duplicates are not checked: the API writes the list in
    // SHOP_ONLINE_CHANNELS' order with each channel once (storefrontSettingsInputSchema)
    check(
      'storefront_settings_online_channels_check',
      sql`${table.onlineChannels} <@ ARRAY[${sql.raw(SHOP_ONLINE_CHANNELS.map((c) => `'${c}'`).join(', '))}]::text[]`,
    ),
    // arrayLength() for the reason above its definition
    check(
      'storefront_settings_slots_check',
      sql`jsonb_typeof(${table.deliverySlots}) = 'array' AND ${arrayLength(table.deliverySlots)} <= ${sql.raw(String(SHOP_SLOTS_MAX))}`,
    ),
    check(
      'storefront_settings_slot_days_check',
      sql`${table.slotDays} BETWEEN 1 AND ${sql.raw(String(SHOP_SLOT_DAYS_MAX))}`,
    ),
    check(
      'storefront_settings_cod_check_check',
      sql`${table.codCheck} IN (${sql.raw(SHOP_COD_CHECKS.map((c) => `'${c}'`).join(', '))})`,
    ),
    foreignKey({
      name: 'storefront_settings_logo_fk',
      columns: [table.tenantId, table.logoImageId],
      foreignColumns: [storefrontImages.tenantId, storefrontImages.id],
    }),
  ],
);

// The shop's own categories (decision: not the product categories). The ERP groups products the
// way its stock is kept ("Tablets", "Syrups"); a shop groups them the way people shop ("Diabetic
// care"). A tree, like product_categories, in the tenant's own order.
export const storefrontCategories = pgTable(
  'storefront_categories',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // NULL = a top category (the filter row's chips)
    parentId: uuid('parent_id'),
    // /c/<slug>. Unique in the whole shop, not only among siblings: the address has no parent in it
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    // The order among siblings, smallest first; ties by name. Not unique: a reorder then writes
    // only the rows that moved
    position: smallint('position').notNull().default(0),
    // Step 29b (alt_names): a second name under the name, for example in Bangla. NULL = none
    altName: text('alt_name'),
    // Step 29b (category_icons): keys of SHOP_CATEGORY_ICONS and SHOP_TINTS (contracts). No CHECK
    // on the lists: the API refuses an unknown key on save and a read maps one to null, so a key
    // added later needs no migration and a key removed later never makes an old row fail
    icon: text('icon'),
    tint: text('tint'),
    // Step 32 (K5): the ERP product category whose products a bulk "Add to shop" puts here. NULL =
    // none, and the name decides. Its FK, (tenant_id, product_category_id) with ON DELETE SET NULL
    // of this one column, is in migration 0115, like the spotlight's: drizzle cannot write a column
    // list after SET NULL
    productCategoryId: uuid('product_category_id'),
  },
  (table) => [
    uniqueIndex('storefront_categories_slug_idx').on(table.tenantId, table.slug),
    // Two "Tea" side by side would be two chips with one name. COALESCE as in product_categories:
    // NULLs never collide in a unique index
    uniqueIndex('storefront_categories_sibling_name_idx').on(
      table.tenantId,
      sql`coalesce(${table.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`lower(${table.name})`,
    ),
    // The target of the parent FK and of the listings' category FK
    uniqueIndex('storefront_categories_tenant_id_idx').on(table.tenantId, table.id),
    index('storefront_categories_tenant_parent_idx').on(table.tenantId, table.parentId),
    // Step 32: one product category fills at most one shop category. Partial: most rows have no link
    uniqueIndex('storefront_categories_product_category_idx')
      .on(table.tenantId, table.productCategoryId)
      .where(sql`${table.productCategoryId} IS NOT NULL`),
    // A category with children cannot be deleted (no ON DELETE): step 26g says so in words
    foreignKey({
      name: 'storefront_categories_parent_fk',
      columns: [table.tenantId, table.parentId],
      foreignColumns: [table.tenantId, table.id],
    }),
    check('storefront_categories_parent_not_self', sql`${table.parentId} <> ${table.id}`),
    check(
      'storefront_categories_slug_check',
      sql`${matches(table.slug, SLUG_PATTERN)} AND char_length(${table.slug}) <= 100`,
    ),
    // Step 26h: /c/all is the shop's "All Products" page, so a category called "all" could never
    // be opened, and a banner's "Links to: a category" could not tell the two apart. Its own check,
    // not one more AND in the one above, so the API can answer storefront_slug_reserved by name
    check('storefront_categories_slug_reserved_check', sql`${table.slug} <> 'all'`),
    // Step 29b: 1 to 80 characters. '' is not a name (the contract's .min(1)), so "no second name"
    // is NULL, which passes: char_length(NULL) is NULL, and a CHECK lets NULL through
    check(
      'storefront_categories_alt_name_check',
      sql`char_length(${table.altName}) BETWEEN 1 AND 80`,
    ),
  ],
);

// A variant on sale in the shop: its page, its card and what the cart buys. The stock item stays
// the ERP's (product_variants); the listing adds what only a shop needs. Its price is the variant's
// sale_price unless price_override says otherwise (decision 2).
export const storefrontListings = pgTable(
  'storefront_listings',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // Both, for the composite FK below: a variant of THIS product of THIS workspace. product_id
    // also lets omnivo_public's policy on products find the listed ones without a join
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id').notNull(),
    // Step 43: the pack it sells ("Box of 42"), one of the product's product_units. NULL = the
    // product's base unit, as every listing before step 43. The price is per pack then; the stock
    // stays in the base unit
    unitId: uuid('unit_id'),
    categoryId: uuid('category_id').notNull(),
    slug: text('slug').notNull(),
    // The name a shopper reads ("Himalaya Neem Face Wash"), not the ERP's ("HIM-NFW-150"). Step
    // 26g starts it from the product's name and the variant's options
    name: text('name').notNull(),
    // Words under the name ("150ml"); '' = none
    packSize: text('pack_size').notNull().default(''),
    // Step 29b (alt_names): a second name under the name, as on a category. NULL = none
    altName: text('alt_name'),
    // NULL = the variant's sale_price (decision 2)
    priceOverride: numeric('price_override', { precision: 19, scale: 4 }),
    // The sale as the tenant typed it (StorefrontSale): all NULL = no sale. listingPricing() turns
    // it into the shop's price, struck-out price and ribbon at the moment of the request
    saleKind: text('sale_kind', { enum: STOREFRONT_SALE_KINDS }),
    // A percent (1–99) or taka, to the paisa
    saleValue: numeric('sale_value', { precision: 19, scale: 4 }),
    saleStartsAt: timestamp('sale_starts_at', { withTimezone: true }),
    // Exclusive (decision 11): at this moment the sale is over
    saleEndsAt: timestamp('sale_ends_at', { withTimezone: true }),
    badges: text('badges')
      .array()
      .$type<ShopBadge[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    // At most four (STOREFRONT_IMAGES_MAX); the first is the card's. A jsonb array of
    // StorefrontImage, not a table: the four are saved and read together, in their order
    images: jsonb('images').$type<StorefrontImage[]>().notNull().default([]),
    // The description as sections (decision 8), never HTML. The API escapes and renders them
    descriptionSections: jsonb('description_sections')
      .$type<StorefrontSection[]>()
      .notNull()
      .default([]),
    // NULL = the name / the start of the first section (decision 14)
    seoTitle: text('seo_title'),
    seoDescription: text('seo_description'),
    // NULL = a draft the shop never shows. Also the "Newest" sort: the time it went on sale
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('storefront_listings_slug_idx').on(table.tenantId, table.slug),
    // One listing per variant and unit (step 43): the piece once, and each pack once. NULLS NOT
    // DISTINCT, so two listings of the base unit (NULL) still clash. Also what omnivo_public's
    // policy on product_variants looks up
    unique('storefront_listings_variant_unit_key')
      .on(table.tenantId, table.variantId, table.unitId)
      .nullsNotDistinct(),
    // The target of the collection items' FK
    uniqueIndex('storefront_listings_tenant_id_idx').on(table.tenantId, table.id),
    // omnivo_public's policy on products
    index('storefront_listings_product_idx').on(table.tenantId, table.productId),
    // /c/<slug>, and what Postgres uses to check the category FK on delete
    index('storefront_listings_category_idx').on(table.tenantId, table.categoryId),
    // /c/all, newest first: only the published ones are ever listed, so only they are indexed
    index('storefront_listings_published_idx')
      .on(table.tenantId, table.publishedAt.desc())
      .where(sql`${table.publishedAt} IS NOT NULL`),
    // The search's trigram index on lower(name) is in migration 0064, like the products' (0020):
    // drizzle cannot write an operator class on an expression
    // No ON DELETE: a listed product cannot be deleted. The products API turns this FK's error
    // into product_in_use (step 26f.3 adds it to VARIANT_IN_USE), and the tenant archives it
    foreignKey({
      name: 'storefront_listings_variant_fk',
      columns: [table.tenantId, table.productId, table.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.productId, productVariants.id],
    }),
    // Step 43: the unit is one of THIS product's packs. The migration makes it DEFERRABLE INITIALLY
    // DEFERRED (drizzle cannot write that): a product's save deletes its product_units and writes
    // them again, so the check waits for the commit. replaceUnits() refuses to drop a listed pack
    // before that, with words (product_unit_in_shop)
    foreignKey({
      name: 'storefront_listings_product_unit_fk',
      columns: [table.tenantId, table.productId, table.unitId],
      foreignColumns: [productUnits.tenantId, productUnits.productId, productUnits.unitId],
    }),
    // A category with listings cannot be deleted either
    foreignKey({
      name: 'storefront_listings_category_fk',
      columns: [table.tenantId, table.categoryId],
      foreignColumns: [storefrontCategories.tenantId, storefrontCategories.id],
    }),
    check(
      'storefront_listings_slug_check',
      sql`${matches(table.slug, SLUG_PATTERN)} AND char_length(${table.slug}) <= 100`,
    ),
    // Zero is no price: a free product is not something a shop lists
    check(
      'storefront_listings_price_check',
      sql`${table.priceOverride} IS NULL OR ${table.priceOverride} > 0`,
    ),
    // storefrontSaleSchema again, so a row the API did not write can still never hold a sale
    // listingPricing() cannot read: a kind with its value, dates only with a sale, a whole percent
    // from 1 to 99, an amount above zero, and an end after the start
    check(
      'storefront_listings_sale_check',
      sql`(${table.saleKind} IS NULL) = (${table.saleValue} IS NULL)
        AND (${table.saleKind} IS NOT NULL OR (${table.saleStartsAt} IS NULL AND ${table.saleEndsAt} IS NULL))
        AND (${table.saleValue} IS NULL OR ${table.saleValue} > 0)
        AND (${table.saleKind} IS DISTINCT FROM 'percent' OR (${table.saleValue} = trunc(${table.saleValue}) AND ${table.saleValue} <= 99))
        AND (${table.saleStartsAt} IS NULL OR ${table.saleEndsAt} IS NULL OR ${table.saleStartsAt} < ${table.saleEndsAt})`,
    ),
    check(
      'storefront_listings_images_check',
      sql`jsonb_typeof(${table.images}) = 'array' AND ${arrayLength(table.images)} <= 4`,
    ),
    // A card always has a photo (shopListingSchema.images.min(1)): a draft may wait for one, a
    // published listing may not
    check(
      'storefront_listings_published_check',
      sql`${table.publishedAt} IS NULL OR ${arrayLength(table.images)} >= 1`,
    ),
    check(
      'storefront_listings_sections_check',
      sql`jsonb_typeof(${table.descriptionSections}) = 'array' AND ${arrayLength(table.descriptionSections)} <= 12`,
    ),
    // The contract's seo limits: a longer title would fail shopProductSchema on every request
    check(
      'storefront_listings_seo_check',
      sql`coalesce(char_length(${table.seoTitle}), 1) BETWEEN 1 AND 120 AND coalesce(char_length(${table.seoDescription}), 0) <= 300`,
    ),
    // Step 29b: the same rule as the category's second name
    check(
      'storefront_listings_alt_name_check',
      sql`char_length(${table.altName}) BETWEEN 1 AND 80`,
    ),
  ],
);

// The photos and the description of a deleted listing, kept with the variant and the unit it sold.
// Adding the same variant and unit to the shop again puts them on the new draft and deletes the
// row, so each pair is in one of the two tables
export const storefrontKeptListings = pgTable(
  'storefront_kept_listings',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    productId: uuid('product_id').notNull(),
    variantId: uuid('variant_id').notNull(),
    // Step 43: the pack the listing sold, NULL = the base unit
    unitId: uuid('unit_id'),
    images: jsonb('images').$type<StorefrontImage[]>().notNull(),
    descriptionSections: jsonb('description_sections').$type<StorefrontSection[]>().notNull(),
    createdAt: baseColumns().createdAt,
  },
  (table) => [
    // Not a primary key: unit_id may be NULL
    unique('storefront_kept_listings_variant_unit_key')
      .on(table.tenantId, table.variantId, table.unitId)
      .nullsNotDistinct(),
    // Cascade, unlike a listing: what is kept never stops a product from being deleted
    foreignKey({
      name: 'storefront_kept_listings_variant_fk',
      columns: [table.tenantId, table.productId, table.variantId],
      foreignColumns: [productVariants.tenantId, productVariants.productId, productVariants.id],
    }).onDelete('cascade'),
    // The unit, not the product's pack: a product's save writes its packs again, and a cascade from
    // there would empty this table
    foreignKey({
      name: 'storefront_kept_listings_unit_fk',
      columns: [table.tenantId, table.unitId],
      foreignColumns: [units.tenantId, units.id],
    }).onDelete('cascade'),
    check(
      'storefront_kept_listings_images_check',
      sql`jsonb_typeof(${table.images}) = 'array' AND ${arrayLength(table.images)} <= 4`,
    ),
    check(
      'storefront_kept_listings_sections_check',
      sql`jsonb_typeof(${table.descriptionSections}) = 'array' AND ${arrayLength(table.descriptionSections)} <= 12`,
    ),
  ],
);

// The home page's pictures: the one hero at the top (kind 'hero'), the picture-only banners
// between the rows (kind 'image') and, from step 29b, the small bento tiles some designs draw beside
// the hero (kind 'tile'). One table for all three: they share the link, and the words and pictures
// each kind has are columns the checks below keep on that kind only.
export const storefrontBanners = pgTable(
  'storefront_banners',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // Drizzle's enum is only a TypeScript type here, not a DB enum: adding 'tile' changes no SQL
    kind: text('kind', { enum: ['hero', 'image', 'tile'] }).notNull(),
    // Step 33: how the shop draws a hero. 'panel' is Figma's slanted panel with the words beside a
    // product picture; 'picture' is one full picture with its words in it. Only a hero may be
    // 'picture' (the layout check below). A picture hero still keeps its words and colors (the kind
    // check is unchanged), so an old shop that does not know 'picture' still parses it
    layout: text('layout', { enum: ['panel', 'picture'] })
      .notNull()
      .default('panel'),
    href: text('href').notNull(),
    // Desktop and phone draw a banner differently (CLAUDE.md → Hero banner), so each has its own
    // picture. StorefrontImage objects. Step 29b: NULL on a tile (it has one tile_image, or none);
    // the images check below still requires both on a hero and an image banner
    desktopImage: jsonb('desktop_image').$type<StorefrontImage>(),
    phoneImage: jsonb('phone_image').$type<StorefrontImage>(),
    // The hero's and the tile's words and colours (heroBannerSchema); NULL on an image banner,
    // whose words are part of its picture
    headline: text('headline'),
    line: text('line'),
    eyebrow: text('eyebrow'),
    buttonLabel: text('button_label'),
    backgroundColor: text('background_color'),
    panelColor: text('panel_color'),
    buttonColor: text('button_color'),
    buttonTextColor: text('button_text_color'),
    // Step 29b (tiles): the tile's words on its background_color. That they keep 4.5:1 is the
    // API's check (contrastRatio), like the hero's colours
    textColor: text('text_color'),
    // Step 29b: a tile's picture, and the hero's square picture in a design that draws the hero as
    // a tile (Bento). StorefrontImage; NULL = none
    tileImage: jsonb('tile_image').$type<StorefrontImage>(),
    // Step 29b (spotlight): a part of the hero's headline drawn in highlight_color. The API checks
    // that it is a part of the headline, and that the colour keeps 3:1 on the panel
    headlineHighlight: text('headline_highlight'),
    highlightColor: text('highlight_color'),
  },
  (table) => [
    // The home blocks' FK
    uniqueIndex('storefront_banners_tenant_id_idx').on(table.tenantId, table.id),
    // The home page has one hero (shopHomeSchema.hero)
    uniqueIndex('storefront_banners_hero_idx')
      .on(table.tenantId)
      .where(sql`${table.kind} = 'hero'`),
    check('storefront_banners_href_check', matches(table.href, LINK_PATTERN)),
    // Step 33: the two layouts, and 'picture' on a hero only. A picture banner is a picture already
    // and a tile has none to fill, so the value would never change how they are drawn
    check(
      'storefront_banners_layout_check',
      sql`${table.layout} IN ('panel', 'picture')
        AND (${table.kind} = 'hero' OR ${table.layout} = 'panel')`,
    ),
    // Step 29b: a tile has neither picture; a hero and an image banner have both, as objects. IS
    // NOT NULL is needed: jsonb_typeof(NULL) is NULL, and a CHECK lets NULL through, so without it
    // a hero with no picture would pass. Migration 0101 writes it as drizzle generates it
    check(
      'storefront_banners_images_check',
      sql`(${table.kind} = 'tile' AND ${table.desktopImage} IS NULL AND ${table.phoneImage} IS NULL)
        OR (${table.kind} <> 'tile' AND ${table.desktopImage} IS NOT NULL AND ${table.phoneImage} IS NOT NULL
          AND jsonb_typeof(${table.desktopImage}) = 'object' AND jsonb_typeof(${table.phoneImage}) = 'object')`,
    ),
    check(
      'storefront_banners_tile_image_check',
      sql`${table.tileImage} IS NULL OR jsonb_typeof(${table.tileImage}) = 'object'`,
    ),
    // Three exact cases, one per kind: what the kind has and what it must not have. A stray value
    // on the wrong kind would never show, and the ERP's form would offer to edit words nobody sees.
    // A hero has its headline, its button and all four colours (line, eyebrow, the tile picture and
    // the highlight are optional), never a tile's text colour, and the highlight and its colour
    // come together: a highlight with no colour cannot be drawn. An image banner has none of the
    // words. A tile has its headline and its two colours (eyebrow and tile_image are optional),
    // none of the hero's button, panel or highlight. href is NOT NULL for every kind already.
    // Step 29b renamed it from storefront_banners_hero_check: it covers three kinds now
    check(
      'storefront_banners_kind_check',
      sql`(${table.kind} = 'hero'
            AND num_nonnulls(${table.headline}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}) = 6
            AND ${table.textColor} IS NULL
            AND (${table.headlineHighlight} IS NULL) = (${table.highlightColor} IS NULL))
        OR (${table.kind} = 'image'
            AND num_nonnulls(${table.headline}, ${table.line}, ${table.eyebrow}, ${table.buttonLabel}, ${table.backgroundColor}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}, ${table.textColor}, ${table.tileImage}, ${table.headlineHighlight}, ${table.highlightColor}) = 0)
        OR (${table.kind} = 'tile'
            AND num_nonnulls(${table.headline}, ${table.backgroundColor}, ${table.textColor}) = 3
            AND num_nonnulls(${table.line}, ${table.buttonLabel}, ${table.panelColor}, ${table.buttonColor}, ${table.buttonTextColor}, ${table.headlineHighlight}, ${table.highlightColor}) = 0)`,
    ),
    check(
      'storefront_banners_colors_check',
      // NULL passes (a regex on NULL is NULL, which a CHECK lets through): the kind check above says
      // which ones must be there
      sql`${matches(table.backgroundColor, HEX_PATTERN)} AND ${matches(table.panelColor, HEX_PATTERN)} AND ${matches(table.buttonColor, HEX_PATTERN)} AND ${matches(table.buttonTextColor, HEX_PATTERN)} AND ${matches(table.textColor, HEX_PATTERN)} AND ${matches(table.highlightColor, HEX_PATTERN)}`,
    ),
  ],
);

// A row of hand-picked listings on the home page ("Refresh with Himalaya")
export const storefrontCollections = pgTable(
  'storefront_collections',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    title: text('title').notNull(),
    // Step 29b (collection_subtitles): a line under the title ("Most loved this week"). NULL = none
    subtitle: text('subtitle'),
    // 'fire': the flame after "Hot & Trending Right Now"; NULL = no icon
    icon: text('icon', { enum: ['fire'] }),
  },
  (table) => [
    uniqueIndex('storefront_collections_tenant_id_idx').on(table.tenantId, table.id),
    // Step 29b: NULL passes; '' is not a subtitle, so the API saves NULL
    check(
      'storefront_collections_subtitle_check',
      sql`char_length(${table.subtitle}) BETWEEN 1 AND 60`,
    ),
  ],
);

// The listings of a collection, in their order. A save replaces all of a collection's rows (like
// report_schedule_recipients), so the unique position never gets in the way of a reorder.
export const storefrontCollectionItems = pgTable(
  'storefront_collection_items',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    collectionId: uuid('collection_id').notNull(),
    listingId: uuid('listing_id').notNull(),
    // 1 = first in the row
    position: smallint('position').notNull(),
  },
  (table) => [
    // Each listing once per row
    primaryKey({
      name: 'storefront_collection_items_pkey',
      columns: [table.tenantId, table.collectionId, table.listingId],
    }),
    uniqueIndex('storefront_collection_items_position_idx').on(
      table.tenantId,
      table.collectionId,
      table.position,
    ),
    // A listing's rows, for the cascade below
    index('storefront_collection_items_listing_idx').on(table.tenantId, table.listingId),
    foreignKey({
      name: 'storefront_collection_items_collection_fk',
      columns: [table.tenantId, table.collectionId],
      foreignColumns: [storefrontCollections.tenantId, storefrontCollections.id],
    }).onDelete('cascade'),
    // A deleted listing leaves every row it was in. An unpublished one stays in the row and
    // comes back when it is published again: omnivo_public simply does not see it meanwhile
    foreignKey({
      name: 'storefront_collection_items_listing_fk',
      columns: [table.tenantId, table.listingId],
      foreignColumns: [storefrontListings.tenantId, storefrontListings.id],
    }).onDelete('cascade'),
    // Step 26h: at most 24 listings in a row (the public API shows no more). The positions are
    // 1, 2, 3… with no gaps (a save writes them all) and unique, so a cap on the position is a cap on
    // the count, which a CHECK cannot count by itself
    check(
      'storefront_collection_items_position_check',
      sql`${table.position} BETWEEN 1 AND ${sql.raw(String(STOREFRONT_COLLECTION_ITEMS_MAX))}`,
    ),
  ],
);

// What the home page shows under the hero and the featured grid, top to bottom: each block is an
// image banner or a collection (shopHomeSchema.blocks). A save replaces all of a shop's rows.
export const storefrontHomeBlocks = pgTable(
  'storefront_home_blocks',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    position: smallint('position').notNull(),
    // Exactly one of the two. The banner is an image banner: the API refuses the hero here (one
    // column of a composite FK cannot say "kind = image", and a trigger for it is not worth it)
    bannerId: uuid('banner_id'),
    collectionId: uuid('collection_id'),
  },
  (table) => [
    primaryKey({
      name: 'storefront_home_blocks_pkey',
      columns: [table.tenantId, table.position],
    }),
    // Each banner and each collection once on the page. Partial: the other column is NULL
    uniqueIndex('storefront_home_blocks_banner_idx')
      .on(table.tenantId, table.bannerId)
      .where(sql`${table.bannerId} IS NOT NULL`),
    uniqueIndex('storefront_home_blocks_collection_idx')
      .on(table.tenantId, table.collectionId)
      .where(sql`${table.collectionId} IS NOT NULL`),
    // Deleting a banner or a collection takes it off the page
    foreignKey({
      name: 'storefront_home_blocks_banner_fk',
      columns: [table.tenantId, table.bannerId],
      foreignColumns: [storefrontBanners.tenantId, storefrontBanners.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'storefront_home_blocks_collection_fk',
      columns: [table.tenantId, table.collectionId],
      foreignColumns: [storefrontCollections.tenantId, storefrontCollections.id],
    }).onDelete('cascade'),
    check(
      'storefront_home_blocks_one_check',
      sql`num_nonnulls(${table.bannerId}, ${table.collectionId}) = 1`,
    ),
    // Step 26h: at most 12 blocks on the home page, the same way as the collection's 24 above
    check(
      'storefront_home_blocks_position_check',
      sql`${table.position} BETWEEN 1 AND ${sql.raw(String(STOREFRONT_HOME_BLOCKS_MAX))}`,
    ),
  ],
);

// The footer's four text pages. A page the tenant has not written has no row (the shop shows "page
// not found"); updated_at is the "Last updated" date under its title.
export const storefrontPages = pgTable(
  'storefront_pages',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    slug: text('slug', { enum: SHOP_TEXT_PAGES }).notNull(),
    sections: jsonb('sections').$type<StorefrontSection[]>().notNull(),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    primaryKey({ name: 'storefront_pages_pkey', columns: [table.tenantId, table.slug] }),
    // A page with no section would be an empty card under its title
    check(
      'storefront_pages_sections_check',
      sql`jsonb_typeof(${table.sections}) = 'array' AND ${arrayLength(table.sections)} BETWEEN 1 AND 12`,
    ),
  ],
);

// Step 29b (8.8): a design's own options for one shop (Bento's promise cards), as one JSON object
// per shop and design. One row per pair, not a column on storefront_settings: a shop that tries
// Bento and goes back to Classic keeps its Bento settings for the next time. Only options that make
// sense for one design go here; shared data gets its own columns, and a reference to a row gets a
// column with a foreign key, never an id inside this JSON.
export const storefrontDesignSettings = pgTable(
  'storefront_design_settings',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // A design id (SHOP_DESIGN_IDS). Like storefront_settings.design, only its shape is checked
    design: text('design').notNull(),
    // unknown, not a design's type: the row may hold a shape an older or a newer version wrote,
    // and only the design's Zod schema (SHOP_DESIGNS[id].settings, with .catch) may say what it is
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    // The save's version check, as on every row the ERP edits
    version: baseColumns().version,
  },
  (table) => [
    // No id column: the pair is the key, and the save writes by it (ON CONFLICT)
    primaryKey({
      name: 'storefront_design_settings_pkey',
      columns: [table.tenantId, table.design],
    }),
    // The same pattern as storefront_settings_design_check, from the one constant, so the two can
    // never differ
    check('storefront_design_settings_design_check', matches(table.design, DESIGN_ID_PATTERN)),
    check(
      'storefront_design_settings_settings_check',
      sql`jsonb_typeof(${table.settings}) = 'object'`,
    ),
  ],
);

// Which design the Omnivo team gave a workspace (step 42; before it, which ones it could pick from).
// At most one row, and no row = Classic. A new shop starts on it; once the shop is set up,
// storefront_settings.design is the design it draws. Only the team writes here, from the console (as
// omnivo_platform); the ERP only reads it (migration 0108), so a workspace can never give itself a
// design, like tenant_subscriptions.
export const storefrontDesignGrants = pgTable(
  'storefront_design_grants',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // A design id. Only its shape is checked, like storefront_settings.design: the list of designs
    // is in the code, so a new design needs no migration. A row naming a design this code does not
    // know gives Classic (assignedDesignOf() in the contracts)
    design: text('design').notNull(),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
    // The staff member's user id. No foreign key, like every created_by: the grant outlives the
    // account, and platform_audit_logs keeps who did it with the rest of the history
    grantedBy: uuid('granted_by').notNull(),
  },
  (table) => [
    // The pair is the key: a second grant of the same design finds the row (ON CONFLICT DO
    // NOTHING), so two clicks or two tabs never make two rows
    primaryKey({ name: 'storefront_design_grants_pkey', columns: [table.tenantId, table.design] }),
    check('storefront_design_grants_design_check', matches(table.design, DESIGN_ID_PATTERN)),
  ],
);

// Step 26g: what the image job made of an uploaded photo. The photo itself is an attachment
// (purpose storefront_image), uploaded and confirmed like any other; this row starts when the
// upload is confirmed and the job is queued, in the same transaction. Before that there is no row,
// and the screens call the photo "uploading". Its own table, not more columns on attachments: a
// receipt's scan has no width and no job, and "ready" on attachments keeps one meaning for every
// purpose (the file is confirmed). StorefrontImage.id is this id, and so the attachment's.
export const storefrontImages = pgTable(
  'storefront_images',
  {
    // The attachment's id, never a new one: the files are under storefront/<id>/ and the forms
    // save this id, so one id names the photo everywhere. No default on purpose
    id: uuid('id').primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    status: text('status', { enum: ['processing', 'ready', 'failed'] })
      .notNull()
      .default('processing'),
    // Why the job could not use it, as the error code the screen shows (errors.*)
    failureCode: text('failure_code', { enum: STOREFRONT_IMAGE_FAILURES }),
    // The original's size after the EXIF rotation, so a phone's portrait photo is taller than wide
    width: integer('width'),
    height: integer('height'),
    createdAt: baseColumns().createdAt,
    // When the job finished, either way
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    // Step 26h: the target of the logo's FK in storefront_settings. A composite FK needs a unique
    // index on exactly its columns; the primary key on id alone is not one
    uniqueIndex('storefront_images_tenant_id_idx').on(table.tenantId, table.id),
    // The photo is this workspace's attachment. The pair, not the id alone: another workspace's
    // attachment id is refused here too, whatever the API checks first. CASCADE: the row only
    // describes its attachment, so the later unused-photo cleanup deletes the attachment alone
    foreignKey({
      name: 'storefront_images_attachment_fk',
      columns: [table.tenantId, table.id],
      foreignColumns: [attachments.tenantId, attachments.id],
    }).onDelete('cascade'),
    // Each state has exactly its own fields, one line per state like pos_shifts_status_check, so
    // a status or a code the list does not know is refused too: a code only when failed, a size
    // only when ready, a finish time unless still processing. The screen's union
    // (storefrontUploadSchema) can then be read straight from a row, with no "ready but no width"
    // case to guess about. "failure_code IS NOT NULL" before the IN is not extra: NULL IN (…) is
    // NULL, not false, and a CHECK passes on NULL, so without it a failed row with no code got in
    check(
      'storefront_images_state_check',
      sql`(${table.status} = 'processing' AND ${table.failureCode} IS NULL AND ${table.width} IS NULL AND ${table.height} IS NULL AND ${table.processedAt} IS NULL)
        OR (${table.status} = 'ready' AND ${table.failureCode} IS NULL AND ${table.width} IS NOT NULL AND ${table.height} IS NOT NULL AND ${table.processedAt} IS NOT NULL)
        OR (${table.status} = 'failed' AND ${table.failureCode} IS NOT NULL AND ${table.failureCode} IN (${sql.raw(STOREFRONT_IMAGE_FAILURES.map((code) => `'${code}'`).join(', '))}) AND ${table.width} IS NULL AND ${table.height} IS NULL AND ${table.processedAt} IS NOT NULL)`,
    ),
    // The job's limits again, so a ready photo is always one the shop's cards can show
    check(
      'storefront_images_size_check',
      sql`${table.width} IS NULL OR (
        ${table.width} >= ${sql.raw(String(STOREFRONT_IMAGE_MIN_SIDE))}
        AND ${table.height} >= ${sql.raw(String(STOREFRONT_IMAGE_MIN_SIDE))}
        AND ${table.width}::bigint * ${table.height} <= ${sql.raw(String(STOREFRONT_IMAGE_MAX_PIXELS))})`,
    ),
  ],
);
