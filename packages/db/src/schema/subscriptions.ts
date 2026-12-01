import { PLAN_NAME_MAX, SUBSCRIPTION_PERIOD_KINDS, type PlanEntitlement } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { planPrices, planProducts, planReleases } from './plans.js';
import { tenants } from './tenants.js';

// Step 24a: what each workspace has bought and until when (decisions 3, 4 and 6).
//
// One row per workspace. It belongs to the workspace, so it has row-level security like every
// tenant table, but the ERP's role (omnivo_app) may only read it: migration 0095 takes its other
// rights away, and only omnivo_platform (the console, 24b's payment and the trial-to-Free sweep)
// writes it. A bug in a workspace's own route can therefore never give it a bigger plan.
//
// The row is made by the database itself, by a trigger on tenants (0095), in the transaction that
// makes the workspace. So every workspace has one, whichever code made it: the sign-up, the old
// API during a deploy, the seed or a test's fixture.

// The plan code's format, as plans.ts's plan_products_code_check (the contract's planCodeSchema)
const PLAN_CODE_PATTERN = '^[a-z][a-z0-9_]{1,39}$';

export const tenantSubscriptions = pgTable(
  'tenant_subscriptions',
  {
    // The workspace is the key: one subscription each, held by the database, not by the code
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id),
    // trial, paid or free (billing.ts). The status (trialing, active, past_due, read_only) is not
    // a column: it is worked out from the two dates below on every read (decision 6)
    periodKind: text('period_kind', { enum: SUBSCRIPTION_PERIOD_KINDS }).notNull(),
    // The plan bought, or NULL in the trial. A product is never deleted (23a), so the key holds
    planProductId: uuid('plan_product_id').references(() => planProducts.id),
    // The price paid (24b). NULL in the trial, and on a free plan the ৳0 price may be named or not.
    // With the product, it must be one of that product's own prices (the key below)
    planPriceId: uuid('plan_price_id'),
    // The release the plan was bought from, for the console's "on release 4" (24d)
    releaseNumber: integer('release_number'),
    // Copies of the product's code and name, kept with the row: omnivo_app has no right on any
    // plan_* table (0091), and the app's GET /billing/plan reads only this row
    planCode: text('plan_code'),
    planNameEn: text('plan_name_en'),
    planNameBn: text('plan_name_bn'),
    // What the plan gave when it was bought, as the release's rows (decision 3): a new release
    // never changes it. Always [] in the trial (the check below): the API reads TRIAL_ENTITLEMENTS
    // for a trial instead, so a key added to the code later is in every trial at once, and no row
    // can hold a trial that gives less than everything
    entitlements: jsonb('entitlements').$type<PlanEntitlement[]>().notNull().default([]),
    // When this period began: the trial's day, or (24b) the day a payment started the paid days.
    // 24b counts the unused days of a plan from it when a bigger plan is bought
    periodStartedAt: timestamp('period_started_at', { withTimezone: true }).notNull().defaultNow(),
    // The end of the paid days (or the trial), and the end of the grace days after them. Both
    // NULL on a free plan, which never ends
    accessEndsAt: timestamp('access_ends_at', { withTimezone: true }),
    graceEndsAt: timestamp('grace_ends_at', { withTimezone: true }),
    // The plan the website's button named at sign-up (?plan=growth). It gives nothing (decision 7)
    chosenPlanCode: text('chosen_plan_code'),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    // A staff member (24d), or NULL when the system changed it (the sweep, a payment). No foreign
    // key, like plan_products.updated_by
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    // (plan_product_id, plan_price_id) → plan_prices (product_id, id): the price must be the
    // plan's own, as plan_products' price keys (23a). A NULL in either skips it (MATCH SIMPLE)
    foreignKey({
      name: 'tenant_subscriptions_plan_price_fk',
      columns: [table.planProductId, table.planPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    foreignKey({
      name: 'tenant_subscriptions_release_fk',
      columns: [table.releaseNumber],
      foreignColumns: [planReleases.number],
    }),
    // The reminders (24d) and the trial-to-Free sweep look across every workspace for periods
    // that end soon or have ended. A free plan (NULL) is never in that list
    index('tenant_subscriptions_access_ends_idx')
      .on(table.accessEndsAt)
      .where(sql`${table.accessEndsAt} IS NOT NULL`),
    // The list from the contracts, as SQL (sql.raw is safe: code writes it, never a person)
    check(
      'tenant_subscriptions_period_kind_check',
      sql`${table.periodKind} IN (${sql.raw(SUBSCRIPTION_PERIOD_KINDS.map((kind) => `'${kind}'`).join(', '))})`,
    ),
    // An end comes with its grace, and the grace never ends first. Each "IS NULL" is true or
    // false, never NULL, so this cannot let a row through by giving NULL (23a.2's trap)
    check(
      'tenant_subscriptions_dates_check',
      sql`(${table.accessEndsAt} IS NULL) = (${table.graceEndsAt} IS NULL)
        AND (${table.graceEndsAt} IS NULL OR ${table.graceEndsAt} >= ${table.accessEndsAt})`,
    ),
    // The plan and its copies come together, or not at all
    check(
      'tenant_subscriptions_plan_copy_check',
      sql`(${table.planProductId} IS NULL) = (${table.planCode} IS NULL)
        AND (${table.planProductId} IS NULL) = (${table.planNameEn} IS NULL)
        AND (${table.planProductId} IS NULL) = (${table.releaseNumber} IS NULL)
        AND (${table.planProductId} IS NOT NULL OR ${table.planNameBn} IS NULL)
        AND (${table.planProductId} IS NOT NULL OR ${table.planPriceId} IS NULL)`,
    ),
    // What each kind of period must have:
    // - trial: no plan, an end, and no rows of its own (everything, from the code)
    // - paid: a plan, the price paid and an end
    // - free: a plan and no end
    check(
      'tenant_subscriptions_period_check',
      sql`(${table.periodKind} = 'trial' AND ${table.planProductId} IS NULL
          AND ${table.accessEndsAt} IS NOT NULL AND ${table.entitlements} = '[]'::jsonb)
        OR (${table.periodKind} = 'paid' AND ${table.planProductId} IS NOT NULL
          AND ${table.planPriceId} IS NOT NULL AND ${table.accessEndsAt} IS NOT NULL)
        OR (${table.periodKind} = 'free' AND ${table.planProductId} IS NOT NULL
          AND ${table.accessEndsAt} IS NULL)`,
    ),
    check(
      'tenant_subscriptions_plan_code_check',
      sql`${table.planCode} IS NULL OR ${table.planCode} ~ ${sql.raw(`'${PLAN_CODE_PATTERN}'`)}`,
    ),
    check(
      'tenant_subscriptions_chosen_plan_code_check',
      sql`${table.chosenPlanCode} IS NULL OR ${table.chosenPlanCode} ~ ${sql.raw(`'${PLAN_CODE_PATTERN}'`)}`,
    ),
    check(
      'tenant_subscriptions_plan_name_check',
      sql`(${table.planNameEn} IS NULL OR char_length(${table.planNameEn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))})
        AND (${table.planNameBn} IS NULL OR char_length(${table.planNameBn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))})`,
    ),
    // Only the list's shape; its rows are the release's, which the API checked when it made it
    check(
      'tenant_subscriptions_entitlements_check',
      sql`jsonb_typeof(${table.entitlements}) = 'array'`,
    ),
  ],
);
