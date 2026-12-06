import {
  billingChangeOf,
  billingChargeOf,
  type BillingChoice,
  type BillingCouponProblem,
  type BillingCurrent,
  type BillingItem,
  billingLinesOf,
  type BillingQuote,
  compareMoney,
  type ErrorCode,
  monthlyRankOf,
  type PlanCouponRule,
  type PlanPrice,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  judgePlanCoupon,
  planSnapshotSchema,
  subtractMoney,
  sumMoney,
  unusedCredit,
} from '@omnivo/contracts';
import {
  planCoupons,
  planReleases,
  type SubscriptionPaymentLine,
  subscriptionPayments,
  tenantSubscriptionItems,
  tenantSubscriptions,
} from '@omnivo/db';
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, sql } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { statusOf, type SubscriptionItemRow, tenantPlanOf } from './workspace-plan.js';

// Step 24b: what a choice of plan, add-ons and coupon costs now, read from the newest release and
// the workspace's own rows, and decided by the contracts' pure rules (billing-payments.ts). The
// quote route answers it; the checkout works it out again in its own transaction, under the
// subscription's lock, and charges only when the total is still the one the person saw.
//
// Every function here takes a transaction that is omnivo_platform already (billing-db.ts):
// omnivo_app may not read a release, a coupon or lock the subscription (FOR UPDATE needs a right
// to UPDATE, which only the platform's role has).

export type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;
export type PaymentRow = typeof subscriptionPayments.$inferSelect;

// The workspace's subscription, locked until the transaction ends. Every writer of a workspace's
// billing (the checkout, the settle, the sweep) takes this lock first, so two of them never decide
// on the same days at once, and never wait for each other in a circle
export async function lockSubscription(
  tx: Transaction,
  tenantId: string,
): Promise<SubscriptionRow> {
  const [row] = await tx
    .select()
    .from(tenantSubscriptions)
    .where(eq(tenantSubscriptions.tenantId, tenantId))
    .for('update');
  // The trigger on tenants (0095) makes one for every workspace: a missing row is a bug, not a
  // workspace without a plan
  if (row === undefined) throw new Error(`tenant_subscriptions row missing for tenant ${tenantId}`);
  return row;
}

export function itemsOf(tx: Transaction, tenantId: string): Promise<SubscriptionItemRow[]> {
  return tx
    .select()
    .from(tenantSubscriptionItems)
    .where(eq(tenantSubscriptionItems.tenantId, tenantId))
    .orderBy(asc(tenantSubscriptionItems.code));
}

function unavailable(code: string): AppError {
  return new AppError(422, 'billing_plan_unavailable', `${code} can't be bought now.`, {
    params: { code },
  });
}

// The newest release, the one the website shows. Its JSON was written by another version of the
// code, so it is checked, never trusted; a release this code cannot read sells nothing, like no
// release at all
async function newestRelease(
  tx: Transaction,
): Promise<{ number: number; snapshot: PlanSnapshot } | null> {
  const [release] = await tx
    .select({ number: planReleases.number, snapshot: planReleases.snapshot })
    .from(planReleases)
    .orderBy(desc(planReleases.number))
    .limit(1);
  if (release === undefined) return null;
  const snapshot = planSnapshotSchema.safeParse(release.snapshot);
  return snapshot.success ? { number: release.number, snapshot: snapshot.data } : null;
}

// One product of the release with its price for the interval, or a 422 that names it. "Contact
// sales" has no price to pay online, and a product without a price for the interval cannot be
// bought by it (a yearly-only add-on on a monthly plan)
function pricedProduct(
  snapshot: PlanSnapshot,
  code: string,
  types: readonly PlanSnapshotProduct['type'][],
  interval: PlanPrice['interval'],
): { product: PlanSnapshotProduct; price: PlanPrice } {
  const product = snapshot.products.find(
    (candidate) => candidate.code === code && types.includes(candidate.type),
  );
  const price = product?.prices.find((candidate) => candidate.interval === interval);
  if (product === undefined || product.contactSales || price === undefined) throw unavailable(code);
  return { product, price };
}

// The money the unused days of the current period are worth (decision 44): every paid payment of
// this period that has started counting (the period's own, and any add-ons bought in it), each
// worth what was paid for it after its coupon and before any credit it took. Payments of an
// earlier period are left out by period_started_at: an upgrade starts a new period, so the days it
// already gave back are never given back twice
async function creditOf(
  tx: Transaction,
  tenantId: string,
  subscription: SubscriptionRow,
  now: Date,
): Promise<string> {
  const rows = await tx
    .select({
      subtotal: subscriptionPayments.subtotal,
      discount: subscriptionPayments.discount,
      startsAt: subscriptionPayments.startsAt,
      endsAt: subscriptionPayments.endsAt,
    })
    .from(subscriptionPayments)
    .where(
      and(
        eq(subscriptionPayments.tenantId, tenantId),
        eq(subscriptionPayments.status, 'paid'),
        isNotNull(subscriptionPayments.appliedAt),
        gte(subscriptionPayments.startsAt, subscription.periodStartedAt),
        gt(subscriptionPayments.endsAt, now),
      ),
    );
  return unusedCredit(
    rows.map((row) => ({
      value: subtractMoney(row.subtotal, row.discount),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
    })),
    now,
  );
}

