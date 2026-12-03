import {
  addPeriod,
  BILLING_FAKE_GATEWAY_APP_PATH,
  type BillingCheckout,
  type BillingCheckoutInput,
  type BillingChoice,
  billingChangeOf,
  billingChargeOf,
  type BillingCurrent,
  type BillingItem,
  billingLinesOf,
  type BillingQuote,
  type BillingUsage,
  combineEntitlements,
  compareMoney,
  type EntitlementSource,
  GRACE_DAYS,
  hasFeature,
  isZeroMoney,
  judgePlanCoupon,
  limitOf,
  monthlyRankOf,
  PLAN_LIMIT_KEYS,
  type PlanCouponRule,
  type PlanEntitlement,
  planFeatureOf,
  type PlanFlagKey,
  type PlanInterval,
  type PlanLimitKey,
  type PlanPrice,
  type PublicPlan,
  type PublicPlanCatalog,
  type RouteDef,
  runsWhenReadOnly,
  subscriptionStatus,
  type SubscriptionPayment,
  type SubscriptionPeriodKind,
  subtractMoney,
  sumMoney,
  TRIAL_DAYS,
  TRIAL_ENTITLEMENTS,
  unusedCredit,
  type WorkspacePlan,
} from '@omnivo/contracts';

import { API_URL } from '../lib/api';
import { mockPaymentId, mockPlan, OWNER } from './fixtures';
import { MockProblem, problem } from './mock';
import { isOpen } from './people-data';
import type { WorkspaceData } from './workspace-data';

// Step 24c: the workspace's plan and its payments, for the banner, the locks, the limit lines and
// the two billing pages. The quote uses the contracts' own rules (billingChangeOf,
// billingLinesOf, judgePlanCoupon, billingChargeOf, unusedCredit), so the mock's prices and start
// dates are the API's. What it does not do: the gateway. A real payment page posts the browser to
// the API's return path, a navigation MSW never sees, and the page reload that follows starts the
// mock afresh anyway (handlers.ts keeps nothing across a reload). A ৳0 payment needs no gateway
// and is paid here at once; the round trip through SSLCommerz is the real API's, tried in 24c.6.

const DAY_MS = 24 * 60 * 60 * 1000;
// The release the website shows now, as the console would have published it
const RELEASE = 3;
const RELEASED_AT = '2026-11-20T04:00:00.000Z';
// How long the pretend worker takes to draw a receipt: long enough to see "Preparing the receipt…"
const RECEIPT_DELAY_MS = 1_500;

// ---------------------------------------------------------------------------------------------
// The catalog: the website's cards, and what each product gives (the release's entitlements,
// which the public answer leaves out)

interface MockProduct {
  card: PublicPlan;
  entitlements: PlanEntitlement[];
}

function prices(month: string | null, year: string | null): PlanPrice[] {
  const list: PlanPrice[] = [];
  if (month !== null) {
    list.push({ id: crypto.randomUUID(), interval: 'month', currency: 'BDT', amount: month });
  }
  if (year !== null) {
    list.push({ id: crypto.randomUUID(), interval: 'year', currency: 'BDT', amount: year });
  }
  return list;
}

function limits(values: Record<PlanLimitKey, number | null>): PlanEntitlement[] {
  return PLAN_LIMIT_KEYS.map((key) => ({ key, limit: values[key] }));
}

const flag = (key: PlanFlagKey): PlanEntitlement => ({ key, limit: null });

