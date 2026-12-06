import type { Logger } from '@nestjs/common';
import { addPeriod, compareMoney, GRACE_DAYS } from '@omnivo/contracts';
import {
  planCoupons,
  subscriptionPayments,
  subscriptionReceiptCounters,
  tenantSubscriptionItems,
  tenantSubscriptions,
} from '@omnivo/db';
import { and, eq, sql } from 'drizzle-orm';

import { audit } from '../common/audit/audit.js';
import { emit } from '../common/outbox/outbox.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import type { GatewayAnswer } from '../payments/gateway.js';
import { asApp } from './billing-roles.js';
import { lockSubscription, type PaymentRow, type SubscriptionRow } from './billing-quote.js';

// Step 24b: what a paid payment does to the subscription, and how a gateway's answer is recorded.
// Shared by the checkout (a total of ৳0 is paid at once), the gateway's return and notice, the
// "check again" route and the worker's sweep. Every function takes a transaction that runs as
// omnivo_platform with the workspace's tenant context set (billing-roles.ts), and that already
// holds the subscription's lock (lockSubscription), so the order of locks is always: the
// subscription, the payment, the coupon, the receipt counter.

const DAY_MS = 24 * 60 * 60 * 1000;

// The fiscal year of a moment, July to June in Bangladesh's time (B7): 2026-27 from 1 July 2026.
// Omnivo's own year, the same for every workspace, so the receipt numbers are one series
export function fiscalYearOf(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(at);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const start = month >= 7 ? year : year - 1;
  return `${String(start)}-${String((start + 1) % 100).padStart(2, '0')}`;
}

// The next receipt number of the year, OMN-2026-27-00001 (B7). One statement: the first receipt of
// a year makes its row with 1, every other one adds 1 to it. The row stays locked until this
// transaction ends, so two payments paid at once take 1 and 2, never the same number; a rollback
// gives the number back, so the series has no gap. 0097's trigger refuses any other move
async function nextReceiptNumber(tx: Transaction, paidAt: Date): Promise<string> {
  const fiscalYear = fiscalYearOf(paidAt);
  const [row] = await tx
    .insert(subscriptionReceiptCounters)
    .values({ fiscalYear, lastNumber: 1 })
    .onConflictDoUpdate({
      target: subscriptionReceiptCounters.fiscalYear,
      set: { lastNumber: sql`${subscriptionReceiptCounters.lastNumber} + 1` },
    })
    .returning({ lastNumber: subscriptionReceiptCounters.lastNumber });
  if (row === undefined) throw new Error('The receipt counter gave no number');
  return `OMN-${fiscalYear}-${String(row.lastNumber).padStart(5, '0')}`;
}

// Where a paid payment's days go, worked out again when the money arrives (decision 51): the
// checkout guessed from the subscription as it was then, and a try may be paid half an hour later,
// after the paid days ended or another payment changed the plan.
// - now: its days start at once (an upgrade, more add-ons, or nothing left to wait for)
// - later: its days start when the days running now end (B1, B3)
// - nowhere: it no longer fits (another paid period already waits, or the plan it adds to is gone).
//   The money is recorded and the payment kept paid, but it gives nothing by itself: Finance puts
//   it right by hand (B9, 24d), and the error log says so
type Placement =
  { at: 'now' | 'later'; startsAt: Date; endsAt: Date } | { at: 'nowhere'; reason: string };

export function placementOf(
  payment: PaymentRow,
  subscription: SubscriptionRow,
  now: Date,
): Placement {
  const end = subscription.accessEndsAt;
  const running = subscription.periodKind !== 'free' && end !== null && now < end;

  if (payment.kind === 'addons') {
    // More add-ons for the paid days running now, which end with them (B5)
    if (
      subscription.periodKind !== 'paid' ||
      !running ||
      subscription.planCode !== payment.planCode ||
      subscription.interval !== payment.interval
    ) {
      return { at: 'nowhere', reason: 'the period it adds to is over' };
    }
    return { at: 'now', startsAt: now, endsAt: end };
  }

  const waits =
    running &&
    (payment.kind === 'renew' ||
      payment.kind === 'downgrade' ||
      (payment.kind === 'start' && subscription.periodKind === 'trial'));
  // B3: one period waits at most. The checkout refused a second one; a second that was paid all
  // the same (two tabs, two pages open at once) is the case Finance puts right
  if (subscription.nextPaymentId !== null && subscription.nextPaymentId !== payment.id) {
    return { at: 'nowhere', reason: 'another paid period already waits' };
  }
  if (waits) return { at: 'later', startsAt: end, endsAt: addPeriod(end, payment.interval) };
  return { at: 'now', startsAt: now, endsAt: addPeriod(now, payment.interval) };
}

