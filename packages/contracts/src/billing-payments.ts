import { z } from 'zod';

import { signedUrlSchema } from './attachments.js';
import type { SubscriptionPeriodKind, SubscriptionStatus } from './billing-status.js';
import { type ErrorCode, errorCode } from './errors.js';
import { defineRoute, redirectSchema } from './http.js';
import {
  compareMoney,
  isZeroMoney,
  multiplyMoney,
  percentOfMoney,
  prorateMoney,
  prorateMoneyDown,
  subtractMoney,
  sumMoney,
} from './money.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { planCodeSchema } from './plan-code.js';
import {
  localizedTextSchema,
  PLAN_INTERVALS,
  PLAN_PRODUCT_TYPES,
  type PlanInterval,
  type PlanProductType,
} from './plans.js';

// Step 24b: paying for a plan. A member with core.billing.manage picks a plan, its add-ons and a
// coupon; the API works out what that costs (the quote), opens Omnivo's own SSLCommerz page, and
// once the gateway says the money arrived, the subscription gets its new days.
//
// Its own file, not billing.ts: billing.ts is read by every member's app (GET /billing/plan), and
// a contracts file's top-level zod calls are never tree-shaken (24a.5's lesson). Only the Plan and
// billing page (24c) needs this one.
//
// Nothing is charged by itself (decision 2): every period is paid for by a person, before it
// starts or when it starts. The rules of what a payment buys and when it starts are the pure
// functions at the end of this file, so the API and the tests share one copy.

// ---------------------------------------------------------------------------------------------
// The numbers

// SSLCommerz takes no payment under ৳10. A payment the credit leaves between ৳0.01 and ৳9.99 is
// charged ৳10 (24b decision B4); one of ৳0 needs no gateway at all
export const BILLING_MIN_CHARGE = '10.0000';
// A started try nobody came back from is asked about once more after this, then expired (B8)
export const BILLING_PAYMENT_EXPIRE_MINUTES = 30;
// "5 more users" × 100 is already 500 more: a bigger number is a typo, not a purchase
export const BILLING_ADDON_MAX_QUANTITY = 100;
// More different add-ons than the console will ever sell at once
export const BILLING_MAX_ADDONS = 10;
// The most months a "first few months" coupon can cover: three years
export const PLAN_COUPON_MAX_MONTHS = 36;

// Where the gateway sends the browser back (its success, fail and cancel URLs all go here) and
// where its own server posts the outcome (SSLCommerz's IPN). On the API's own address: Omnivo's
// store is not a shop, and the app is static files that can't take a POST
export const BILLING_RETURN_PATH = '/public/v1/billing/sslcommerz/return';
export const BILLING_NOTICE_PATH = '/public/v1/billing/sslcommerz/notice';
// The app's Plan and billing page (24c). The return path ends there: ?payment=<id>
export const BILLING_APP_PATH = '/billing';
// The fake gateway's page in the app (24c), in place of SSLCommerz's in development and CI (B10)
export const BILLING_FAKE_GATEWAY_APP_PATH = '/billing/test-payment';

// ---------------------------------------------------------------------------------------------
// The words

// A payment's life:
// - started: the gateway's page is open; nobody came back from it yet
// - not_opened: the gateway did not open a page (it refused Omnivo's store, or did not answer)
// - paid: the money arrived. Final
// - failed / cancelled: the bank refused it, or the person pressed Cancel. A later paid answer for
//   the same try still wins (SSLCommerz sometimes says failed first)
// - expired: started, and the gateway still knew no payment for it after
//   BILLING_PAYMENT_EXPIRE_MINUTES (B8)
export const SUBSCRIPTION_PAYMENT_STATUSES = [
  'started',
  'not_opened',
  'paid',
  'failed',
  'cancelled',
  'expired',
] as const;
export type SubscriptionPaymentStatus = (typeof SUBSCRIPTION_PAYMENT_STATUSES)[number];