// In the website's order: the Free plan, the two that can be bought, "Talk to us", then the
// add-ons. Starter has the POS and nothing else, so a test on it sees every other lock
const PRODUCTS: readonly MockProduct[] = [
  {
    card: {
      code: 'free',
      type: 'plan',
      name: { en: 'Free', bn: 'ফ্রি' },
      audience: { en: 'One shop trying Omnivo', bn: 'Omnivo চালিয়ে দেখা একটা দোকান' },
      bullets: [{ en: 'Accounts, stock and sales', bn: 'হিসাব, স্টক আর বিক্রি' }],
      badge: null,
      highlight: false,
      contactSales: false,
      prices: prices('0.00', null),
    },
    entitlements: limits({
      'limit.users': 2,
      'limit.branches': 1,
      'limit.pos_registers': 0,
      'limit.invoices_per_month': 50,
    }),
  },
  {
    card: {
      code: 'starter',
      type: 'plan',
      name: { en: 'Starter', bn: 'স্টার্টার' },
      audience: { en: 'A shop or a small depot', bn: 'একটা দোকান বা ছোট ডিপো' },
      bullets: [
        { en: 'Point of sale', bn: 'পয়েন্ট অফ সেল' },
        { en: '5 users, 1 branch', bn: '৫ জন user, ১টা শাখা' },
      ],
      badge: null,
      highlight: false,
      contactSales: false,
      prices: prices('1500.00', '15000.00'),
    },
    entitlements: [
      flag('feature.pos'),
      ...limits({
        'limit.users': 5,
        'limit.branches': 1,
        'limit.pos_registers': 1,
        'limit.invoices_per_month': 500,
      }),
    ],
  },
  {
    card: {
      code: 'growth',
      type: 'plan',
      name: { en: 'Growth', bn: 'গ্রোথ' },
      audience: {
        en: 'Distributors and factories with a few branches',
        bn: 'কয়েকটা শাখার distributor আর কারখানা',
      },
      bullets: [
        { en: 'Purchase, approvals and the online shop', bn: 'কেনাকাটা, approval আর অনলাইন শপ' },
        { en: '15 users, 3 branches', bn: '১৫ জন user, ৩টা শাখা' },
      ],
      badge: { en: 'Most chosen', bn: 'সবচেয়ে বেশি নেওয়া' },
      highlight: true,
      contactSales: false,
      prices: prices('3500.00', '35000.00'),
    },
    entitlements: [
      flag('feature.purchase'),
      flag('feature.pos'),
      flag('feature.approvals'),
      flag('feature.storefront'),
      flag('feature.scheduled_reports'),
      ...limits({
        'limit.users': 15,
        'limit.branches': 3,
        'limit.pos_registers': 3,
        'limit.invoices_per_month': null,
      }),
    ],
  },
  {
    card: {
      code: 'enterprise',
      type: 'plan',
      name: { en: 'Enterprise', bn: 'এন্টারপ্রাইজ' },
      audience: { en: 'Groups of companies', bn: 'একাধিক কোম্পানির গ্রুপ' },
      bullets: [{ en: 'Everything, with no limit', bn: 'সবকিছু, কোনো সীমা ছাড়া' }],
      badge: null,
      highlight: false,
      contactSales: true,
      prices: [],
    },
    entitlements: TRIAL_ENTITLEMENTS.map((row) => ({ ...row })),
  },
  {
    card: {
      code: 'extra_users',
      type: 'addon',
      name: { en: 'Five more users', bn: 'আরও পাঁচজন user' },
      audience: { en: 'On top of the plan', bn: 'plan-এর উপরে' },
      bullets: [],
      badge: null,
      highlight: false,
      contactSales: false,
      prices: prices('500.00', '5000.00'),
    },
    entitlements: [{ key: 'limit.users', limit: 5 }],
  },
  {
    card: {
      code: 'extra_branch',
      type: 'addon',
      name: { en: 'One more branch', bn: 'আরও একটা শাখা' },
      audience: { en: 'On top of the plan', bn: 'plan-এর উপরে' },
      bullets: [],
      badge: null,
      highlight: false,
      contactSales: false,
      // Only by the month: a yearly choice leaves it out (the plans page's rule)
      prices: prices('800.00', null),
    },
    entitlements: [{ key: 'limit.branches', limit: 1 }],
  },
];

export function publicCatalog(): PublicPlanCatalog {
  return {
    release: RELEASE,
    publishedAt: RELEASED_AT,
    preview: false,
    products: PRODUCTS.map((product) => product.card),
  };
}

function productOf(code: string): MockProduct {
  const product = PRODUCTS.find((candidate) => candidate.card.code === code);
  if (product === undefined) throw new Error(`The mock catalog has no product ${code}`);
  return product;
}