// The plan line of a payment: the first, and the only one of type plan
function planLineOf(payment: PaymentRow) {
  const line = payment.lines.find((candidate) => candidate.type === 'plan');
  if (line === undefined) throw new Error(`Payment ${payment.id} has no plan line`);
  return line;
}

// A ৳0 plan is the Free plan (24a's freePlanOf): applying it makes a free period, which never ends
function isFreePlan(payment: PaymentRow): boolean {
  return compareMoney(planLineOf(payment).unitPrice, '0') === 0;
}

// The days of a paid payment start counting now. For a period's payment the subscription takes
// its plan, its days and its entitlements, and the add-ons are replaced by the payment's (so fewer
// add-ons take effect here, at the period's start, B5). For an add-ons payment only the add-ons
// grow. Either way the payment is marked applied, and its days stay fixed from then on (0097)
async function applyPayment(
  tx: Transaction,
  subscription: SubscriptionRow,
  payment: PaymentRow,
  now: Date,
): Promise<void> {
  const tenantId = subscription.tenantId;
  const addons = payment.lines.filter((line) => line.type !== 'plan');
  const itemOf = (line: (typeof addons)[number]) => ({
    tenantId,
    productId: line.productId,
    code: line.code,
    // The type check above leaves addon and module; the column takes no plan
    type: line.type === 'module' ? ('module' as const) : ('addon' as const),
    nameEn: line.name.en,
    nameBn: line.name.bn,
    quantity: line.quantity,
    entitlements: line.entitlements,
    updatedAt: now,
  });

  if (payment.kind === 'addons') {
    for (const line of addons) {
      // An add-on the workspace has gets more of it; a new one gets its row. Its rows take the
      // entitlements this payment bought them with
      await tx
        .insert(tenantSubscriptionItems)
        .values(itemOf(line))
        .onConflictDoUpdate({
          target: [tenantSubscriptionItems.tenantId, tenantSubscriptionItems.productId],
          set: {
            quantity: sql`${tenantSubscriptionItems.quantity} + excluded.quantity`,
            entitlements: sql`excluded.entitlements`,
            updatedAt: now,
          },
        });
    }
  } else {
    const plan = planLineOf(payment);
    const free = isFreePlan(payment);
    await tx
      .update(tenantSubscriptions)
      .set({
        periodKind: free ? 'free' : 'paid',
        planProductId: payment.planProductId,
        planPriceId: payment.planPriceId,
        releaseNumber: payment.releaseNumber,
        planCode: payment.planCode,
        planNameEn: payment.planNameEn,
        planNameBn: payment.planNameBn,
        // What the plan gives, as the release it was bought from said (decision 3)
        entitlements: plan.entitlements,
        // A free period has no interval and no rank (tenant_subscriptions_paid_check), and no end
        interval: free ? null : payment.interval,
        planRank: free ? null : payment.planRank,
        periodStartedAt: payment.startsAt,
        accessEndsAt: free ? null : payment.endsAt,
        graceEndsAt: free ? null : new Date(payment.endsAt.getTime() + GRACE_DAYS * DAY_MS),
        // The period that waited is the one starting now
        nextPaymentId: null,
        updatedAt: now,
        // The system, not a staff member (24a's column)
        updatedBy: null,
        version: sql`${tenantSubscriptions.version} + 1`,
      })
      .where(eq(tenantSubscriptions.tenantId, tenantId));
    // The whole list, replaced. A Free plan has none (it takes no add-ons, decision 42)
    await tx.delete(tenantSubscriptionItems).where(eq(tenantSubscriptionItems.tenantId, tenantId));
    if (addons.length > 0) await tx.insert(tenantSubscriptionItems).values(addons.map(itemOf));
  }
  await tx
    .update(subscriptionPayments)
    .set({ appliedAt: now, updatedAt: now })
    .where(
      and(eq(subscriptionPayments.tenantId, tenantId), eq(subscriptionPayments.id, payment.id)),
    );
}

