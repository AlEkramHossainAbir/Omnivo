import {
  MAX_PLAN_BULLETS,
  MAX_PLAN_LIMIT,
  PLAN_AUDIENCE_MAX,
  PLAN_BADGE_MAX,
  PLAN_CURRENCIES,
  PLAN_INTERVALS,
  PLAN_NAME_MAX,
  PLAN_PRODUCT_TYPES,
  PLAN_RELEASE_NOTE_MAX,
  type LocalizedText,
  type PlanFeatureKey,
  type PlanSnapshot,
} from '@omnivo/contracts';
import { sql, type SQL } from 'drizzle-orm';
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
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';

// Step 23a: what Omnivo sells — its plans, modules and add-ons ("products"), their prices, what
// each one gives a workspace, and the releases the website shows (decisions 2–7).
//
// No tenant_id anywhere here: these rows belong to the platform, not to a workspace, so there is
// no row-level security to write. They are guarded by grants instead: migration 0091 takes every
// right on them away from omnivo_app (the ERP's role) and gives the console's role,
// omnivo_platform, only the rights its routes need. A bug in a workspace's screen therefore
// cannot read or change a price, and a bug in the console cannot touch a workspace.

// A list from the contracts as SQL. Written by code only, never by a person, so sql.raw is safe
// here (as in storefront-payouts.ts). Numbers go in the same way: a parameter ($1) is not allowed
// in a CHECK, and a limit changed in the contracts then makes drizzle-kit write the new check
function sqlList(values: readonly string[]): SQL {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}
function sqlNumber(value: number): SQL {
  return sql.raw(String(value));
}

// English is required and trimmed by the schema (localizedText); Bangla is NULL when empty, never
// ''. The checks repeat the contract's lengths so a bug in the API cannot store a 10,000-letter
// name that the console's form could then never save again
function requiredText(column: AnyPgColumn, max: number): SQL {
  return sql`char_length(${column}) BETWEEN 1 AND ${sqlNumber(max)}`;
}
function optionalText(column: AnyPgColumn, max: number): SQL {
  return sql`${column} IS NULL OR char_length(${column}) BETWEEN 1 AND ${sqlNumber(max)}`;
}

