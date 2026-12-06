import {
  BILLING_ADDON_MAX_QUANTITY,
  PLAN_INTERVALS,
  PLAN_NAME_MAX,
  SUBSCRIPTION_PERIOD_KINDS,
  SUBSCRIPTION_REMINDER_DAYS,
  SUBSCRIPTION_REMINDER_KINDS,
  type PlanEntitlement,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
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
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { planPrices, planProducts, planReleases } from './plans.js';
import { subscriptionPayments } from './subscription-payments.js';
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
    // With the product, it must be one of that product's own prices (the key below). Step 24d
    // (D26): NULL too on a paid "Talk to us" plan, whose price Finance typed on a bank transfer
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
    // Step 24b. The interval paid for and what the plan cost a month as bought (the payment's
    // plan_rank): the next payment's "bigger or smaller" (B2) compares with these, not with a
    // newer release. Both only on a paid period (the check below)
    interval: text('interval', { enum: PLAN_INTERVALS }),
    planRank: numeric('plan_rank', { precision: 19, scale: 4 }),
    // A paid period that waits for this one to end (B3: one at most): a renewal, a downgrade, or
    // a plan bought in the trial (B1). The sweep starts it when its day comes
    nextPaymentId: uuid('next_payment_id'),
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
    // The waiting payment is one of this workspace's own: (tenant_id, next_payment_id) →
    // subscription_payments (tenant_id, id). NULL skips it (MATCH SIMPLE)
    foreignKey({
      name: 'tenant_subscriptions_next_payment_fk',
      columns: [table.tenantId, table.nextPaymentId],
      foreignColumns: [subscriptionPayments.tenantId, subscriptionPayments.id],
    }),
    // The sweep that starts waiting periods looks only at the rows that have one
    index('tenant_subscriptions_next_payment_idx')
      .on(table.nextPaymentId)
      .where(sql`${table.nextPaymentId} IS NOT NULL`),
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
    // - paid: a plan and an end. Step 24d (D26): no longer the price row, which a "Talk to us"
    //   plan priced by hand has not
    // - free: a plan and no end
    check(
      'tenant_subscriptions_period_check',
      sql`(${table.periodKind} = 'trial' AND ${table.planProductId} IS NULL
          AND ${table.accessEndsAt} IS NOT NULL AND ${table.entitlements} = '[]'::jsonb)
        OR (${table.periodKind} = 'paid' AND ${table.planProductId} IS NOT NULL
          AND ${table.accessEndsAt} IS NOT NULL)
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
    // Step 24b: the interval and the rank belong to a paid period, and to it alone. A trial and a
    // free plan have neither (a free plan's ৳0 is not a rank to compare with). A period waits
    // only behind one that ends: never behind a free plan
    check(
      'tenant_subscriptions_paid_check',
      sql`(${table.periodKind} = 'paid') = (${table.interval} IS NOT NULL)
        AND (${table.periodKind} = 'paid') = (${table.planRank} IS NOT NULL)
        AND (${table.interval} IS NULL OR ${table.interval} IN (${sql.raw(PLAN_INTERVALS.map((interval) => `'${interval}'`).join(', '))}))
        AND (${table.planRank} IS NULL OR (${table.planRank} >= 0 AND ${table.planRank} < 1000000000000))
        AND (${table.nextPaymentId} IS NULL OR ${table.periodKind} <> 'free')`,
    ),
  ],
);

// Step 24b: the add-ons and modules a workspace has now, one row per product, beside its plan
// (B5). The plan's own rows stay in tenant_subscriptions.entitlements; these are added to them by
// combineEntitlements() (24a's workspace-plan.ts reads both). Each row keeps its product's
// entitlements as they were bought, like the plan (decision 3).
//
// Written only by omnivo_platform, when a payment is applied: an add-ons payment raises the
// quantities at once, a period's payment replaces the whole list when its days start (so fewer
// add-ons take effect at the period's end). The ERP reads it, like the subscription
export const tenantSubscriptionItems = pgTable(
  'tenant_subscription_items',
  {
    // The workspace's subscription, not only the workspace: an item without its subscription row
    // would be an add-on to nothing
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenantSubscriptions.tenantId),
    productId: uuid('product_id')
      .notNull()
      .references(() => planProducts.id),
    // Copies of the product's, for omnivo_app (it has no right on plan_*). The type is addon or
    // module, never plan (the check below and 0097's guard)
    code: text('code').notNull(),
    type: text('type', { enum: ['addon', 'module'] }).notNull(),
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn'),
    // "5 more users" × 2: each limit row adds its number this many times (combineEntitlements)
    quantity: integer('quantity').notNull(),
    entitlements: jsonb('entitlements').$type<PlanEntitlement[]>().notNull(),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
  },
  (table) => [
    primaryKey({
      name: 'tenant_subscription_items_pkey',
      columns: [table.tenantId, table.productId],
    }),
    check('tenant_subscription_items_type_check', sql`${table.type} IN ('addon', 'module')`),
    check(
      'tenant_subscription_items_code_check',
      sql`${table.code} ~ ${sql.raw(`'${PLAN_CODE_PATTERN}'`)}`,
    ),
    check(
      'tenant_subscription_items_name_check',
      sql`char_length(${table.nameEn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))}
        AND (${table.nameBn} IS NULL OR char_length(${table.nameBn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))})`,
    ),
    check(
      'tenant_subscription_items_quantity_check',
      sql`${table.quantity} BETWEEN 1 AND ${sql.raw(String(BILLING_ADDON_MAX_QUANTITY))}`,
    ),
    check(
      'tenant_subscription_items_entitlements_check',
      sql`jsonb_typeof(${table.entitlements}) = 'array'`,
    ),
  ],
);

// Step 24d (D10): the reminder emails sent, one row each. The hourly job adds the row and the email
// in one transaction, and only when the row is new (INSERT … ON CONFLICT DO NOTHING), so an email
// is never sent twice: not by two jobs at once, not by a job that ran again after a crash.
//
// A series is the days before one end (SUBSCRIPTION_REMINDER_DAYS), and that end is part of the
// key. More days or a payment move the end, so the next email belongs to a new series and goes by
// itself; the old rows stay, and say what was sent. Written only by the platform's role (0099)
export const subscriptionReminders = pgTable(
  'subscription_reminders',
  {
    tenantId: uuid('tenant_id').notNull(),
    kind: text('kind', { enum: SUBSCRIPTION_REMINDER_KINDS }).notNull(),
    // The end the series counts to: access_ends_at for before_end, grace_ends_at for grace, as it
    // was when the email went
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    // How many days before that end
    day: smallint('day').notNull(),
    // When the job queued it
    createdAt: baseColumns().createdAt,
  },
  (table) => [
    // One email per series and day. The key is the whole point of the table
    primaryKey({
      name: 'subscription_reminders_pkey',
      columns: [table.tenantId, table.kind, table.endsAt, table.day],
    }),
    // The workspace's subscription, like an add-on row: a reminder is about that row's dates.
    // Named here: drizzle's own name for it is longer than Postgres's 63 characters
    foreignKey({
      name: 'subscription_reminders_subscription_fk',
      columns: [table.tenantId],
      foreignColumns: [tenantSubscriptions.tenantId],
    }),
    // Each kind with its own days, from the contracts (sql.raw is safe: code writes them)
    check(
      'subscription_reminders_day_check',
      sql.raw(
        SUBSCRIPTION_REMINDER_KINDS.map(
          (kind) =>
            `(kind = '${kind}' AND day IN (${SUBSCRIPTION_REMINDER_DAYS[kind].join(', ')}))`,
        ).join(' OR '),
      ),
    ),
  ],
);
