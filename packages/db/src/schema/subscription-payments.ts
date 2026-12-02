import {
  BILLING_MAX_ADDONS,
  BILLING_MIN_CHARGE,
  type BillingLine,
  PLAN_COUPON_CODE_MAX,
  PLAN_COUPON_DURATIONS,
  PLAN_COUPON_KINDS,
  PLAN_COUPON_MAX_MONTHS,
  PLAN_INTERVALS,
  PLAN_NAME_MAX,
  type PlanEntitlement,
  SUBSCRIPTION_CHANGE_KINDS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PAYMENT_STATUSES,
} from '@omnivo/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { planPrices, planProducts, planReleases } from './plans.js';
import { tenants } from './tenants.js';

// Step 24b: paying for a plan. Three tables of the platform's and one of each workspace's:
// - subscription_payments: every try to pay, one row each, kept for ever (the workspace's own)
// - plan_coupons: the Omnivo team's coupons (the platform's)
// - subscription_receipt_counters: the receipt numbers, per fiscal year (the platform's)
// The add-ons a workspace has now are in subscriptions.ts, next to the subscription itself.
//
// Only omnivo_platform writes any of them (0097). The ERP's role reads a workspace's payments for
// its Plan and billing page, and nothing else: a bug in a workspace's own route can never mark a
// payment paid or give itself a coupon.

// The contracts' lists as SQL. sql.raw is safe: code writes them, never a person
function sqlList(values: readonly string[]): SQL {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}
function sqlNumber(value: number | string): SQL {
  return sql.raw(String(value));
}

// What one line of a payment keeps: the line the person was shown (BillingLine), and what applying
// it needs, so the payment can start its days without reading a release again (the newest one may
// have changed the product by then, and a waiting period starts weeks later). The entitlements are
// the product's rows in the release the payment was quoted from (decision 3)
export type SubscriptionPaymentLine = BillingLine & {
  productId: string;
  priceId: string;
  entitlements: PlanEntitlement[];
};