// Step 24d: the plan's price for a bank transfer Finance types in the console (D6, D21, D26). A
// "Talk to us" plan has no price in the release, so Finance types the price agreed for one period;
// it has no price row either, so its id is null (the payment's column allows it on a bank transfer
// only). Every other plan takes its release price, and a typed price for it is refused: two prices
// for one plan would let a typo undercharge
function byHandPrice(
  snapshot: PlanSnapshot,
  code: string,
  interval: PlanPrice['interval'],
  typed: string | null,
): { product: PlanSnapshotProduct; price: { id: string | null; amount: string } } {
  const product = snapshot.products.find(
    (candidate) => candidate.code === code && candidate.type === 'plan',
  );
  if (product?.contactSales !== true) {
    if (typed !== null) {
      throw new AppError(
        422,
        'console_custom_price_not_allowed',
        `${code} has its own price in the release.`,
        { fieldErrors: { customPrice: ['console_custom_price_not_allowed'] } },
      );
    }
    return pricedProduct(snapshot, code, ['plan'], interval);
  }
  if (typed === null) {
    throw new AppError(422, 'console_custom_price_required', `Type the price agreed for ${code}.`, {
      fieldErrors: { customPrice: ['console_custom_price_required'] },
    });
  }
  return { product, price: { id: null, amount: typed } };
}

// A coupon as judgePlanCoupon() needs it, with what this workspace already had of it (decision
// 49): "paid before" is any paid payment, and the months are the sum of the paid payments' months
// of this coupon. Counted from paid payments only: a try that never paid took nothing
async function couponRuleOf(
  tx: Transaction,
  tenantId: string,
  code: string,
): Promise<{ id: string; rule: PlanCouponRule; paidBefore: boolean; monthsUsed: number } | null> {
  // An archived coupon is one nobody may take: the same answer as one that never was
  const [coupon] = await tx
    .select()
    .from(planCoupons)
    .where(and(eq(planCoupons.code, code), isNull(planCoupons.archivedAt)));
  if (coupon === undefined) return null;
  const [history] = await tx
    .select({
      paidBefore: sql<boolean>`count(*) > 0`,
      monthsUsed: sql<number>`coalesce(sum(${subscriptionPayments.couponMonths})
        FILTER (WHERE ${subscriptionPayments.couponId} = ${coupon.id}), 0)::int`,
    })
    .from(subscriptionPayments)
    .where(
      and(eq(subscriptionPayments.tenantId, tenantId), eq(subscriptionPayments.status, 'paid')),
    );
  return {
    id: coupon.id,
    rule: {
      code: coupon.code,
      kind: coupon.kind,
      value: coupon.value,
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      maxUses: coupon.maxUses,
      uses: coupon.uses,
      planCodes: coupon.planCodes,
      duration: coupon.duration,
      months: coupon.months,
    },
    paidBefore: history?.paidBefore ?? false,
    monthsUsed: history?.monthsUsed ?? 0,
  };
}

// A product on the bill as the rules see it, with what applying it later needs from the release
type BilledItem = BillingItem & {
  productId: string;
  // null: a "Talk to us" plan priced by hand (byHandPrice)
  priceId: string | null;
  entitlements: PlanSnapshotProduct['entitlements'];
};

// Everything the checkout writes into the payment's row, beside the quote the person sees
export interface PricedChoice {
  quote: BillingQuote;
  plan: PlanSnapshotProduct;
  planPriceId: string | null;
  planRank: string;
  lines: SubscriptionPaymentLine[];
  discount: string;
  coupon: { id: string; code: string; months: number } | null;
  startsAt: Date;
  endsAt: Date;
}

// Step 24d: how the console prices a bank transfer (D6). `typedPrice` is the price Finance typed for
// a "Talk to us" plan, or null. Left out (a member's checkout), a "Talk to us" plan can't be bought
export interface ByHand {
  typedPrice: string | null;
}