export const planProducts = pgTable(
  'plan_products',
  {
    // Never deleted: from step 24 a subscription names it. A product the team stops selling is
    // archived (archived_at), and the next release leaves it out
    id: baseColumns().id,
    // The name in links and on every subscription. Unique over archived ones too: an old
    // subscription to "growth" must never point at a new product of that name. Fixed once a
    // release had it (released_at, 0091's guard)
    code: text('code').notNull(),
    // Chosen once (0091's guard, and the column is not in omnivo_platform's UPDATE grant)
    type: text('type', { enum: PLAN_PRODUCT_TYPES }).notNull(),
    // The card's words, one column per language: the checks can then refuse an empty English name,
    // which a JSON object { en, bn } would let through
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn'),
    audienceEn: text('audience_en').notNull(),
    audienceBn: text('audience_bn'),
    // The card's lines, in their order, each { en, bn }. JSON, not a table of its own: the list is
    // always read and written whole, and nothing ever looks for one line
    bullets: jsonb('bullets').$type<LocalizedText[]>().notNull().default([]),
    // "Most popular" over the card. NULL = no badge; a Bangla badge needs the English one
    badgeEn: text('badge_en'),
    badgeBn: text('badge_bn'),
    highlight: boolean('highlight').notNull().default(false),
    showOnWebsite: boolean('show_on_website').notNull().default(true),
    contactSales: boolean('contact_sales').notNull().default(false),
    // The draft's price for each interval: a pointer to one row of plan_prices, never an amount.
    // A changed price is a new row and the pointer moves (decision 4); NULL = no price for that
    // interval. The foreign keys below make sure the row is this product's own; 0091's trigger
    // makes sure it is for this interval
    monthPriceId: uuid('month_price_id'),
    yearPriceId: uuid('year_price_id'),
    // The place on the pricing page, 1, 2, 3… among the products that are not archived. NULL once
    // archived. Unique, but checked at the end of each statement, not after each row (0091), so
    // one UPDATE can swap two products or close the gap an archived one left
    sortOrder: integer('sort_order'),
    // When a release first had it. From then on the code is fixed (plan_code_locked)
    releasedAt: timestamp('released_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    // Staff users, without a foreign key, like audit_logs.actor_user_id: the product stays when
    // that person's account goes
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    unique('plan_products_code_key').on(table.code),
    // (id, month_price_id) → plan_prices (product_id, id): the price must be this product's own,
    // not another product's. A NULL price id skips the check (MATCH SIMPLE): no price, nothing to
    // check
    foreignKey({
      name: 'plan_products_month_price_fk',
      columns: [table.id, table.monthPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    foreignKey({
      name: 'plan_products_year_price_fk',
      columns: [table.id, table.yearPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    check('plan_products_type_check', sql`${table.type} IN (${sqlList(PLAN_PRODUCT_TYPES)})`),
    // The contract's planCodeSchema, after its lower-casing
    check('plan_products_code_check', sql`${table.code} ~ '^[a-z][a-z0-9_]{1,39}$'`),
    check('plan_products_name_en_check', requiredText(table.nameEn, PLAN_NAME_MAX)),
    check('plan_products_name_bn_check', optionalText(table.nameBn, PLAN_NAME_MAX)),
    check('plan_products_audience_en_check', requiredText(table.audienceEn, PLAN_AUDIENCE_MAX)),
    check('plan_products_audience_bn_check', optionalText(table.audienceBn, PLAN_AUDIENCE_MAX)),
    check('plan_products_badge_en_check', optionalText(table.badgeEn, PLAN_BADGE_MAX)),
    check(
      'plan_products_badge_bn_check',
      sql`(${optionalText(table.badgeBn, PLAN_BADGE_MAX)}) AND (${table.badgeEn} IS NOT NULL OR ${table.badgeBn} IS NULL)`,
    ),
    // Only the list's shape: each line's words are the API's (the schema checked them)
    check(
      'plan_products_bullets_check',
      sql`jsonb_typeof(${table.bullets}) = 'array' AND jsonb_array_length(${table.bullets}) <= ${sqlNumber(MAX_PLAN_BULLETS)}`,
    ),
    // "Talk to us" has no price (plan_price_not_allowed). The other half of the rule ("anything
    // else needs a price") cannot be a check: a new product is saved before its prices, because
    // each price points at its product
    check(
      'plan_products_contact_sales_check',
      sql`NOT ${table.contactSales} OR (${table.monthPriceId} IS NULL AND ${table.yearPriceId} IS NULL)`,
    ),
    // A place on the page (1 or more) exactly while not archived. "IS NOT NULL" is needed: NULL >= 1
    // is NULL, not false, and a CHECK lets NULL through
    check(
      'plan_products_sort_order_check',
      sql`(${table.archivedAt} IS NULL AND ${table.sortOrder} IS NOT NULL AND ${table.sortOrder} >= 1) OR (${table.archivedAt} IS NOT NULL AND ${table.sortOrder} IS NULL)`,
    ),
  ],
);

// Every price a product ever had. A row is never changed and never deleted (0091's trigger, and
// omnivo_platform may only INSERT): from step 24 a subscription keeps the id of the price it
// bought, and that id must mean the same amount for good
export const planPrices = pgTable(
  'plan_prices',
  {
    id: baseColumns().id,
    productId: uuid('product_id')
      .notNull()
      .references((): AnyPgColumn => planProducts.id),
    interval: text('interval', { enum: PLAN_INTERVALS }).notNull(),
    // Taka only for now (decision 6); the column is here so USD is one more value in the check
    currency: text('currency', { enum: PLAN_CURRENCIES }).notNull().default('BDT'),
    // numeric(19,4) like every amount in Omnivo, and a check for the paisa: a price is what a
    // gateway charges, so a third decimal is refused here instead of being rounded away
    amount: numeric('amount', { precision: 19, scale: 4 }).notNull(),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
  },
  (table) => [
    // The target of plan_products' two price keys: a product can only point at its own prices
    unique('plan_prices_product_id_key').on(table.productId, table.id),
    // The price history: one product's rows, newest first (keyset on created_at, id)
    index('plan_prices_product_created_idx').on(table.productId, table.createdAt, table.id),
    check('plan_prices_interval_check', sql`${table.interval} IN (${sqlList(PLAN_INTERVALS)})`),
    check('plan_prices_currency_check', sql`${table.currency} IN (${sqlList(PLAN_CURRENCIES)})`),
    check(
      'plan_prices_amount_check',
      sql`${table.amount} >= 0 AND ${table.amount} < 1000000000000 AND ${table.amount} = round(${table.amount}, 2)`,
    ),
  ],
);

// What a product gives (decision 5): one row per feature key it has. Draft data: the API replaces
// a product's rows whole when the product is saved. A release copies them into its snapshot, so a
// change here never changes what the website or (from step 24) a subscriber already has
export const planEntitlements = pgTable(
  'plan_entitlements',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => planProducts.id),
    // A key from PLAN_FEATURE_KEYS. Not a check of the list: a key is added in code, and a check
    // would need a migration for each one. The check below holds the keys' naming rule instead
    featureKey: text('feature_key').$type<PlanFeatureKey>().notNull(),
    // A limit's number; NULL = no limit, and always NULL on a flag. "limit" is an SQL word
    limitValue: integer('limit_value'),
  },
  (table) => [
    // One row per key (plan_entitlement_twice, held by the database too)
    primaryKey({ name: 'plan_entitlements_pkey', columns: [table.productId, table.featureKey] }),
    // The prefix says the kind: feature.* is a flag, limit.* a limit (contracts' plans.spec.ts
    // checks that PLAN_FEATURE_KIND follows it). So the database can refuse a flag with a number
    check(
      'plan_entitlements_key_check',
      sql`${table.featureKey} ~ '^(feature|limit)\\.[a-z][a-z0-9_]*$'`,
    ),
    check(
      'plan_entitlements_limit_check',
      sql`(${table.featureKey} LIKE 'feature.%' AND ${table.limitValue} IS NULL) OR (${table.featureKey} LIKE 'limit.%' AND (${table.limitValue} IS NULL OR ${table.limitValue} BETWEEN 0 AND ${sqlNumber(MAX_PLAN_LIMIT)}))`,
    ),
  ],
);

// A release: the whole draft as one unchangeable snapshot (decision 3). The website shows the
// one with the highest number. Never changed and never deleted (0091's trigger)
export const planReleases = pgTable(
  'plan_releases',
  {
    id: baseColumns().id,
    // 1, 2, 3… with no gap: 0091's trigger allows only the next number, so two people publishing
    // at once both ask for the same one, and the unique key refuses the second
    number: integer('number').notNull(),
    // What the website draws: every product that was not archived, in the page's order
    snapshot: jsonb('snapshot').$type<PlanSnapshot>().notNull(),
    note: text('note'),
    // Set when this release put an earlier one back: that release's number
    restoredFrom: integer('restored_from'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
    // A staff user, without a foreign key (see plan_products.created_by)
    publishedBy: uuid('published_by'),
  },
  (table) => [
    unique('plan_releases_number_key').on(table.number),
    foreignKey({
      name: 'plan_releases_restored_from_fk',
      columns: [table.restoredFrom],
      foreignColumns: [table.number],
    }),
    check('plan_releases_number_check', sql`${table.number} >= 1`),
    // Only an earlier release can be put back
    check('plan_releases_restored_from_check', sql`${table.restoredFrom} < ${table.number}`),
    check('plan_releases_note_check', optionalText(table.note, PLAN_RELEASE_NOTE_MAX)),
    // The snapshot's outer shape. The products are checked by the API's planSnapshotSchema when it
    // makes one; the format lets a later step read an older shape. coalesce: a missing key gives
    // NULL, and a CHECK lets NULL through, so { "format": 1 } alone would pass without it
    check(
      'plan_releases_snapshot_check',
      sql`coalesce(${table.snapshot} ->> 'format', '') = '1' AND coalesce(jsonb_typeof(${table.snapshot} -> 'products'), '') = 'array'`,
    ),
  ],
);

// A preview link (PLAN_PREVIEW_MINUTES): the website may draw the draft for whoever holds the
// token, until it ends. Only the token's SHA-256 is kept, like a share link's: a database dump
// opens no preview. A row, not a signed token, so no new secret goes into the two .env files, and
// a link can be ended by deleting its row. The API deletes the ended ones when it makes a new one
export const planPreviewTokens = pgTable(
  'plan_preview_tokens',
  {
    id: baseColumns().id,
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
  },
  (table) => [
    unique('plan_preview_tokens_token_hash_key').on(table.tokenHash),
    check('plan_preview_tokens_expires_check', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);