// A paid period that waited, started once its day came: by the worker's sweep, and first thing
// in every transaction that decides on the subscription (the quote, the checkout, the settle), so
// none of them works from days that should have changed already. The subscription it answers is
// the one to decide on from here. started: a period started here, so the plan changed, and the
// caller clears the cached plan after its commit (the guard and GET /billing/plan read that copy
// for up to 5 minutes), as the sweep does
export interface DueStart {
  subscription: SubscriptionRow;
  started: boolean;
}

export async function startDuePeriod(
  tx: Transaction,
  subscription: SubscriptionRow,
  now: Date,
): Promise<DueStart> {
  if (subscription.nextPaymentId === null) return { subscription, started: false };
  const [payment] = await tx
    .select()
    .from(subscriptionPayments)
    .where(
      and(
        eq(subscriptionPayments.tenantId, subscription.tenantId),
        eq(subscriptionPayments.id, subscription.nextPaymentId),
      ),
    )
    .for('update');
  if (payment === undefined || payment.startsAt > now) return { subscription, started: false };
  await applyPayment(tx, subscription, payment, now);
  return { subscription: await lockSubscription(tx, subscription.tenantId), started: true };
}

// What paying changes, after the payment's row says paid: its days placed and applied (or set to
// wait), and its coupon's use counted (B6)
async function afterPaid(
  tx: Transaction,
  subscription: SubscriptionRow,
  payment: PaymentRow,
  now: Date,
  logger: Logger,
): Promise<void> {
  if (payment.couponId !== null) {
    // Counted now, not at the checkout: a try that never paid took no use. It may pass max_uses
    // when two people took the last one at once; both have paid, and both keep it (B6)
    await tx
      .update(planCoupons)
      .set({ uses: sql`${planCoupons.uses} + 1`, updatedAt: now })
      .where(eq(planCoupons.id, payment.couponId));
  }

  const placement = placementOf(payment, subscription, now);
  if (placement.at === 'nowhere') {
    logger.error(
      `Subscription payment ${payment.id} (tenant ${payment.tenantId}) was paid, but ${placement.reason}: it waits for Finance`,
    );
    return;
  }
  const where = and(
    eq(subscriptionPayments.tenantId, payment.tenantId),
    eq(subscriptionPayments.id, payment.id),
  );
  // The days, where they fall now (allowed until the payment is applied, decision 51)
  await tx
    .update(subscriptionPayments)
    .set({ startsAt: placement.startsAt, endsAt: placement.endsAt, updatedAt: now })
    .where(where);
  const placed = { ...payment, startsAt: placement.startsAt, endsAt: placement.endsAt };

  if (placement.at === 'now') {
    await applyPayment(tx, subscription, placed, now);
    return;
  }
  // later: the period waits (B3), and the sweep starts it on its day. Decision 52: the days are
  // paid for, so the access runs on to the waiting period's end at once. Without this the hourly
  // jobs could find the days running now ended before they start the next ones, and show grace
  // (or 24d's grace email) to a workspace that has paid. The plan, its entitlements and the
  // add-ons still change only on the day. A Free plan has no end to run on to: the days running
  // now end as they would, and the sweep makes the plan free when they do
  await tx
    .update(tenantSubscriptions)
    .set({
      nextPaymentId: payment.id,
      ...(isFreePlan(payment)
        ? {}
        : {
            accessEndsAt: placement.endsAt,
            graceEndsAt: new Date(placement.endsAt.getTime() + GRACE_DAYS * DAY_MS),
          }),
      updatedAt: now,
      updatedBy: null,
      version: sql`${tenantSubscriptions.version} + 1`,
    })
    .where(eq(tenantSubscriptions.tenantId, subscription.tenantId));
}

// What a payment that was just paid writes as omnivo_app: the workspace's audit row, and (part 4)
// the event that has the worker draw and email its receipt. Both are the workspace's own tables,
// in the transaction that marks it paid: a rollback takes back the number, the row and the event
// together. The role goes back to the platform's after, for the caller's next statement
async function recordPaidForWorkspace(tx: Transaction, payment: PaymentRow): Promise<void> {
  await asApp(tx, async () => {
    await emit(tx, 'billing.payment_paid', { paymentId: payment.id });
    await audit(tx, {
      action: 'subscription_payment.paid',
      entityType: 'subscription_payment',
      entityId: payment.id,
      changes: {
        receiptNo: { from: null, to: payment.receiptNo },
        total: { from: null, to: payment.total },
        method: { from: null, to: payment.method },
      },
    });
  });
}