// The platform's coupons (24d makes them in the console). One of each answer the plans page shows:
// a first payment at half price, a free first month (a ৳0 payment, with no gateway), one that has
// ended, and one for another plan
const COUPONS: readonly PlanCouponRule[] = [
  {
    code: 'LAUNCH50',
    kind: 'percent',
    value: '50',
    startsAt: null,
    endsAt: null,
    maxUses: null,
    uses: 0,
    planCodes: [],
    duration: 'first_payment',
    months: null,
  },
  {
    code: 'FIRSTMONTH',
    kind: 'percent',
    value: '100',
    startsAt: null,
    endsAt: null,
    maxUses: null,
    uses: 0,
    planCodes: [],
    duration: 'first_months',
    months: 1,
  },
  {
    code: 'EID2026',
    kind: 'percent',
    value: '20',
    startsAt: new Date('2026-03-25T00:00:00Z'),
    endsAt: new Date('2026-04-05T00:00:00Z'),
    maxUses: null,
    uses: 0,
    planCodes: [],
    duration: 'first_payment',
    months: null,
  },
  {
    code: 'GROWTH1000',
    kind: 'amount',
    value: '1000',
    startsAt: null,
    endsAt: null,
    maxUses: null,
    uses: 0,
    planCodes: ['growth'],
    duration: 'first_payment',
    months: null,
  },
];

// ---------------------------------------------------------------------------------------------
// The subscription

// A payment as the mock keeps it: the answer, and what only the server knows (the gateway's
// transaction id, how many months of its coupon it took, when its receipt is drawn)
interface MockPayment {
  payment: SubscriptionPayment;
  tranId: string | null;
  couponMonths: number;
  receiptReadyAt: number | null;
}

interface MockSubscription {
  periodKind: SubscriptionPeriodKind;
  // null in the trial
  planCode: string | null;
  // null in the trial and on the Free plan
  interval: PlanInterval | null;
  addons: Map<string, number>;
  periodStartedAt: Date;
  accessEndsAt: Date | null;
  graceEndsAt: Date | null;
  chosenPlanCode: string | null;
  // A test's flags and limits in place of the plan's (fixtures.ts → MOCK_PLAN_KEY), until a payment
  // changes the plan
  override: { features?: PlanFlagKey[]; limits?: Partial<Record<PlanLimitKey, number | null>> };
  nextPaymentId: string | null;
  paymentsOff: boolean;
  // Newest first
  payments: MockPayment[];
  // The last receipt number given
  receipts: number;
}

// One subscription per workspace, made the first time it is read. A reload starts it again, like
// the rest of the mock
const subscriptions = new Map<string, MockSubscription>();

export function subscriptionOf(tenantId: string): MockSubscription {
  let subscription = subscriptions.get(tenantId);
  if (subscription === undefined) {
    subscription = seed(new Date());
    subscriptions.set(tenantId, subscription);
  }
  settleReceipts(subscription);
  return subscription;
}

function graceOf(end: Date): Date {
  return new Date(end.getTime() + GRACE_DAYS * DAY_MS);
}

// interval earlier than `at` (addPeriod backwards), for a paid period that ends `at`
function periodBefore(at: Date, interval: PlanInterval): Date {
  const result = new Date(at.getTime());
  result.setUTCMonth(result.getUTCMonth() - (interval === 'month' ? 1 : 12));
  return result;
}