// What a payment does to the subscription (decision 9, 24b decisions B1–B5):
// - start: no paid days are running (the trial, the Free plan, or paid days that ended). Starts
//   now, or when the trial ends while it still runs (B1)
// - renew: the same plan, interval and add-ons again. Starts when the paid days end
// - upgrade: a bigger plan, or the same plan by the year instead of the month. Starts now; the
//   unused days of the old one are money off (credit)
// - downgrade: a smaller plan, by the month instead of the year, or fewer add-ons. Starts when the
//   paid days end
// - addons: the same plan with more add-ons. Starts now and ends with the plan's days (B5): only
//   the share of the days left is paid
export const SUBSCRIPTION_CHANGE_KINDS = [
  'start',
  'renew',
  'upgrade',
  'downgrade',
  'addons',
] as const;
export type SubscriptionChangeKind = (typeof SUBSCRIPTION_CHANGE_KINDS)[number];

// How it was paid: through SSLCommerz, not at all (a total of ৳0: a coupon or the credit covered
// it, or a ৳0 plan), or by a bank transfer that Finance typed in the console (24d)
export const SUBSCRIPTION_PAYMENT_METHODS = ['sslcommerz', 'none', 'bank_transfer'] as const;
export type SubscriptionPaymentMethod = (typeof SUBSCRIPTION_PAYMENT_METHODS)[number];

// The platform's coupons (decision 11). The console makes them in 24d; 24b takes them at checkout
// - percent: that much off what the period costs. amount: that many taka off, never more than it
// - first_payment: only on the workspace's first paid payment
// - first_months: on the first N months it pays for (B6): every monthly payment until N months had
//   it, and a yearly payment gets the share of the discount those months are of the year
export const PLAN_COUPON_KINDS = ['percent', 'amount'] as const;
export type PlanCouponKind = (typeof PLAN_COUPON_KINDS)[number];
export const PLAN_COUPON_DURATIONS = ['first_payment', 'first_months'] as const;
export type PlanCouponDuration = (typeof PLAN_COUPON_DURATIONS)[number];

// Like a shop's coupon code: letters, digits and hyphens, upper case, so "launch50" works too
export const PLAN_COUPON_CODE_MAX = 20;
export const planCouponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,19}$/, errorCode('billing_coupon_format'));

// Why a coupon was not taken. Error codes, so the app's words for them live in errors.*. A quote
// answers the reason and still shows the prices; a checkout with it is refused
export const BILLING_COUPON_PROBLEMS = [
  'billing_coupon_unknown',
  'billing_coupon_not_active',
  'billing_coupon_used_up',
  'billing_coupon_not_for_plan',
  'billing_coupon_used_before',
  'billing_coupon_not_for_addons',
] as const satisfies readonly ErrorCode[];
export type BillingCouponProblem = (typeof BILLING_COUPON_PROBLEMS)[number];

// The transaction id the API gives each try and SSLCommerz sends back: 20 random upper-case
// letters and digits, as the shop's (storefront.ts), so the fake gateway's val_id reads both
export const billingTranIdSchema = z.string().regex(/^[A-Z0-9]{20}$/);

// ---------------------------------------------------------------------------------------------
// What the person picks

export const billingAddonChoiceSchema = z.object({
  code: planCodeSchema,
  quantity: z.number().int().min(1).max(BILLING_ADDON_MAX_QUANTITY),
});

export const billingChoiceSchema = z.object({
  planCode: planCodeSchema,
  interval: z.enum(PLAN_INTERVALS),
  // The add-ons and modules to have from now on, with how many of each: the whole list, not what
  // to add. Leaving one out removes it when the paid days end (B5)
  addons: z
    .array(billingAddonChoiceSchema)
    .max(BILLING_MAX_ADDONS)
    .default([])
    .refine(
      (list) => new Set(list.map((addon) => addon.code)).size === list.length,
      errorCode('billing_addon_twice'),
    ),
  couponCode: planCouponCodeSchema.nullable().default(null),
});
export type BillingChoice = z.output<typeof billingChoiceSchema>;

// The checkout sends the total the person saw. When a release, a coupon's last use or the clock
// changed it since, the API refuses (billing_quote_changed) instead of charging another amount
export const billingCheckoutInputSchema = billingChoiceSchema.extend({
  total: z.string().regex(/^\d{1,15}(?:\.\d{1,4})?$/, errorCode('money_format')),
});
export type BillingCheckoutInput = z.output<typeof billingCheckoutInputSchema>;

// ---------------------------------------------------------------------------------------------
// The answers

