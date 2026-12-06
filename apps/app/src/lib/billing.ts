import {
  type BillingChoice,
  type LocalizedText,
  type BillingQuote,
  type PlanInterval,
  type PublicPlan,
  routes,
  type SubscriptionPayment,
  type SubscriptionPaymentStatus,
  type WorkspacePlan,
} from '@omnivo/contracts';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';

import type { Language } from '@omnivo/i18n';

import { call } from './api';

// Step 24c: the queries and the rules of the two billing pages (/billing and /billing/plans).
// Apart from lib/plan.ts on purpose: the shell imports that one on every page, and nothing here is
// needed before someone opens Plan and billing.

// A plan's words in the page's language. Bangla may be empty (the team can publish a plan before its
// translation, step 23a), and then the English shows
export function localizedIn(text: LocalizedText, language: Language): string {
  return language === 'bn' && text.bn !== null && text.bn.trim() !== '' ? text.bn : text.en;
}

// ---------------------------------------------------------------------------------------------
// The queries. All under ['billing', tenant], with the plan (lib/plan.ts), so a payment that
// changed the plan refreshes all of them with one invalidate

export function billingUsageQuery(tenantId: string) {
  return queryOptions({
    queryKey: ['billing', tenantId, 'usage'],
    queryFn: () => call(routes.billing.usage),
  });
}