function seed(now: Date): MockSubscription {
  const plan = mockPlan();
  const periodKind = plan?.periodKind ?? 'trial';
  const ends = new Date(now.getTime() + (plan?.endsInDays ?? 12) * DAY_MS);
  const subscription: MockSubscription = {
    periodKind,
    planCode:
      periodKind === 'trial'
        ? null
        : periodKind === 'free'
          ? 'free'
          : (plan?.planCode ?? 'starter'),
    interval: periodKind === 'paid' ? (plan?.interval ?? 'month') : null,
    addons: new Map(),
    periodStartedAt:
      periodKind === 'trial'
        ? new Date(ends.getTime() - TRIAL_DAYS * DAY_MS)
        : periodKind === 'paid'
          ? periodBefore(ends, plan?.interval ?? 'month')
          : new Date(now.getTime() - 30 * DAY_MS),
    accessEndsAt: periodKind === 'free' ? null : ends,
    graceEndsAt: periodKind === 'free' ? null : graceOf(ends),
    chosenPlanCode: plan?.chosenPlanCode ?? null,
    override: {
      ...(plan?.features !== undefined && { features: plan.features }),
      ...(plan?.limits !== undefined && { limits: plan.limits }),
    },
    nextPaymentId: null,
    paymentsOff: plan?.paymentsOff ?? false,
    payments: [],
    receipts: 0,
  };

  // The payment that bought the paid days running now, so the table has it and an upgrade has
  // unused days to take off. Its receipt was drawn long ago
  if (periodKind === 'paid' && subscription.planCode !== null && subscription.interval !== null) {
    const bought = madePayment({
      planCode: subscription.planCode,
      interval: subscription.interval,
      kind: 'start',
      startsAt: subscription.periodStartedAt,
      endsAt: ends,
      createdAt: subscription.periodStartedAt,
    });
    payInto(subscription, bought, subscription.periodStartedAt);
    bought.payment.appliedAt = subscription.periodStartedAt.toISOString();
    bought.receiptReadyAt = 0;
    subscription.payments.push(bought);

    // A paid period waiting: decision 52, the access runs on to its end at once
    if (plan?.next === true) {
      const next = madePayment({
        planCode: subscription.planCode,
        interval: subscription.interval,
        kind: 'renew',
        startsAt: ends,
        endsAt: addPeriod(ends, subscription.interval),
        createdAt: new Date(now.getTime() - DAY_MS),
      });
      payInto(subscription, next, new Date(now.getTime() - DAY_MS));
      next.receiptReadyAt = 0;
      subscription.payments.unshift(next);
      subscription.nextPaymentId = next.payment.id;
      subscription.accessEndsAt = new Date(next.payment.endsAt);
      subscription.graceEndsAt = graceOf(new Date(next.payment.endsAt));
    }
  }

  // The tries that did not pay, newest first, an hour apart, for the plan the workspace has (or
  // Growth in the trial and on the Free plan, the plan most people try first)
  const tried = subscription.periodKind === 'paid' ? subscription.planCode : 'growth';
  (plan?.tries ?? []).forEach((status, index) => {
    const createdAt = new Date(now.getTime() - (index + 1) * 60 * 60 * 1000);
    const made = madePayment(
      {
        planCode: tried ?? 'growth',
        interval: subscription.interval ?? 'month',
        kind: subscription.periodKind === 'paid' ? 'renew' : 'start',
        startsAt: subscription.accessEndsAt ?? createdAt,
        endsAt: addPeriod(subscription.accessEndsAt ?? createdAt, subscription.interval ?? 'month'),
        createdAt,
      },
      mockPaymentId(index),
    );
    made.payment.status = status;
    subscription.payments.splice(index, 0, made);
  });
  return subscription;
}

// The days running now, and whether a period waits: what the rules need
function currentOf(subscription: MockSubscription, now: Date): BillingCurrent {
  const plan = subscription.planCode === null ? null : productOf(subscription.planCode);
  return {
    periodKind: subscription.periodKind,
    status: subscriptionStatus(subscription, now),
    planCode: subscription.planCode,
    interval: subscription.interval,
    planRank:
      plan === null || subscription.periodKind !== 'paid' ? null : monthlyRankOf(plan.card.prices),
    addons: subscription.addons,
    periodStartedAt: subscription.periodStartedAt,
    accessEndsAt: subscription.accessEndsAt,
    hasNextPeriod: subscription.nextPaymentId !== null,
  };
}

// What the plan and the add-ons give, as the API combines them, then the test's override
function entitlementsOf(subscription: MockSubscription) {
  const sources: EntitlementSource[] = [
    {
      type: 'plan',
      quantity: 1,
      entitlements:
        subscription.planCode === null
          ? TRIAL_ENTITLEMENTS
          : productOf(subscription.planCode).entitlements,
    },
    ...[...subscription.addons].map(([code, quantity]) => ({
      type: productOf(code).card.type,
      quantity,
      entitlements: productOf(code).entitlements,
    })),
  ];
  const combined = combineEntitlements(sources);
  const { features, limits: changed } = subscription.override;
  return {
    features: features ?? combined.features,
    limits: { ...combined.limits, ...changed },
  };
}