// One thing bought. amount = quantity × unitPrice, or (prorated) its share of the days left
export const billingLineSchema = z.object({
  code: z.string(),
  type: z.enum(PLAN_PRODUCT_TYPES),
  name: localizedTextSchema,
  interval: z.enum(PLAN_INTERVALS),
  quantity: z.number().int().min(1),
  unitPrice: z.string(),
  amount: z.string(),
  prorated: z.boolean(),
});
export type BillingLine = z.infer<typeof billingLineSchema>;

export const billingQuoteSchema = z.object({
  // The release the prices come from: the newest one
  release: z.number().int().min(1),
  kind: z.enum(SUBSCRIPTION_CHANGE_KINDS),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  lines: z.array(billingLineSchema).min(1),
  subtotal: z.string(),
  coupon: z.object({ code: z.string(), discount: z.string() }).nullable(),
  // A coupon that was typed and not taken, and why; the prices are then without it
  couponProblem: z.enum(BILLING_COUPON_PROBLEMS).nullable(),
  // The unused days of the plan being replaced, taken off (an upgrade only)
  credit: z.string(),
  total: z.string(),
  // The total was raised to BILLING_MIN_CHARGE (B4)
  minimumCharge: z.boolean(),
});
export type BillingQuote = z.infer<typeof billingQuoteSchema>;

const personRefSchema = z.object({ id: z.uuid(), name: z.string() });

export const subscriptionPaymentSchema = z.object({
  id: z.uuid(),
  status: z.enum(SUBSCRIPTION_PAYMENT_STATUSES),
  kind: z.enum(SUBSCRIPTION_CHANGE_KINDS),
  method: z.enum(SUBSCRIPTION_PAYMENT_METHODS),
  release: z.number().int().min(1),
  plan: z.object({ code: z.string(), name: localizedTextSchema }),
  interval: z.enum(PLAN_INTERVALS),
  lines: z.array(billingLineSchema),
  subtotal: z.string(),
  discount: z.string(),
  couponCode: z.string().nullable(),
  credit: z.string(),
  total: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
  // When its days began to count. null while they wait for the paid days before them to end, and
  // on a payment that was never paid
  appliedAt: z.iso.datetime().nullable(),
  // The gateway's name for how it was paid ("BKASH-BKash", "VISA-Dutch Bangla")
  paidWith: z.string().nullable(),
  // From the moment it is paid. download is null until the worker has drawn the PDF
  receipt: z.object({ number: z.string(), download: signedUrlSchema.nullable() }).nullable(),
  createdAt: z.iso.datetime(),
  // null once that person's account is gone, and on a payment Finance typed (24d)
  createdBy: personRefSchema.nullable(),
});
export type SubscriptionPayment = z.infer<typeof subscriptionPaymentSchema>;

export const subscriptionPaymentPageSchema = pageOf(subscriptionPaymentSchema);
export type SubscriptionPaymentPage = z.infer<typeof subscriptionPaymentPageSchema>;

// url: the gateway's page to open. null when nothing was to pay (the payment is paid already), or
// when the gateway opened no page (status not_opened; the person tries again)
export const billingCheckoutSchema = z.object({
  payment: subscriptionPaymentSchema,
  url: z.url().nullable(),
});
export type BillingCheckout = z.infer<typeof billingCheckoutSchema>;

// What SSLCommerz posts to both paths, as form fields with its own names. Only the two ids are
// read: everything else in the post is what a browser (or a stranger) sent, so the API asks the
// gateway itself, as the shop does (shopGatewayPostSchema). On the return path a missing or
// broken tran_id still sends the browser to the Plan and billing page (the API answers 303 to
// anything), so the id is only checked there, not here
export const billingGatewayPostSchema = z.object({
  tran_id: z.string().max(64).optional(),
  val_id: z
    .string()
    .max(64)
    .optional()
    .transform((value) => (value === undefined || value.trim() === '' ? null : value.trim())),
});

export const billingNoticeAnswerSchema = z.object({ received: z.literal(true) });

const paymentParamsSchema = z.object({ paymentId: z.uuid() });