export function billingPaymentsQuery(tenantId: string) {
  return infiniteQueryOptions({
    queryKey: ['billing', tenantId, 'payments'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(routes.billingPayments.list, {
        query: { limit: 20, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function billingPaymentQuery(tenantId: string, paymentId: string) {
  return queryOptions({
    queryKey: ['billing', tenantId, 'payment', paymentId],
    queryFn: () => call(routes.billingPayments.get, { params: { paymentId } }),
    // A payment of another workspace, or a made-up id, is a 404: asking again changes nothing
    retry: false,
  });
}

// The plans the website shows (decision C3): the newest release, from the public route. The app
// asks it like any other route; it needs no token, and answers the same to everyone
export function publicPlansQuery() {
  return queryOptions({
    queryKey: ['public-plans'],
    queryFn: () => call(routes.publicPlans.plans),
    // A release changes a few times a year; the page must not flash its cards on every visit
    staleTime: 5 * 60 * 1000,
  });
}

// ---------------------------------------------------------------------------------------------
// The return from the gateway (decision C5)

// While the gateway has not told us (started), the page asks `check` once, then reads the payment
// every 4 seconds for a minute, then offers "Check again". SSLCommerz's notice usually lands within
// seconds; a minute of asking is enough, and nobody's tab should poll forever
export const RETURN_POLL_MS = 4000;
export const RETURN_POLLS = 15;

// What the notice says, by the payment's status. `retry` = the payment did not go through, and
// "Try again" opens the plans page with its choice
export type ReturnNotice =
  | { kind: 'paid'; receipt: string | null }
  | { kind: 'waiting' }
  | { kind: 'not_paid'; status: Exclude<SubscriptionPaymentStatus, 'paid' | 'started'> };

export function returnNoticeOf(payment: SubscriptionPayment): ReturnNotice {
  if (payment.status === 'paid') return { kind: 'paid', receipt: payment.receipt?.number ?? null };
  if (payment.status === 'started') return { kind: 'waiting' };
  return { kind: 'not_paid', status: payment.status };
}

// The receipt's PDF is drawn by the worker after the payment (24b); until then the payments table
// says "Preparing the receipt…" and reads the list again, every 5 seconds for a minute
export const RECEIPT_POLL_MS = 5000;
export const RECEIPT_POLLS = 12;

export function receiptPending(payments: readonly SubscriptionPayment[]): boolean {
  return payments.some(
    (payment) => payment.status === 'paid' && payment.receipt?.download === null,
  );
}

// A paid payment whose days wait for the ones before them (a renewal, a smaller plan, a payment
// made in the trial). appliedAt is set when they start, so null on a paid row means "not yet"
export function startsLater(payment: SubscriptionPayment): boolean {
  return payment.status === 'paid' && payment.appliedAt === null;
}

// ---------------------------------------------------------------------------------------------
// The plans page

// The plans the page sells, and the add-ons and modules beside them, in the website's order
export function plansOf(products: readonly PublicPlan[]): PublicPlan[] {
  return products.filter((product) => product.type === 'plan');
}

export function addonsOf(products: readonly PublicPlan[]): PublicPlan[] {
  return products.filter((product) => product.type !== 'plan');
}

export function priceOf(product: PublicPlan, interval: PlanInterval): string | null {
  return product.prices.find((price) => price.interval === interval)?.amount ?? null;
}

// A plan with a price of ৳0 for every interval it has: the Free plan. It is never bought (C3): the
// workspace moves there by itself when its days end
export function isFreePlan(product: PublicPlan): boolean {
  return (
    !product.contactSales &&
    product.prices.length > 0 &&
    product.prices.every((price) => /^0+(?:\.0+)?$/.test(price.amount))
  );
}

// Can it be paid for by this interval? "Talk to us" and the Free plan never; another plan when it
// has a price for that interval
export function buyable(product: PublicPlan, interval: PlanInterval): boolean {
  return !product.contactSales && !isFreePlan(product) && priceOf(product, interval) !== null;
}

// The plan the page starts on (decision C3): the one a payment that did not go through was for
// ("Try again"), else the one the website's button named at sign-up, else the current one, else the
// highlighted one, else the first that can be bought. A code no longer on sale is skipped
export function firstPlanCode(
  plans: readonly PublicPlan[],
  candidates: readonly (string | null | undefined)[],
  interval: PlanInterval,
): string | null {
  const sellable = plans.filter((plan) => buyable(plan, interval));
  for (const code of candidates) {
    if (code && sellable.some((plan) => plan.code === code)) return code;
  }
  return (sellable.find((plan) => plan.highlight) ?? sellable[0])?.code ?? null;
}

// The interval the page starts on: the payment being tried again, else the paid period's own, else
// by the month (most businesses try a month first)
export function firstInterval(
  workspace: WorkspacePlan | undefined,
  from: SubscriptionPayment | undefined,
): PlanInterval {
  return from?.interval ?? workspace?.interval ?? 'month';
}

// The page's first choice (C3, C5): the plan and the interval of the payment being tried again,
// else the ones the workspace has, with its add-ons. null when no plan can be bought (nothing
// published yet): the page then says so. The add-ons start as the workspace has them (the newest
// paid payment's, when it was for the current plan): the choice is the whole list to have from now
// on (24b B5), so starting from none would drop the add-ons a renewal should keep
export function initialChoice({
  products,
  workspace,
  tried,
  lastPaid,
}: {
  products: readonly PublicPlan[];
  workspace: WorkspacePlan;
  tried: SubscriptionPayment | undefined;
  lastPaid: SubscriptionPayment | undefined;
}): BillingChoice | null {
  const interval = firstInterval(workspace, tried);
  const planCode = firstPlanCode(
    plansOf(products),
    [tried?.plan.code, workspace.chosenPlanCode, workspace.plan?.code],
    interval,
  );
  if (planCode === null) return null;
  const addonsSource =
    tried ??
    (lastPaid !== undefined && lastPaid.plan.code === workspace.plan?.code ? lastPaid : undefined);
  return {
    planCode,
    interval,
    addons: addonsSource ? addonsFrom(addonsSource) : [],
    couponCode: tried?.couponCode ?? null,
  };
}

// A try's add-ons, as the page's choice, for "Try again"
export function addonsFrom(payment: SubscriptionPayment): BillingChoice['addons'] {
  return payment.lines
    .filter((line) => line.type !== 'plan')
    .map((line) => ({ code: line.code, quantity: line.quantity }));
}

// The quote's "when it starts" sentence: its key and the date it names. A first payment in the
// trial starts when the trial ends (24b B1), which `start` alone would call "now"
export type StartsWords =
  | { key: 'start' | 'upgrade' }
  | { key: 'startAfterTrial' | 'renew' | 'downgrade' | 'addons'; date: string };

export function startsWordsOf(
  quote: BillingQuote,
  workspace: WorkspacePlan | undefined,
  now: number = Date.now(),
): StartsWords {
  switch (quote.kind) {
    case 'start':
      // startsAt in the future = it waits for the trial's end
      return Date.parse(quote.startsAt) > now && workspace?.periodKind === 'trial'
        ? { key: 'startAfterTrial', date: quote.startsAt }
        : { key: 'start' };
    case 'upgrade':
      return { key: 'upgrade' };
    case 'addons':
      // Add-ons end with the plan's days: the date is the end, not the start
      return { key: 'addons', date: quote.endsAt };
    case 'renew':
    case 'downgrade':
      return { key: quote.kind, date: quote.startsAt };
  }
}