function findPayment(subscription: MockSubscription, id: string): MockPayment {
  const found = subscription.payments.find((candidate) => candidate.payment.id === id);
  // Another workspace's payment, or an id typed by hand: the API's 404
  if (found === undefined) throw new MockProblem(404, 'not_found');
  return found;
}

// GET /billing/plan: every member's app reads it (the banner, the locks, the limits)
export function workspacePlanOf(subscription: MockSubscription, now: Date): WorkspacePlan {
  const plan = subscription.planCode === null ? null : productOf(subscription.planCode);
  const next =
    subscription.nextPaymentId === null
      ? null
      : findPayment(subscription, subscription.nextPaymentId).payment;
  return {
    status: subscriptionStatus(subscription, now),
    periodKind: subscription.periodKind,
    plan: plan === null ? null : { code: plan.card.code, name: plan.card.name },
    interval: subscription.interval,
    accessEndsAt: subscription.accessEndsAt?.toISOString() ?? null,
    graceEndsAt: subscription.graceEndsAt?.toISOString() ?? null,
    chosenPlanCode: subscription.chosenPlanCode,
    entitlements: entitlementsOf(subscription),
    nextPeriod:
      next === null ? null : { plan: next.plan, interval: next.interval, startsAt: next.startsAt },
    serverTime: now.toISOString(),
  };
}

// GET /billing/usage: what each limit counts, the way the API counts it (24a decision 12)
export function usageOf(
  data: WorkspaceData,
  subscription: MockSubscription,
  now: Date,
): BillingUsage {
  const entitlements = entitlementsOf(subscription);
  // This month in the workspace's own time zone: "2026-12" (en-CA writes the year first)
  const invoiceMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: data.settings.timezone,
    year: 'numeric',
    month: '2-digit',
  }).format(now);
  const used: Record<PlanLimitKey, number> = {
    'limit.users': data.people.members.length + data.people.invitations.filter(isOpen).length,
    'limit.branches': data.branches.filter((branch) => branch.archivedAt === null).length,
    'limit.pos_registers': data.pos.registers.filter((register) => register.archivedAt === null)
      .length,
    'limit.invoices_per_month': data.billing.invoices.filter(
      (invoice) => invoice.status === 'posted' && invoice.date.startsWith(invoiceMonth),
    ).length,
  };
  return {
    items: PLAN_LIMIT_KEYS.map((key) => ({
      key,
      used: used[key],
      limit: limitOf(entitlements, key),
    })),
    invoiceMonth,
  };
}

// ---------------------------------------------------------------------------------------------
// The plan's guard (the API's EntitlementGuard, with the contracts' lists)