export const billingPaymentRoutes = {
  quote: defineRoute({
    method: 'POST',
    path: '/billing/quote',
    summary: 'What a plan, its add-ons and a coupon would cost now, and when the days start',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    body: billingChoiceSchema,
    response: billingQuoteSchema,
  }),
  checkout: defineRoute({
    method: 'POST',
    path: '/billing/checkout',
    summary: "Start a payment: opens Omnivo's SSLCommerz page for the quoted total",
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 201,
    body: billingCheckoutInputSchema,
    response: billingCheckoutSchema,
  }),
  list: defineRoute({
    method: 'GET',
    path: '/billing/payments',
    summary: "The workspace's payments for its plan, newest first",
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    query: pageQuerySchema,
    response: subscriptionPaymentPageSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/billing/payments/:paymentId',
    summary: 'One payment, with its receipt once paid',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    params: paymentParamsSchema,
    response: subscriptionPaymentSchema,
  }),
  // The return page asks this when the payment is still started: the gateway is asked again by
  // the try's transaction id (a browser that came back without the gateway's post, a notice that
  // never came)
  check: defineRoute({
    method: 'POST',
    path: '/billing/payments/:paymentId/check',
    summary: 'Ask the gateway again about a payment that is still started',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    params: paymentParamsSchema,
    response: subscriptionPaymentSchema,
  }),
  // SSLCommerz posts the browser here, then the API sends it on to the Plan and billing page
  gatewayReturn: defineRoute({
    method: 'POST',
    path: BILLING_RETURN_PATH,
    summary: "SSLCommerz's return: settles the try, then sends the browser to the app",
    auth: 'public',
    status: 303,
    bodyType: 'form',
    body: billingGatewayPostSchema,
    response: redirectSchema,
  }),
  // SSLCommerz's own server (its IPN). Answered 200 whatever the try, so the gateway stops asking;
  // a notice that comes twice changes nothing the second time
  gatewayNotice: defineRoute({
    method: 'POST',
    path: BILLING_NOTICE_PATH,
    summary: "SSLCommerz's server-to-server notice (IPN) for a payment",
    auth: 'public',
    status: 200,
    bodyType: 'form',
    body: billingGatewayPostSchema,
    response: billingNoticeAnswerSchema,
  }),
};

// ---------------------------------------------------------------------------------------------
// The rules (pure: the API reads the rows, these decide)

