import { SHOP_ACCOUNT_CODE_TRIES } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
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
import { storefrontListings } from './storefront.js';
import { tenants } from './tenants.js';

// Step 35a: the accounts of a shop's shoppers. Each belongs to one shop (one workspace) and has
// nothing to do with `users`, the people who run the ERP. The shop's server writes these tables as
// omnivo_shop (migration 0118). An order points here with storefront_orders.shopper_id.

// A SHA-256 or HMAC-SHA256 in lower-case hex, as storefront_orders keeps its own
const HASH_PATTERN = '^[0-9a-f]{64}$';

export const storefrontShoppers = pgTable(
  'storefront_shoppers',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // Lower case (emailSchema), so one address is one account however it was typed. It was proved
    // by the code, so there is no "confirmed" column: a row exists only after a right code
    email: text('email').notNull(),
    // What fills the checkout; NULL until the shopper or their first order gives it
    name: text('name'),
    phone: text('phone'),
    // Decision A8: when the shopper ticked "send me offers"; NULL = not asked or unticked. The
    // moment, not a yes: the shop may have to show when the person agreed
    marketingConsentAt: timestamp('marketing_consent_at', { withTimezone: true }),
    lastSignedInAt: timestamp('last_signed_in_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // A constraint, not an index, for storefront_orders_tenant_id_key's reason: FKs of this same
    // migration point at it
    unique('storefront_shoppers_tenant_id_key').on(table.tenantId, table.id),
    uniqueIndex('storefront_shoppers_email_idx').on(table.tenantId, table.email),
    check(
      'storefront_shoppers_text_check',
      sql`${table.email} = lower(${table.email}) AND char_length(${table.email}) BETWEEN 3 AND 254
        AND char_length(${table.name}) BETWEEN 1 AND 80`,
    ),
    check('storefront_shoppers_phone_check', sql`${table.phone} ~ '^01[3-9][0-9]{8}$'`),
  ],
);

// One sign-in of one browser. Only the token's hash: the token is in the browser's httpOnly cookie
export const storefrontShopperSessions = pgTable(
  'storefront_shopper_sessions',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    shopperId: uuid('shopper_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('storefront_shopper_sessions_token_idx').on(table.tenantId, table.tokenHash),
    index('storefront_shopper_sessions_shopper_idx').on(table.tenantId, table.shopperId),
    foreignKey({
      name: 'storefront_shopper_sessions_shopper_fk',
      columns: [table.tenantId, table.shopperId],
      foreignColumns: [storefrontShoppers.tenantId, storefrontShoppers.id],
    }).onDelete('cascade'),
    check(
      'storefront_shopper_sessions_hash_check',
      sql`${table.tokenHash} ~ '${sql.raw(HASH_PATTERN)}'`,
    ),
  ],
);

// One sign-in code, from "Send me a code" until it is used, has its five wrong tries or is ten
// minutes old. Not a column of the shopper: the first code comes before the account, and a code
// asked for by a stranger must not end the one the real person is typing. The ended rows are
// deleted by the next code asked for in the same shop, so there is no job for them
export const storefrontShopperCodes = pgTable(
  'storefront_shopper_codes',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    // The browser's token (its cookie), hashed: the code works only where it was asked for
    tokenHash: text('token_hash').notNull(),
    email: text('email').notNull(),
    // An HMAC with the API's key, like an order's code: a plain hash of six digits is no secret
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    triesLeft: smallint('tries_left').notNull().default(SHOP_ACCOUNT_CODE_TRIES),
  },
  (table) => [
    uniqueIndex('storefront_shopper_codes_token_idx').on(table.tenantId, table.tokenHash),
    index('storefront_shopper_codes_expiry_idx').on(table.tenantId, table.expiresAt),
    check(
      'storefront_shopper_codes_check',
      sql`${table.tokenHash} ~ '${sql.raw(HASH_PATTERN)}' AND ${table.codeHash} ~ '${sql.raw(HASH_PATTERN)}'
        AND ${table.triesLeft} BETWEEN 1 AND ${sql.raw(String(SHOP_ACCOUNT_CODE_TRIES))}`,
    ),
  ],
);

// A saved delivery address. The checkout's own rules again (storefront_orders' checks), so every
// saved one can be ordered to
export const storefrontShopperAddresses = pgTable(
  'storefront_shopper_addresses',
  {
    id: baseColumns().id,
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    shopperId: uuid('shopper_id').notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    // An id inside storefront_settings.delivery_zones, which is jsonb, so no FK. The owner may
    // delete the zone; the checkout then starts with no zone picked
    zoneId: text('zone_id').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
  },
  (table) => [
    index('storefront_shopper_addresses_shopper_idx').on(table.tenantId, table.shopperId),
    // At most one the checkout starts with
    uniqueIndex('storefront_shopper_addresses_default_idx')
      .on(table.tenantId, table.shopperId)
      .where(sql`${table.isDefault}`),
    foreignKey({
      name: 'storefront_shopper_addresses_shopper_fk',
      columns: [table.tenantId, table.shopperId],
      foreignColumns: [storefrontShoppers.tenantId, storefrontShoppers.id],
    }).onDelete('cascade'),
    check('storefront_shopper_addresses_phone_check', sql`${table.phone} ~ '^01[3-9][0-9]{8}$'`),
    check(
      'storefront_shopper_addresses_text_check',
      sql`char_length(${table.name}) BETWEEN 1 AND 80
        AND char_length(${table.address}) BETWEEN 10 AND 300
        AND char_length(${table.zoneId}) BETWEEN 1 AND 32`,
    ),
  ],
);

// The saved items (the heart of a design with `wishlist`), so they follow the shopper to another
// phone. A listing that is deleted leaves every list
export const storefrontShopperSaved = pgTable(
  'storefront_shopper_saved',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    shopperId: uuid('shopper_id').notNull(),
    listingId: uuid('listing_id').notNull(),
    createdAt: baseColumns().createdAt,
  },
  (table) => [
    primaryKey({
      name: 'storefront_shopper_saved_pkey',
      columns: [table.tenantId, table.shopperId, table.listingId],
    }),
    // Deleting a listing looks here
    index('storefront_shopper_saved_listing_idx').on(table.tenantId, table.listingId),
    foreignKey({
      name: 'storefront_shopper_saved_shopper_fk',
      columns: [table.tenantId, table.shopperId],
      foreignColumns: [storefrontShoppers.tenantId, storefrontShoppers.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'storefront_shopper_saved_listing_fk',
      columns: [table.tenantId, table.listingId],
      foreignColumns: [storefrontListings.tenantId, storefrontListings.id],
    }).onDelete('cascade'),
  ],
);