// The quote (and what a payment for it keeps), for the workspace whose subscription `subscription`
// is, already locked by the caller
export async function priceChoice(
  tx: Transaction,
  subscription: SubscriptionRow,
  choice: BillingChoice,
  now: Date,
  byHand?: ByHand,
): Promise<PricedChoice> {
  const tenantId = subscription.tenantId;
  const release = await newestRelease(tx);
  if (release === null) throw unavailable(choice.planCode);
  const { snapshot } = release;

  const plan =
    byHand === undefined
      ? pricedProduct(snapshot, choice.planCode, ['plan'], choice.interval)
      : byHandPrice(snapshot, choice.planCode, choice.interval, byHand.typedPrice);
  const addons = choice.addons.map((addon) => ({
    ...pricedProduct(snapshot, addon.code, ['addon', 'module'], choice.interval),
    quantity: addon.quantity,
  }));
  // A ৳0 plan is the Free plan: it never ends, so an add-on on it would have no end either
  // (decision 42)
  if (compareMoney(plan.price.amount, '0') === 0 && addons.length > 0) {
    throw new AppError(422, 'billing_addons_free_plan', 'The Free plan takes no add-ons.');
  }
  // monthlyRankOf is null only for a product with no price: a "Talk to us" plan, ranked here by
  // the price typed for it (a year's price as its twelfth, like any yearly-only plan)
  const planRank =
    monthlyRankOf(plan.product.prices) ??
    monthlyRankOf([{ interval: choice.interval, amount: plan.price.amount }]) ??
    plan.price.amount;

  const items = await itemsOf(tx, tenantId);
  const current: BillingCurrent = {
    periodKind: subscription.periodKind,
    // Only the status is read here, and it never depends on the waiting period (24c: null)
    status: statusOf(tenantPlanOf(subscription, items, null), now),
    planCode: subscription.planCode,
    interval: subscription.interval,
    planRank: subscription.planRank,
    addons: new Map(items.map((item) => [item.code, item.quantity])),
    periodStartedAt: subscription.periodStartedAt,
    accessEndsAt: subscription.accessEndsAt,
    hasNextPeriod: subscription.nextPaymentId !== null,
  };
  const change = billingChangeOf(
    current,
    {
      planCode: plan.product.code,
      interval: choice.interval,
      planRank,
      addons: new Map(addons.map((addon) => [addon.product.code, addon.quantity])),
    },
    now,
  );
  if (!change.ok) {
    throw new AppError(
      409,
      change.problem,
      change.problem === 'billing_period_ahead'
        ? 'A paid period already waits to start.'
        : 'The workspace has this already.',
    );
  }

  // The plan first, then the add-ons in the order picked: the lines, the payment and the receipt
  // keep this order
  const billed: BilledItem[] = [
    { product: plan.product, price: plan.price, quantity: 1 },
    ...addons,
  ].map(({ product, price, quantity }) => ({
    code: product.code,
    type: product.type,
    name: product.name,
    quantity,
    unitPrice: price.amount,
    productId: product.id,
    priceId: price.id,
    entitlements: product.entitlements,
  }));
  const shown = billingLinesOf(billed, choice.interval, change.kind, current, now);
  // billingLinesOf keeps the order and the codes; each line takes back what applying it needs
  const lines: SubscriptionPaymentLine[] = shown.map((line) => {
    const source = billed.find((item) => item.code === line.code);
    if (source === undefined) throw new Error(`Line ${line.code} has no product`);
    return {
      ...line,
      productId: source.productId,
      priceId: source.priceId,
      entitlements: source.entitlements,
    };
  });
  const subtotal = sumMoney(lines.map((line) => line.amount));

  // The coupon: taken, or the reason it was not, with the prices then shown without it
  let coupon: PricedChoice['coupon'] = null;
  let couponProblem: BillingCouponProblem | null = null;
  let discount = '0';
  if (choice.couponCode !== null) {
    const found = await couponRuleOf(tx, tenantId, choice.couponCode);
    const judged = judgePlanCoupon(found?.rule, {
      planCode: plan.product.code,
      interval: choice.interval,
      kind: change.kind,
      subtotal,
      now,
      paidBefore: found?.paidBefore ?? false,
      monthsUsed: found?.monthsUsed ?? 0,
    });
    if (judged.ok && found !== null) {
      coupon = { id: found.id, code: found.rule.code, months: judged.months };
      discount = judged.discount;
    } else if (!judged.ok) {
      couponProblem = judged.problem;
    }
  }

  const credit = change.kind === 'upgrade' ? await creditOf(tx, tenantId, subscription, now) : '0';
  const charge = billingChargeOf(subtotal, discount, credit);

  return {
    quote: {
      release: release.number,
      kind: change.kind,
      startsAt: change.startsAt.toISOString(),
      endsAt: change.endsAt.toISOString(),
      lines: shown,
      subtotal,
      coupon: coupon === null ? null : { code: coupon.code, discount },
      couponProblem,
      credit: charge.credit,
      total: charge.total,
      minimumCharge: charge.minimumCharge,
    },
    plan: plan.product,
    planPriceId: plan.price.id,
    planRank,
    lines,
    discount,
    coupon,
    startsAt: change.startsAt,
    endsAt: change.endsAt,
  };
}

// A coupon problem as the refusal of a checkout: the field's error, so the page shows it under
// the coupon box
export function couponRefused(problem: BillingCouponProblem): AppError {
  const code: ErrorCode = problem;
  return new AppError(422, code, 'The coupon is not taken.', {
    fieldErrors: { couponCode: [code] },
  });
}