// The platform's coupons (decision 11, B6). The Admin console makes and changes them (24d); 24b's
// quote and checkout read them, and a paid payment counts its use
export const planCoupons = pgTable(
  'plan_coupons',
  {
    id: baseColumns().id,
    // Upper case, as planCouponCodeSchema leaves it, so the unique key below is case-blind
    code: text('code').notNull(),
    kind: text('kind', { enum: PLAN_COUPON_KINDS }).notNull(),
    // A whole percent (1 to 100) or an amount in taka (the check below)
    value: numeric('value', { precision: 19, scale: 4 }).notNull(),
    duration: text('duration', { enum: PLAN_COUPON_DURATIONS }).notNull(),
    // first_months only: how many months it covers
    months: smallint('months'),
    // The plans it is for. Empty = every plan. Codes, not ids: the console's form and
    // judgePlanCoupon() both speak codes, and a plan's code is fixed once released (0091)
    planCodes: text('plan_codes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // The days it is taken, either end open. ends_at is the first moment it is not
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    // NULL = no limit
    maxUses: integer('max_uses'),
    // Counted when a payment with it is paid, under this row's lock (B6). It may pass max_uses:
    // two people who took the last use at once have both paid, and both keep it
    uses: integer('uses').notNull().default(0),
    // An archived coupon is taken by nobody (the API answers billing_coupon_unknown). Never
    // deleted: a paid payment names it
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    unique('plan_coupons_code_key').on(table.code),
    check(
      'plan_coupons_code_check',
      sql`${table.code} ~ ${sql.raw(`'^[A-Z0-9][A-Z0-9-]{2,${String(PLAN_COUPON_CODE_MAX - 1)}}$'`)}`,
    ),
    check(
      'plan_coupons_values_check',
      sql`${table.kind} IN (${sqlList(PLAN_COUPON_KINDS)})
        AND ${table.duration} IN (${sqlList(PLAN_COUPON_DURATIONS)})`,
    ),
    // A percent is whole, like a shop coupon's; 100 makes the period free. An amount is to the
    // paisa and under the money columns' top
    check(
      'plan_coupons_value_check',
      sql`(${table.kind} = 'percent' AND ${table.value} BETWEEN 1 AND 100
          AND ${table.value} = round(${table.value}))
        OR (${table.kind} = 'amount' AND ${table.value} > 0 AND ${table.value} < 1000000000000
          AND ${table.value} = round(${table.value}, 2))`,
    ),
    // Months come with first_months and only with it. Each "IS NULL" is true or false, so the
    // check cannot pass a row by giving NULL
    check(
      'plan_coupons_months_check',
      sql`(${table.duration} = 'first_months') = (${table.months} IS NOT NULL)
        AND (${table.months} IS NULL OR ${table.months} BETWEEN 1 AND ${sqlNumber(PLAN_COUPON_MAX_MONTHS)})`,
    ),
    // Every code in the list has a plan code's format: an array's items cannot be checked one by
    // one in a CHECK, but the list joined by commas can be matched as a whole. NULL items would
    // vanish from the join, so the count must match too
    check(
      'plan_coupons_plan_codes_check',
      sql`cardinality(${table.planCodes}) <= 20
        AND array_position(${table.planCodes}, NULL) IS NULL
        AND (cardinality(${table.planCodes}) = 0
          OR array_to_string(${table.planCodes}, ',') ~ '^[a-z][a-z0-9_]{1,39}(,[a-z][a-z0-9_]{1,39})*$')`,
    ),
    check(
      'plan_coupons_dates_check',
      sql`${table.startsAt} IS NULL OR ${table.endsAt} IS NULL OR ${table.endsAt} > ${table.startsAt}`,
    ),
    check(
      'plan_coupons_uses_check',
      sql`${table.uses} >= 0 AND (${table.maxUses} IS NULL OR ${table.maxUses} >= 1)`,
    ),
  ],
);

// The receipt numbers (B7): OMN-2026-27-00001, counted per fiscal year (July to June), with no
// gap. The settle takes the next number with one INSERT … ON CONFLICT DO UPDATE … RETURNING in the
// transaction that marks the payment paid: the row stays locked until that commits, and a
// rollback gives the number back. No tenant_id: the numbers are Omnivo's, across every workspace
export const subscriptionReceiptCounters = pgTable(
  'subscription_receipt_counters',
  {
    // '2026-27'
    fiscalYear: text('fiscal_year').primaryKey(),
    lastNumber: integer('last_number').notNull(),
  },
  (table) => [
    check(
      'subscription_receipt_counters_year_check',
      sql`${table.fiscalYear} ~ '^[0-9]{4}-[0-9]{2}$'`,
    ),
    check('subscription_receipt_counters_number_check', sql`${table.lastNumber} >= 1`),
  ],
);

// One try to pay for a plan: what it buys, from which release, for how much, and what came of it.
// The checkout makes it (started, or paid at once when the total is ৳0); the gateway's answer,
// the 30-minute sweep and (24d) Finance's bank transfer move it. Never deleted, and what it buys
// never changes (0097's guard): it is the record of what the workspace was charged
export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    status: text('status', { enum: SUBSCRIPTION_PAYMENT_STATUSES }).notNull().default('started'),
    kind: text('kind', { enum: SUBSCRIPTION_CHANGE_KINDS }).notNull(),
    method: text('method', { enum: SUBSCRIPTION_PAYMENT_METHODS }).notNull(),
    // Our id for the try, sent to SSLCommerz (billingTranIdSchema). Only a gateway payment has one
    tranId: text('tran_id'),
    // The release the prices came from
    releaseNumber: integer('release_number').notNull(),
    // The plan of the period bought (on an add-ons payment, the plan the workspace has), and copies
    // of its code and names: omnivo_app reads this row for the page and has no right on plan_*
    planProductId: uuid('plan_product_id').notNull(),
    planPriceId: uuid('plan_price_id').notNull(),
    planCode: text('plan_code').notNull(),
    planNameEn: text('plan_name_en').notNull(),
    planNameBn: text('plan_name_bn'),
    interval: text('interval', { enum: PLAN_INTERVALS }).notNull(),
    // What the plan costs a month (monthlyRankOf) as bought. The subscription takes it when the
    // payment is applied, so the next payment's "bigger or smaller" compares with what was paid,
    // not with a newer release's price (B2)
    planRank: numeric('plan_rank', { precision: 19, scale: 4 }).notNull(),
    lines: jsonb('lines').$type<SubscriptionPaymentLine[]>().notNull(),
    // The money, as billingChargeOf() left it: subtotal − discount − credit = total, or ৳10 when
    // that is under ৳10 (B4)
    subtotal: numeric('subtotal', { precision: 19, scale: 4 }).notNull(),
    discount: numeric('discount', { precision: 19, scale: 4 }).notNull().default('0'),
    credit: numeric('credit', { precision: 19, scale: 4 }).notNull().default('0'),
    total: numeric('total', { precision: 19, scale: 4 }).notNull(),
    // The coupon taken, a copy of its code for the page and the receipt, and how many of a
    // first_months coupon's months this payment used (0 for first_payment)
    couponId: uuid('coupon_id').references(() => planCoupons.id),
    couponCode: text('coupon_code'),
    couponMonths: smallint('coupon_months').notNull().default(0),
    // The days it buys. The API may move them until the payment is applied (a try paid after
    // the subscription moved on); never after
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    // When the money arrived, and when its days began to count (at once, or when the paid days
    // before them ended)
    paidAt: timestamp('paid_at', { withTimezone: true }),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    // From the gateway's own answer, never from the browser's post, and only on a paid gateway
    // payment, as storefront_payments
    valId: text('val_id'),
    cardType: text('card_type'),
    bankTranId: text('bank_tran_id'),
    storeAmount: numeric('store_amount', { precision: 19, scale: 4 }),
    // Given in the transaction that marks it paid (B7); the PDF's storage key once the worker drew it
    receiptNo: text('receipt_no'),
    receiptFileKey: text('receipt_file_key'),
    createdAt: baseColumns().createdAt,
    // The member who started it; NULL on a bank transfer Finance typed (24d). No foreign key, like
    // every created_by: the payment outlives the account
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
  },
  (table) => [
    // The subscription's waiting period names a payment of its own workspace (subscriptions.ts)
    unique('subscription_payments_tenant_id_key').on(table.tenantId, table.id),
    // The Plan and billing page's list, newest first
    index('subscription_payments_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
    // The gateway's return and notice name the try by tran_id alone, before anyone knows the
    // workspace, so these are unique across all of them
    uniqueIndex('subscription_payments_tran_id_idx')
      .on(table.tranId)
      .where(sql`${table.tranId} IS NOT NULL`),
    // One validation is one payment: a val_id that paid one try cannot pay a second
    uniqueIndex('subscription_payments_val_id_idx')
      .on(table.valId)
      .where(sql`${table.valId} IS NOT NULL`),
    unique('subscription_payments_receipt_no_key').on(table.receiptNo),
    // The 30-minute sweep (B8) looks across every workspace for tries still started
    index('subscription_payments_started_idx')
      .on(table.createdAt)
      .where(sql`${table.status} = 'started'`),
    // The plan and the price paid: one of the plan's own prices, as tenant_subscriptions
    foreignKey({
      name: 'subscription_payments_plan_product_fk',
      columns: [table.planProductId],
      foreignColumns: [planProducts.id],
    }),
    foreignKey({
      name: 'subscription_payments_plan_price_fk',
      columns: [table.planProductId, table.planPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    foreignKey({
      name: 'subscription_payments_release_fk',
      columns: [table.releaseNumber],
      foreignColumns: [planReleases.number],
    }),
    check(
      'subscription_payments_values_check',
      sql`${table.status} IN (${sqlList(SUBSCRIPTION_PAYMENT_STATUSES)})
        AND ${table.kind} IN (${sqlList(SUBSCRIPTION_CHANGE_KINDS)})
        AND ${table.method} IN (${sqlList(SUBSCRIPTION_PAYMENT_METHODS)})
        AND ${table.interval} IN (${sqlList(PLAN_INTERVALS)})`,
    ),
    check(
      'subscription_payments_plan_check',
      sql`${table.planCode} ~ '^[a-z][a-z0-9_]{1,39}$'
        AND char_length(${table.planNameEn}) BETWEEN 1 AND ${sqlNumber(PLAN_NAME_MAX)}
        AND (${table.planNameBn} IS NULL OR char_length(${table.planNameBn}) BETWEEN 1 AND ${sqlNumber(PLAN_NAME_MAX)})`,
    ),
    // The plan line and at most BILLING_MAX_ADDONS add-ons; an add-ons payment has at least one
    check(
      'subscription_payments_lines_check',
      sql`jsonb_typeof(${table.lines}) = 'array'
        AND jsonb_array_length(${table.lines}) BETWEEN 1 AND ${sqlNumber(BILLING_MAX_ADDONS + 1)}`,
    ),
    // Every amount to the paisa and never below zero. The coupon takes no more than the lines
    // cost, the credit no more than is left, and the total is what is left, or the ৳10 minimum
    // when that is between ৳0.01 and ৳9.99 (B4)
    check(
      'subscription_payments_money_check',
      sql`${table.subtotal} >= 0 AND ${table.subtotal} < 1000000000000
        AND ${table.subtotal} = round(${table.subtotal}, 2)
        AND ${table.discount} >= 0 AND ${table.discount} = round(${table.discount}, 2)
        AND ${table.credit} >= 0 AND ${table.credit} = round(${table.credit}, 2)
        AND ${table.discount} + ${table.credit} <= ${table.subtotal}
        AND ${table.planRank} >= 0 AND ${table.planRank} < 1000000000000
        AND (${table.total} = ${table.subtotal} - ${table.discount} - ${table.credit}
          OR (${table.total} = ${sqlNumber(BILLING_MIN_CHARGE)}
            AND ${table.subtotal} - ${table.discount} - ${table.credit} > 0
            AND ${table.subtotal} - ${table.discount} - ${table.credit} < ${sqlNumber(BILLING_MIN_CHARGE)}))`,
    ),
    // How it is paid follows from the total: ৳0 needs no gateway (and is paid at once); a bank
    // transfer is typed when the money is already in (24d). Only a gateway payment has a tran_id
    check(
      'subscription_payments_method_check',
      sql`(${table.method} = 'none') = (${table.total} = 0)
        AND (${table.method} = 'sslcommerz') = (${table.tranId} IS NOT NULL)
        AND (${table.method} = 'sslcommerz' OR ${table.status} = 'paid')
        AND (${table.tranId} IS NULL OR ${table.tranId} ~ '^[A-Z0-9]{20}$')`,
    ),
    // The credit is an upgrade's only (the unused days of the plan it replaces), and a coupon is
    // never on an add-ons payment (judgePlanCoupon). Without a coupon, nothing came off for one
    check(
      'subscription_payments_coupon_check',
      sql`(${table.kind} = 'upgrade' OR ${table.credit} = 0)
        AND (${table.couponId} IS NULL) = (${table.couponCode} IS NULL)
        AND (${table.couponId} IS NOT NULL OR (${table.discount} = 0 AND ${table.couponMonths} = 0))
        AND (${table.kind} <> 'addons' OR ${table.couponId} IS NULL)
        AND ${table.couponMonths} BETWEEN 0 AND 12`,
    ),
    check('subscription_payments_dates_check', sql`${table.endsAt} > ${table.startsAt}`),
    // Each status with its columns. Paid has its day and its receipt number, and only a paid
    // payment is ever applied. A paid gateway payment has the gateway's validation and payout;
    // nothing else has any of the gateway's answer. The PDF comes after the number
    check(
      'subscription_payments_status_check',
      sql`(${table.status} = 'paid') = (${table.paidAt} IS NOT NULL)
        AND (${table.status} = 'paid') = (${table.receiptNo} IS NOT NULL)
        AND (${table.appliedAt} IS NULL OR ${table.status} = 'paid')
        AND (${table.receiptFileKey} IS NULL OR ${table.receiptNo} IS NOT NULL)
        AND ((${table.status} = 'paid' AND ${table.method} = 'sslcommerz')
          = (${table.valId} IS NOT NULL AND ${table.storeAmount} IS NOT NULL))
        AND (${table.valId} IS NOT NULL
          OR num_nonnulls(${table.storeAmount}, ${table.cardType}, ${table.bankTranId}) = 0)`,
    ),
    check(
      'subscription_payments_gateway_check',
      sql`(${table.storeAmount} IS NULL OR (${table.storeAmount} >= 0
          AND ${table.storeAmount} <= ${table.total}
          AND ${table.storeAmount} = round(${table.storeAmount}, 2)))
        AND (${table.valId} IS NULL OR char_length(${table.valId}) BETWEEN 1 AND 64)
        AND (${table.cardType} IS NULL OR char_length(${table.cardType}) BETWEEN 1 AND 100)
        AND (${table.bankTranId} IS NULL OR char_length(${table.bankTranId}) BETWEEN 1 AND 100)`,
    ),
    check(
      'subscription_payments_receipt_check',
      sql`(${table.receiptNo} IS NULL OR ${table.receiptNo} ~ '^OMN-[0-9]{4}-[0-9]{2}-[0-9]{5,}$')
        AND (${table.receiptFileKey} IS NULL OR char_length(${table.receiptFileKey}) BETWEEN 1 AND 300)`,
    ),
  ],
);