// handlers.ts runs this before every mocked route (mock.ts → setRouteGate). Like the API: only a
// member's routes, read only first (paying opens both), then the flag of a route that starts work
export function planRefusal(subscription: MockSubscription, route: RouteDef): Response | null {
  if (route.auth !== 'bearer') return null;
  const feature = planFeatureOf(route);
  if (route.method === 'GET' && feature === undefined) return null;
  if (subscriptionStatus(subscription, new Date()) === 'read_only' && !runsWhenReadOnly(route)) {
    return problem(423, 'workspace_read_only');
  }
  if (feature !== undefined && !hasFeature(entitlementsOf(subscription), feature)) {
    return problem(403, 'plan_feature_missing', undefined, { feature });
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// The quote and the checkout

interface Priced {
  quote: BillingQuote;
  discount: string;
  couponMonths: number;
}

// A product of the catalog with its price for the interval, or the API's 422 that names it
function pricedProduct(
  code: string,
  types: readonly PublicPlan['type'][],
  interval: PlanInterval,
): { product: MockProduct; price: PlanPrice } {
  const product = PRODUCTS.find(
    (candidate) => candidate.card.code === code && types.includes(candidate.card.type),
  );
  const price = product?.card.prices.find((candidate) => candidate.interval === interval);
  if (product === undefined || product.card.contactSales || price === undefined) {
    throw new MockProblem(422, 'billing_plan_unavailable', undefined, { code });
  }
  return { product, price };
}

function priceChoice(subscription: MockSubscription, choice: BillingChoice, now: Date): Priced {
  const plan = pricedProduct(choice.planCode, ['plan'], choice.interval);
  const addons = choice.addons.map((addon) => ({
    ...pricedProduct(addon.code, ['addon', 'module'], choice.interval),
    quantity: addon.quantity,
  }));
  if (isZeroMoney(plan.price.amount) && addons.length > 0) {
    throw new MockProblem(422, 'billing_addons_free_plan');
  }
  const current = currentOf(subscription, now);
  const change = billingChangeOf(
    current,
    {
      planCode: plan.product.card.code,
      interval: choice.interval,
      planRank: monthlyRankOf(plan.product.card.prices) ?? plan.price.amount,
      addons: new Map(addons.map((addon) => [addon.product.card.code, addon.quantity])),
    },
    now,
  );
  if (!change.ok) throw new MockProblem(409, change.problem);

  const items: BillingItem[] = [{ ...plan, quantity: 1 }, ...addons].map(
    ({ product, price, quantity }) => ({
      code: product.card.code,
      type: product.card.type,
      name: product.card.name,
      quantity,
      unitPrice: price.amount,
    }),
  );
  const lines = billingLinesOf(items, choice.interval, change.kind, current, now);
  const subtotal = sumMoney(lines.map((line) => line.amount));

  const paid = subscription.payments.filter((made) => made.payment.status === 'paid');
  let coupon: BillingQuote['coupon'] = null;
  let couponProblem: BillingQuote['couponProblem'] = null;
  let discount = '0';
  let couponMonths = 0;
  if (choice.couponCode !== null) {
    const code = choice.couponCode;
    const judged = judgePlanCoupon(
      COUPONS.find((candidate) => candidate.code === code),
      {
        planCode: choice.planCode,
        interval: choice.interval,
        kind: change.kind,
        subtotal,
        now,
        paidBefore: paid.length > 0,
        monthsUsed: paid
          .filter((made) => made.payment.couponCode === code)
          .reduce((sum, made) => sum + made.couponMonths, 0),
      },
    );
    if (judged.ok) {
      coupon = { code, discount: judged.discount };
      discount = judged.discount;
      couponMonths = judged.months;
    } else {
      couponProblem = judged.problem;
    }
  }

  // An upgrade takes off the unused days of this period's payments (the API's creditOf)
  const credit =
    change.kind === 'upgrade'
      ? unusedCredit(
          paid
            .filter(
              ({ payment }) =>
                payment.appliedAt !== null &&
                Date.parse(payment.startsAt) >= subscription.periodStartedAt.getTime() &&
                Date.parse(payment.endsAt) > now.getTime(),
            )
            .map(({ payment }) => ({
              value: subtractMoney(payment.subtotal, payment.discount),
              startsAt: new Date(payment.startsAt),
              endsAt: new Date(payment.endsAt),
            })),
          now,
        )
      : '0';
  const charge = billingChargeOf(subtotal, discount, credit);
  return {
    quote: {
      release: RELEASE,
      kind: change.kind,
      startsAt: change.startsAt.toISOString(),
      endsAt: change.endsAt.toISOString(),
      lines,
      subtotal,
      coupon,
      couponProblem,
      credit: charge.credit,
      total: charge.total,
      minimumCharge: charge.minimumCharge,
    },
    discount,
    couponMonths,
  };
}

// The API asks for its store first: without one, even the quote is 503 (the page then shows the
// prices it has and no Pay)
function assertPaymentsOn(subscription: MockSubscription): void {
  if (subscription.paymentsOff) throw new MockProblem(503, 'billing_payments_off');
}

export function quoteFor(subscription: MockSubscription, choice: BillingChoice): BillingQuote {
  assertPaymentsOn(subscription);
  return priceChoice(subscription, choice, new Date()).quote;
}

// 20 upper-case letters and digits, like the API's newTranId (billingTranIdSchema)
function newTranId(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function madePayment(
  from: {
    planCode: string;
    interval: PlanInterval;
    kind: SubscriptionPayment['kind'];
    startsAt: Date;
    endsAt: Date;
    createdAt: Date;
  },
  id: string = crypto.randomUUID(),
): MockPayment {
  const plan = productOf(from.planCode);
  const amount = plan.card.prices.find((price) => price.interval === from.interval)?.amount ?? '0';
  return {
    payment: {
      id,
      status: 'started',
      kind: from.kind,
      method: 'sslcommerz',
      release: RELEASE,
      plan: { code: plan.card.code, name: plan.card.name },
      interval: from.interval,
      lines: [
        {
          code: plan.card.code,
          type: 'plan',
          name: plan.card.name,
          interval: from.interval,
          quantity: 1,
          unitPrice: amount,
          amount,
          prorated: false,
        },
      ],
      subtotal: amount,
      discount: '0',
      couponCode: null,
      credit: '0',
      total: amount,
      startsAt: from.startsAt.toISOString(),
      endsAt: from.endsAt.toISOString(),
      paidAt: null,
      appliedAt: null,
      paidWith: null,
      receipt: null,
      createdAt: from.createdAt.toISOString(),
      createdBy: { id: OWNER.id, name: OWNER.fullName },
    },
    tranId: newTranId(),
    couponMonths: 0,
    receiptReadyAt: null,
  };
}

// A receipt number with no gap per fiscal year (July – June): OMN-2026-27-00001
function receiptNumber(subscription: MockSubscription, at: Date): string {
  subscription.receipts += 1;
  const year = at.getUTCMonth() >= 6 ? at.getUTCFullYear() : at.getUTCFullYear() - 1;
  const next = String((year + 1) % 100).padStart(2, '0');
  return `OMN-${String(year)}-${next}-${String(subscription.receipts).padStart(5, '0')}`;
}

// The payment says paid, with its receipt number; the pretend worker draws the PDF a moment later
function payInto(subscription: MockSubscription, made: MockPayment, at: Date): void {
  made.payment.status = 'paid';
  made.payment.paidAt = at.toISOString();
  made.payment.receipt = { number: receiptNumber(subscription, at), download: null };
  made.receiptReadyAt = Date.now() + RECEIPT_DELAY_MS;
}

// The worker's receipt job, finished on the first read after its delay (like settleExports)
function settleReceipts(subscription: MockSubscription): void {
  for (const made of subscription.payments) {
    const { receipt } = made.payment;
    // Only a paid payment has a receipt; one with its PDF already drawn is done
    if (receipt?.download !== null || made.receiptReadyAt === null) continue;
    if (Date.now() < made.receiptReadyAt) continue;
    receipt.download = {
      url: `${API_URL}/mock-storage/receipts/${receipt.number}.pdf`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };
  }
}

// A paid payment's days start counting (the API's applyPayment): a period's payment replaces the
// plan, its days and its add-ons; an add-ons payment only adds to them
function applyPayment(subscription: MockSubscription, made: MockPayment, now: Date): void {
  const { payment } = made;
  const addons = payment.lines.filter((line) => line.type !== 'plan');
  if (payment.kind === 'addons') {
    for (const line of addons) {
      subscription.addons.set(line.code, (subscription.addons.get(line.code) ?? 0) + line.quantity);
    }
  } else {
    const free = isZeroMoney(payment.lines[0]?.unitPrice ?? '0');
    const end = new Date(payment.endsAt);
    subscription.periodKind = free ? 'free' : 'paid';
    subscription.planCode = payment.plan.code;
    subscription.interval = free ? null : payment.interval;
    subscription.periodStartedAt = new Date(payment.startsAt);
    subscription.accessEndsAt = free ? null : end;
    subscription.graceEndsAt = free ? null : graceOf(end);
    subscription.nextPaymentId = null;
    subscription.addons = new Map(addons.map((line) => [line.code, line.quantity]));
    // The plan bought is what the workspace has now, not the test's flags
    subscription.override = {};
  }
  payment.appliedAt = now.toISOString();
}

// Where a paid payment's days go (the API's placementOf, for the payments this mock pays: ৳0
// ones, made a moment ago from a fresh quote, so "nowhere" cannot happen here)
function settlePaid(subscription: MockSubscription, made: MockPayment, now: Date): void {
  const { payment } = made;
  const end = subscription.accessEndsAt;
  const running = subscription.periodKind !== 'free' && end !== null && now < end;
  if (payment.kind === 'addons') {
    applyPayment(subscription, made, now);
    return;
  }
  const waits =
    running &&
    (payment.kind === 'renew' ||
      payment.kind === 'downgrade' ||
      (payment.kind === 'start' && subscription.periodKind === 'trial'));
  if (!waits) {
    payment.startsAt = now.toISOString();
    payment.endsAt = addPeriod(now, payment.interval).toISOString();
    applyPayment(subscription, made, now);
    return;
  }
  // The period waits; decision 52: the access runs on to its end at once (not for the Free plan)
  payment.startsAt = end.toISOString();
  payment.endsAt = addPeriod(end, payment.interval).toISOString();
  subscription.nextPaymentId = payment.id;
  if (!isZeroMoney(payment.lines[0]?.unitPrice ?? '0')) {
    subscription.accessEndsAt = new Date(payment.endsAt);
    subscription.graceEndsAt = graceOf(new Date(payment.endsAt));
  }
}

// POST /billing/checkout. The quote again, the total the person saw, then a payment. A total of ৳0
// is paid at once; any other opens the fake gateway's page in the app, as the API's FakeGateway
// does (its address is the app's own, so the mock builds it from the page's origin)
export function checkout(
  subscription: MockSubscription,
  input: BillingCheckoutInput,
): BillingCheckout {
  assertPaymentsOn(subscription);
  const now = new Date();
  const { quote, discount, couponMonths } = priceChoice(subscription, input, now);
  if (quote.couponProblem !== null) {
    throw new MockProblem(422, quote.couponProblem, { couponCode: [quote.couponProblem] });
  }
  if (compareMoney(input.total, quote.total) !== 0) {
    throw new MockProblem(409, 'billing_quote_changed');
  }
  const plan = productOf(input.planCode);
  const free = isZeroMoney(quote.total);
  const made: MockPayment = {
    payment: {
      id: crypto.randomUUID(),
      status: 'started',
      kind: quote.kind,
      method: free ? 'none' : 'sslcommerz',
      release: quote.release,
      plan: { code: plan.card.code, name: plan.card.name },
      interval: input.interval,
      lines: quote.lines,
      subtotal: quote.subtotal,
      discount,
      couponCode: quote.coupon?.code ?? null,
      credit: quote.credit,
      total: quote.total,
      startsAt: quote.startsAt,
      endsAt: quote.endsAt,
      paidAt: null,
      appliedAt: null,
      paidWith: null,
      receipt: null,
      createdAt: now.toISOString(),
      createdBy: { id: OWNER.id, name: OWNER.fullName },
    },
    tranId: free ? null : newTranId(),
    couponMonths,
    receiptReadyAt: null,
  };
  subscription.payments.unshift(made);
  if (free) {
    payInto(subscription, made, now);
    settlePaid(subscription, made, now);
    return { payment: made.payment, url: null };
  }
  const url = new URL(BILLING_FAKE_GATEWAY_APP_PATH, window.location.origin);
  url.search = new URLSearchParams({ tranId: made.tranId ?? '', amount: quote.total }).toString();
  return { payment: made.payment, url: url.toString() };
}

// GET /billing/payments(/:id). The list newest first; the handler pages it
export function paymentsOf(subscription: MockSubscription): SubscriptionPayment[] {
  return subscription.payments.map((made) => made.payment);
}

export function paymentOf(subscription: MockSubscription, id: string): SubscriptionPayment {
  return findPayment(subscription, id).payment;
}

// POST /billing/payments/:id/check. The API asks the gateway by the try's transaction id; the fake
// gateway keeps no table and knows no try that way (FakeGateway.find), so a started try stays
// started, as it does on a development server
export function checkPayment(subscription: MockSubscription, id: string): SubscriptionPayment {
  assertPaymentsOn(subscription);
  return findPayment(subscription, id).payment;
}