// interval later than `at`, in UTC calendar months. A day the month does not have is its last day:
// 31 Jan + 1 month = 28 Feb (29 in a leap year), so a period never runs into the next month.
// UTC and not the workspace's time zone: the end is an instant, and the app shows it in the
// workspace's own time
export function addPeriod(at: Date, interval: PlanInterval): Date {
  const months = interval === 'month' ? 1 : 12;
  const result = new Date(at.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

// What a product costs a month: its month price, else its year price ÷ 12. Only to say which of
// two plans is the bigger one (B2). null = it has no price
export function monthlyRankOf(
  prices: readonly { interval: PlanInterval; amount: string }[],
): string | null {
  const month = prices.find((price) => price.interval === 'month');
  if (month !== undefined) return month.amount;
  const year = prices.find((price) => price.interval === 'year');
  return year === undefined ? null : prorateMoney(year.amount, '1', '12');
}

// The subscription as the rules need it
export interface BillingCurrent {
  periodKind: SubscriptionPeriodKind;
  status: SubscriptionStatus;
  planCode: string | null;
  // The interval paid for; null in the trial and on a free plan
  interval: PlanInterval | null;
  // monthlyRankOf the plan now (from what it was bought at); null in the trial
  planRank: string | null;
  addons: ReadonlyMap<string, number>;
  periodStartedAt: Date;
  accessEndsAt: Date | null;
  // A paid period already waits to start (B3)
  hasNextPeriod: boolean;
}

export interface BillingTarget {
  planCode: string;
  interval: PlanInterval;
  planRank: string;
  addons: ReadonlyMap<string, number>;
}

export type BillingChange =
  | { ok: true; kind: SubscriptionChangeKind; startsAt: Date; endsAt: Date }
  | { ok: false; problem: 'billing_period_ahead' | 'billing_nothing_to_buy' };

function addonsChange(
  from: ReadonlyMap<string, number>,
  to: ReadonlyMap<string, number>,
): 'same' | 'more' | 'fewer' {
  let more = false;
  for (const [code, quantity] of from) {
    if ((to.get(code) ?? 0) < quantity) return 'fewer';
  }
  for (const [code, quantity] of to) {
    if (quantity > (from.get(code) ?? 0)) more = true;
  }
  return more ? 'more' : 'same';
}

// What a payment for `target` does, and when its days start (decision 9, B1–B5)
export function billingChangeOf(
  current: BillingCurrent,
  target: BillingTarget,
  now: Date,
): BillingChange {
  // B3: one paid period ahead at most. Anything bought now would have to fit around it
  if (current.hasNextPeriod) return { ok: false, problem: 'billing_period_ahead' };

  const fromNow = (kind: SubscriptionChangeKind): BillingChange => ({
    ok: true,
    kind,
    startsAt: now,
    endsAt: addPeriod(now, target.interval),
  });

  // The Free plan never ends; choosing it again buys nothing
  if (current.periodKind === 'free') {
    if (current.planCode === target.planCode && target.addons.size === 0) {
      return { ok: false, problem: 'billing_nothing_to_buy' };
    }
    return fromNow('start');
  }

  const end = current.accessEndsAt;
  const running = end !== null && now < end;
  // B1: paying during the trial keeps the trial's days; the plan starts when they end
  if (current.periodKind === 'trial') {
    return running
      ? { ok: true, kind: 'start', startsAt: end, endsAt: addPeriod(end, target.interval) }
      : fromNow('start');
  }
  // Paid days that ended (the grace days, or read only): nothing is left to wait for
  if (!running || current.planRank === null || current.interval === null) return fromNow('start');

  const atEnd = (kind: SubscriptionChangeKind): BillingChange => ({
    ok: true,
    kind,
    startsAt: end,
    endsAt: addPeriod(end, target.interval),
  });

  // B2: the bigger plan is the one that costs more a month
  const rank = compareMoney(target.planRank, current.planRank);
  if (rank > 0) return fromNow('upgrade');
  if (rank < 0) return atEnd('downgrade');
  if (target.interval !== current.interval) {
    return target.interval === 'year' ? fromNow('upgrade') : atEnd('downgrade');
  }
  // Another plan at the same price: it may lack something the workspace uses now, so it waits
  // for the paid days to end, like a smaller one
  if (target.planCode !== current.planCode) return atEnd('downgrade');

  switch (addonsChange(current.addons, target.addons)) {
    case 'fewer':
      return atEnd('downgrade');
    // B5: more add-ons start now and end with the plan's days
    case 'more':
      return { ok: true, kind: 'addons', startsAt: now, endsAt: end };
    case 'same':
      return atEnd('renew');
  }
}

// One product to put on the bill, with its price for the interval bought
export interface BillingItem {
  code: string;
  type: PlanProductType;
  name: { en: string; bn: string | null };
  quantity: number;
  unitPrice: string;
}

// The lines of a payment. An 'addons' payment buys only what is more than today's, for the share
// of the days left (B5); every other kind buys a whole period of everything
export function billingLinesOf(
  items: readonly BillingItem[],
  interval: PlanInterval,
  kind: SubscriptionChangeKind,
  current: {
    addons: ReadonlyMap<string, number>;
    periodStartedAt: Date;
    accessEndsAt: Date | null;
  },
  now: Date,
): BillingLine[] {
  if (kind !== 'addons') {
    return items.map((item) => ({
      code: item.code,
      type: item.type,
      name: item.name,
      interval,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      amount: multiplyMoney(String(item.quantity), item.unitPrice),
      prorated: false,
    }));
  }
  const end = current.accessEndsAt;
  if (end === null) throw new Error('An add-on payment needs paid days that end');
  const whole = end.getTime() - current.periodStartedAt.getTime();
  const left = Math.max(0, end.getTime() - now.getTime());
  const lines: BillingLine[] = [];
  for (const item of items) {
    if (item.type === 'plan') continue;
    const more = item.quantity - (current.addons.get(item.code) ?? 0);
    if (more <= 0) continue;
    const full = multiplyMoney(String(more), item.unitPrice);
    lines.push({
      code: item.code,
      type: item.type,
      name: item.name,
      interval,
      quantity: more,
      unitPrice: item.unitPrice,
      amount: prorateMoney(full, String(left), String(whole)),
      prorated: true,
    });
  }
  return lines;
}

// One stretch of paid days and what was paid for it (after its coupon, before any credit it took)
export interface PaidSegment {
  value: string;
  startsAt: Date;
  endsAt: Date;
}

// The money the unused days are worth (decision 9): each stretch's value × the part of it still
// ahead, cut down to the paisa. A stretch that has not started yet counts whole; one that ended
// counts nothing
export function unusedCredit(segments: readonly PaidSegment[], now: Date): string {
  const parts = segments.map((segment) => {
    const whole = segment.endsAt.getTime() - segment.startsAt.getTime();
    if (whole <= 0) return '0';
    const from = Math.max(now.getTime(), segment.startsAt.getTime());
    const left = Math.max(0, segment.endsAt.getTime() - from);
    return prorateMoneyDown(segment.value, String(left), String(whole));
  });
  return sumMoney(parts);
}

// A coupon as the rules need it. planCodes empty = every plan
export interface PlanCouponRule {
  code: string;
  kind: PlanCouponKind;
  // A percent (1 to 100) or an amount in taka
  value: string;
  startsAt: Date | null;
  endsAt: Date | null;
  maxUses: number | null;
  uses: number;
  planCodes: readonly string[];
  duration: PlanCouponDuration;
  // first_months only
  months: number | null;
}

export interface PlanCouponCheck {
  planCode: string;
  interval: PlanInterval;
  kind: SubscriptionChangeKind;
  // What the lines cost before the coupon
  subtotal: string;
  now: Date;
  // The workspace has a paid payment already
  paidBefore: boolean;
  // How many months this coupon already took off for this workspace
  monthsUsed: number;
}

export type PlanCouponResult =
  { ok: true; discount: string; months: number } | { ok: false; problem: BillingCouponProblem };

// Whether a coupon is taken, and how much it takes off (decision 11, B6). The use count is checked
// here and counted again when the payment is paid; two people taking the last use at once both
// keep it, because both have paid by then
export function judgePlanCoupon(
  rule: PlanCouponRule | undefined,
  check: PlanCouponCheck,
): PlanCouponResult {
  if (rule === undefined) return { ok: false, problem: 'billing_coupon_unknown' };
  const at = check.now.getTime();
  if (
    (rule.startsAt !== null && at < rule.startsAt.getTime()) ||
    (rule.endsAt !== null && at >= rule.endsAt.getTime())
  ) {
    return { ok: false, problem: 'billing_coupon_not_active' };
  }
  if (rule.maxUses !== null && rule.uses >= rule.maxUses) {
    return { ok: false, problem: 'billing_coupon_used_up' };
  }
  if (rule.planCodes.length > 0 && !rule.planCodes.includes(check.planCode)) {
    return { ok: false, problem: 'billing_coupon_not_for_plan' };
  }
  // A top-up of add-ons is not a period of the plan: neither "first payment" nor a month
  if (check.kind === 'addons') return { ok: false, problem: 'billing_coupon_not_for_addons' };

  const full =
    rule.kind === 'percent'
      ? percentOfMoney(check.subtotal, rule.value)
      : compareMoney(rule.value, check.subtotal) > 0
        ? check.subtotal
        : rule.value;

  if (rule.duration === 'first_payment') {
    if (check.paidBefore) return { ok: false, problem: 'billing_coupon_used_before' };
    return { ok: true, discount: full, months: 0 };
  }
  const left = (rule.months ?? 0) - check.monthsUsed;
  if (left <= 0) return { ok: false, problem: 'billing_coupon_used_before' };
  if (check.interval === 'month') return { ok: true, discount: full, months: 1 };
  // A year with 3 months of the coupon left gets 3/12 of its discount
  const months = Math.min(left, 12);
  return { ok: true, discount: prorateMoney(full, String(months), '12'), months };
}

export interface BillingCharge {
  // The credit taken: never more than what is left to pay
  credit: string;
  total: string;
  minimumCharge: boolean;
}

// What is charged: the lines, less the coupon, less the unused days. A credit bigger than the
// price is not paid back (the rest is lost); a total under SSLCommerz's ৳10 is raised to ৳10 (B4)
export function billingChargeOf(subtotal: string, discount: string, credit: string): BillingCharge {
  const value = subtractMoney(subtotal, discount);
  const used = compareMoney(credit, value) > 0 ? value : credit;
  const total = subtractMoney(value, used);
  if (!isZeroMoney(total) && compareMoney(total, BILLING_MIN_CHARGE) < 0) {
    return { credit: used, total: BILLING_MIN_CHARGE, minimumCharge: true };
  }
  return { credit: used, total, minimumCharge: false };
}