// A payment of ৳0 (a coupon or the credit covered it, or a Free plan): paid the moment it is made,
// with no gateway. The checkout inserts it paid, then this places it. Step 24d: a bank transfer
// Finance types in the console is paid the moment it is made too, and is placed by this as well
export async function settleFreePayment(
  tx: Transaction,
  subscription: SubscriptionRow,
  payment: PaymentRow,
  now: Date,
  logger: Logger,
): Promise<void> {
  await afterPaid(tx, subscription, payment, now, logger);
  await recordPaidForWorkspace(tx, payment);
}

// The receipt number for a payment the checkout is about to insert paid
export function receiptNumberFor(tx: Transaction, paidAt: Date): Promise<string> {
  return nextReceiptNumber(tx, paidAt);
}

// Why a "paid" answer is not this payment's money, or null when it is: another try's payment,
// another currency, another amount (the gateway never decides what a plan costs), or a payout
// above what was taken. Logged, never shown: the try stays as it was, to be looked at in
// SSLCommerz's own panel by its tran_id
function mismatch(
  payment: PaymentRow,
  answer: Extract<GatewayAnswer, { kind: 'paid' }>,
): string | null {
  if (answer.tranId !== payment.tranId) return 'another tran_id';
  if (answer.currency !== 'BDT') return `currency ${answer.currency}`;
  if (compareMoney(answer.amount, payment.total) !== 0) return `amount ${answer.amount}`;
  if (compareMoney(answer.storeAmount, answer.amount) > 0) return 'store_amount over the amount';
  return null;
}

export interface RecordResult {
  status: PaymentRow['status'];
  // This call changed the plan: it marked the try paid, or a waiting period started first. The
  // caller clears the plan's cache after the commit
  planChanged: boolean;
}

// Records what the gateway said about one try. The second of two calls (the browser's return and
// the notice at once) waits on the subscription's lock and then finds the try paid: nothing
// happens twice. `expire` (the sweep, B8): a try still unpaid after its last look is expired, so
// the page stops waiting for it; money that comes later still makes it paid (0097 allows it)
export async function recordAnswer(
  tx: Transaction,
  tenantId: string,
  paymentId: string,
  answer: GatewayAnswer,
  now: Date,
  logger: Logger,
  { expire = false }: { expire?: boolean } = {},
): Promise<RecordResult | null> {
  const { subscription, started } = await startDuePeriod(
    tx,
    await lockSubscription(tx, tenantId),
    now,
  );
  const where = and(
    eq(subscriptionPayments.tenantId, tenantId),
    eq(subscriptionPayments.id, paymentId),
  );
  const [payment] = await tx.select().from(subscriptionPayments).where(where).for('update');
  if (payment === undefined) return null;
  // Paid is final: a late "failed" after the money came changes nothing
  if (payment.status === 'paid') return { status: 'paid', planChanged: started };

  if (answer.kind !== 'paid') {
    // Only a started try moves to failed, cancelled or expired (0097); one that ended already
    // waits only for money that may still come
    let status: PaymentRow['status'] = payment.status;
    if (payment.status === 'started') {
      if (answer.kind === 'failed' || answer.kind === 'cancelled') status = answer.kind;
      else if (expire && (answer.kind === 'none' || answer.kind === 'pending')) status = 'expired';
    }
    if (status !== payment.status) {
      await tx.update(subscriptionPayments).set({ status, updatedAt: now }).where(where);
    }
    return { status, planChanged: started };
  }

  const wrong = mismatch(payment, answer);
  if (wrong !== null) {
    logger.error(
      `Subscription payment ${payment.tranId ?? payment.id}: the gateway said paid, but ${wrong}`,
    );
    return { status: payment.status, planChanged: started };
  }

  const receiptNo = await nextReceiptNumber(tx, now);
  const [paid] = await tx
    .update(subscriptionPayments)
    .set({
      status: 'paid',
      paidAt: now,
      receiptNo,
      valId: answer.valId,
      cardType: answer.cardType,
      bankTranId: answer.bankTranId,
      storeAmount: answer.storeAmount,
      updatedAt: now,
    })
    .where(where)
    .returning();
  if (paid === undefined) throw new Error(`Subscription payment ${paymentId} was not updated`);
  await afterPaid(tx, subscription, paid, now, logger);
  await recordPaidForWorkspace(tx, paid);
  return { status: 'paid', planChanged: true };
}
