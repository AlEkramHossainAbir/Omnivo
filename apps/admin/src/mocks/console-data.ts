import {
  addMoney,
  addPeriod,
  type AddPaymentNoteInput,
  BANK_TRANSFER_MAX_AGE_DAYS,
  type BankTransferChoice,
  type BillingCurrent,
  type BillingItem,
  type BillingQuote,
  billingChangeOf,
  billingChargeOf,
  billingLinesOf,
  type BillingUsage,
  combineEntitlements,
  compareMoney,
  type ConsolePayment,
  type ConsolePaymentPage,
  type consolePaymentQuerySchema,
  type ConsolePaymentRow,
  type ConsolePaymentSummary,
  type consolePaymentSummaryQuerySchema,
  type AssignDesignInput,
  assignedDesignOf,
  type ConsoleDesignPage,
  type consoleDesignQuerySchema,
  type ConsoleCleanup,
  type ConsoleWorkspace,
  type ConsoleWorkspacePage,
  type consoleWorkspaceQuerySchema,
  type ConsoleWorkspaceRef,
  consoleWorkspaceState,
  couponDaysOf,
  couponRangeOf,
  type CreatePlanCouponInput,
  type EntitlementSource,
  type ExtendDaysInput,
  extendGrace,
  extendTrial,
  GRACE_DAYS,
  isZeroMoney,
  judgePlanCoupon,
  limitOf,
  monthlyRankOf,
  PLAN_LIMIT_KEYS,
  type PlanCoupon,
  type PlanCouponDuration,
  type PlanCouponKind,
  type PlanCouponPage,
  type planCouponQuerySchema,
  planCouponLockedChange,
  planCouponStatus,
  type PlanInterval,
  type PlanLimitKey,
  type PlanSnapshotProduct,
  platformDayOf,
  platformDayStart,
  type PaymentNote,
  type RecordBankTransferInput,
  type ShopDesignId,
  SUBSCRIPTION_PAYMENT_METHODS,
  type SubscriptionChangeKind,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentStatus,
  type SubscriptionPeriodKind,
  subscriptionStatus,
  subtractMoney,
  sumMoney,
  TRIAL_ENTITLEMENTS,
  unusedCredit,
  type UpdatePlanCouponInput,
  type WorkspaceEntitlements,
  type ConsolePersonDeleteBlocker,
} from '@omnivo/contracts';
import type { z } from 'zod';

import { API_URL } from '../lib/api';
import { auditCreated, auditDiff, recordAudit } from './audit-data';
import { type MockStaff, STAFF } from './fixtures';
import { MockProblem } from './mock';
import { isPlanCode, newestRelease } from './plan-data';

// Step 24d.6: the workspaces, their payments and the platform's coupons in mock mode: the console
// API of 24d.3 (apps/api/src/console/), with the same refusals in the same order. The rules are
// the contracts' own (extendTrial, extendGrace, consoleWorkspaceState, planCouponStatus, and for
// the bank transfer's price billingChangeOf, billingLinesOf, judgePlanCoupon, billingChargeOf,
// unusedCredit), so a date or a total here is the one the API would give.
//
// What it does not do: the worker. A receipt's PDF is "ready" from the start, and no email goes
// out. SSLCommerz is not asked either: "Check with SSLCommerz" finds nothing new, as for an owner
// who is still on the gateway's page.
//
// Every date is worked out from the moment the page loaded (SEEDED_AT), so a trial that "ends in
// 5 days" still does when the tests run next month. A reload starts again from the seed.

type Person = Pick<MockStaff, 'userId' | 'fullName'>;

const DAY_MS = 24 * 60 * 60 * 1000;
const SEEDED_AT = Date.now();

// A moment `days` from the page's load (minus = before it). Minutes are added for the payments
// made a few minutes apart
function at(days: number, minutes = 0): Date {
  return new Date(SEEDED_AT + days * DAY_MS + minutes * 60 * 1000);
}

function graceAfter(end: Date): Date {
  return new Date(end.getTime() + GRACE_DAYS * DAY_MS);
}

// ---------------------------------------------------------------------------------------------
// The data

interface MockOwner {
  userId: string;
  fullName: string;
  email: string;
  // Step 31b: false only for an owner who never opened the link (the delete button)
  emailConfirmed?: boolean;
}

// One workspace's subscription row (tenant_subscriptions) with the workspace's own facts. The
// entitlements are a copy, as the API keeps them: a later release never changes a bought plan
interface MockWorkspace {
  id: string;
  name: string;
  subdomain: string;
  createdAt: Date;
  timeZone: string;
  owners: MockOwner[];
  periodKind: SubscriptionPeriodKind;
  planCode: string | null;
  release: number | null;
  interval: PlanInterval | null;
  planRank: string | null;
  periodStartedAt: Date;
  accessEndsAt: Date | null;
  graceEndsAt: Date | null;
  chosenPlanCode: string | null;
  addons: { code: string; quantity: number }[];
  entitlements: WorkspaceEntitlements;
  // How much of each limit the workspace uses now (the API's platform_workspace_usage)
  used: Record<PlanLimitKey, number>;
  // A paid period that waits for the days now running to end (24b's next_payment_id)
  nextPaymentId: string | null;
  // Step 41 (41.5): the cleanup's open warning, or none
  deletionNotice?: { warnedAt: Date; deletesAt: Date; lastActiveAt: Date };
  // Step 29e: the design its shop draws (storefront_settings.design; null = no shop set up yet),
  // and the template the team gave it (storefront_design_grants; none = Classic)
  shopDesign: ShopDesignId | null;
  designGrants: MockDesignGrant[];
  updatedAt: Date;
  updatedBy: Person | null;
  version: number;
}

// Step 29e: one row of storefront_design_grants. granted_by is a staff id with no foreign key in
// the API, so the person may be gone: null then
interface MockDesignGrant {
  design: ShopDesignId;
  grantedAt: Date;
  grantedBy: Person | null;
}

// A payment as the console reads it, plus what only the mock needs: its workspace and how many
// coupon months it took (for judgePlanCoupon's monthsUsed)
interface MockPayment {
  tenantId: string;
  couponMonths: number;
  payment: ConsolePayment;
}

interface MockCoupon {
  id: string;
  code: string;
  kind: PlanCouponKind;
  value: string;
  duration: PlanCouponDuration;
  months: number | null;
  planCodes: string[];
  startsAt: Date | null;
  endsAt: Date | null;
  maxUses: number | null;
  archivedAt: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const workspaces: MockWorkspace[] = [];
const payments: MockPayment[] = [];
const coupons: MockCoupon[] = [];

function actorOf(person: Person) {
  return { id: person.userId, fullName: person.fullName };
}

// ---------------------------------------------------------------------------------------------
// The release's products

// The products of the newest release, or the API's 422 when nothing is published: no plan can be
// priced then (billing-quote.ts → unavailable)
function liveProducts(code: string): { number: number; products: PlanSnapshotProduct[] } {
  const live = newestRelease();
  if (live === null) throw new MockProblem(422, 'billing_plan_unavailable', undefined, { code });
  return { number: live.number, products: live.snapshot.products };
}

function productOf(code: string): PlanSnapshotProduct {
  const product = liveProducts(code).products.find((candidate) => candidate.code === code);
  if (product === undefined) throw new Error(`${code} is not in the mock's release`);
  return product;
}

// A product with its price for the interval, or the API's 422 that names it (pricedProduct). A
// "Talk to us" product has no price to take
function pricedProduct(
  code: string,
  types: readonly PlanSnapshotProduct['type'][],
  interval: PlanInterval,
): { product: PlanSnapshotProduct; amount: string } {
  const product = liveProducts(code).products.find(
    (candidate) => candidate.code === code && types.includes(candidate.type),
  );
  const price = product?.prices.find((candidate) => candidate.interval === interval);
  if (product === undefined || product.contactSales || price === undefined) {
    throw new MockProblem(422, 'billing_plan_unavailable', undefined, { code });
  }
  return { product, amount: price.amount };
}

// The plan's price for a bank transfer (byHandPrice, D6): a "Talk to us" plan takes the price
// Finance typed, and only that plan may have one
function transferPlanPrice(
  code: string,
  interval: PlanInterval,
  typed: string | null,
): { product: PlanSnapshotProduct; amount: string } {
  const product = liveProducts(code).products.find(
    (candidate) => candidate.code === code && candidate.type === 'plan',
  );
  if (product?.contactSales !== true) {
    if (typed !== null) {
      throw new MockProblem(422, 'console_custom_price_not_allowed', {
        customPrice: ['console_custom_price_not_allowed'],
      });
    }
    return pricedProduct(code, ['plan'], interval);
  }
  if (typed === null) {
    throw new MockProblem(422, 'console_custom_price_required', {
      customPrice: ['console_custom_price_required'],
    });
  }
  return { product, amount: typed };
}

// What a plan and its add-ons give, as the API copies it into the row when the days start
function entitlementsOf(
  planCode: string,
  addons: readonly { code: string; quantity: number }[],
): WorkspaceEntitlements {
  const sources: EntitlementSource[] = [
    { type: 'plan', quantity: 1, entitlements: productOf(planCode).entitlements },
    ...addons.map((addon) => {
      const product = productOf(addon.code);
      return { type: product.type, quantity: addon.quantity, entitlements: product.entitlements };
    }),
  ];
  return combineEntitlements(sources);
}

const TRIAL = combineEntitlements([
  { type: 'plan', quantity: 1, entitlements: TRIAL_ENTITLEMENTS },
]);

// ---------------------------------------------------------------------------------------------
// Reading a workspace

function findWorkspace(tenantId: string): MockWorkspace {
  const workspace = workspaces.find((candidate) => candidate.id === tenantId);
  if (workspace === undefined) throw new MockProblem(404, 'not_found');
  return workspace;
}

function refOf(workspace: MockWorkspace): ConsoleWorkspaceRef {
  return { id: workspace.id, name: workspace.name, subdomain: workspace.subdomain };
}

function planRefOf(code: string | null) {
  if (code === null) return null;
  const product = productOf(code);
  return { code: product.code, name: product.name };
}

function nextPaymentOf(workspace: MockWorkspace): ConsolePayment | null {
  if (workspace.nextPaymentId === null) return null;
  return payments.find((made) => made.payment.id === workspace.nextPaymentId)?.payment ?? null;
}

// The pure rules' input, as the API reads the row under its lock
function extendableOf(workspace: MockWorkspace) {
  return {
    periodKind: workspace.periodKind,
    accessEndsAt: workspace.accessEndsAt,
    graceEndsAt: workspace.graceEndsAt,
    hasNextPeriod: workspace.nextPaymentId !== null,
  };
}

function usageOf(workspace: MockWorkspace, now: Date): BillingUsage {
  return {
    items: PLAN_LIMIT_KEYS.map((key) => ({
      key,
      used: workspace.used[key],
      // A limit the plan does not name is 0, never unlimited (24a)
      limit: limitOf(workspace.entitlements, key),
    })),
    invoiceMonth: platformDayOf(now).slice(0, 7),
  };
}

function rowOf(workspace: MockWorkspace, now: Date) {
  const [owner] = workspace.owners;
  return {
    ...refOf(workspace),
    createdAt: workspace.createdAt.toISOString(),
    owner: owner === undefined ? null : { fullName: owner.fullName, email: owner.email },
    ownerCount: workspace.owners.length,
    state: consoleWorkspaceState(workspace, now),
    periodKind: workspace.periodKind,
    plan: planRefOf(workspace.planCode),
    interval: workspace.interval,
    accessEndsAt: workspace.accessEndsAt?.toISOString() ?? null,
    graceEndsAt: workspace.graceEndsAt?.toISOString() ?? null,
    // The API's left join on the waiting payment
    nextPeriodStartsAt: nextPaymentOf(workspace)?.startsAt ?? null,
  };
}

function workspaceOf(workspace: MockWorkspace, now: Date): ConsoleWorkspace {
  const next = nextPaymentOf(workspace);
  const dates = extendableOf(workspace);
  return {
    ...refOf(workspace),
    createdAt: workspace.createdAt.toISOString(),
    timeZone: workspace.timeZone,
    owners: workspace.owners.map((owner) => ({
      ...owner,
      emailConfirmed: owner.emailConfirmed ?? true,
    })),
    subscription: {
      periodKind: workspace.periodKind,
      status: subscriptionStatus(workspace, now),
      state: consoleWorkspaceState(workspace, now),
      plan: planRefOf(workspace.planCode),
      release: workspace.release,
      interval: workspace.interval,
      periodStartedAt: workspace.periodStartedAt.toISOString(),
      accessEndsAt: workspace.accessEndsAt?.toISOString() ?? null,
      graceEndsAt: workspace.graceEndsAt?.toISOString() ?? null,
      chosenPlanCode: workspace.chosenPlanCode,
      addons: workspace.addons.map((addon) => {
        const product = productOf(addon.code);
        return {
          code: addon.code,
          // A plan is never an add-on; the type says which of the other two it is
          type: product.type === 'module' ? 'module' : 'addon',
          name: product.name,
          quantity: addon.quantity,
        };
      }),
      entitlements: workspace.entitlements,
      nextPeriod:
        next === null
          ? null
          : { plan: next.plan, interval: next.interval, startsAt: next.startsAt },
      // The buttons: whether one more day would be allowed now (any number is, if one is)
      canExtendTrial: extendTrial(dates, 1, now).ok,
      canExtendGrace: extendGrace(dates, 1, now).ok,
      updatedAt: workspace.updatedAt.toISOString(),
      updatedBy: workspace.updatedBy === null ? null : actorOf(workspace.updatedBy),
      version: workspace.version,
    },
    usage: usageOf(workspace, now),
    // Step 29e: the API reads the design with platform_workspace_design() and the grants with a
    // left join on the staff who gave them (console-workspace-read.ts)
    designs: {
      shop: workspace.shopDesign,
      granted: workspace.designGrants.map((grant) => ({
        design: grant.design,
        grantedAt: grant.grantedAt.toISOString(),
        grantedBy: grant.grantedBy === null ? null : actorOf(grant.grantedBy),
      })),
    },
    // Step 41 (41.5)
    deletionNotice:
      workspace.deletionNotice === undefined
        ? null
        : {
            warnedAt: workspace.deletionNotice.warnedAt.toISOString(),
            deletesAt: workspace.deletionNotice.deletesAt.toISOString(),
            lastActiveAt: workspace.deletionNotice.lastActiveAt.toISOString(),
          },
    serverTime: now.toISOString(),
  };
}

// A part of the text, any case, like the API's ILIKE '%…%'
function contains(haystack: string | null | undefined, needle: string): boolean {
  return haystack?.toLowerCase().includes(needle.toLowerCase()) === true;
}

// Newest first. The cursor is how many rows came before, like the other mock lists
function pageOf<T>(sorted: T[], limit: number, cursor: string | undefined) {
  const start = cursor === undefined ? 0 : Number(cursor);
  const end = start + limit;
  return {
    items: sorted.slice(start, end),
    nextCursor: end < sorted.length ? String(end) : null,
  };
}

type WorkspaceQuery = z.output<typeof consoleWorkspaceQuerySchema>;

export function listWorkspaces(query: WorkspaceQuery): ConsoleWorkspacePage {
  const now = new Date();
  const search = query.search ?? '';
  const matching = workspaces
    .filter(
      (workspace) =>
        search === '' ||
        contains(workspace.name, search) ||
        contains(workspace.subdomain, search) ||
        workspace.owners.some((owner) => contains(owner.email, search)),
    )
    .filter(
      (workspace) =>
        query.state === undefined || consoleWorkspaceState(workspace, now) === query.state,
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const page = pageOf(matching, query.limit, query.cursor);
  return {
    items: page.items.map((workspace) => rowOf(workspace, now)),
    nextCursor: page.nextCursor,
  };
}

export function getWorkspace(tenantId: string): ConsoleWorkspace {
  return workspaceOf(findWorkspace(tenantId), new Date());
}

// ---------------------------------------------------------------------------------------------
// More days (D5)

export function extendDays(
  tenantId: string,
  which: 'trial' | 'grace',
  input: ExtendDaysInput,
  actor: Person,
): ConsoleWorkspace {
  const now = new Date();
  const workspace = findWorkspace(tenantId);
  if (workspace.version !== input.version) throw new MockProblem(409, 'version_conflict');
  const rule = which === 'trial' ? extendTrial : extendGrace;
  const result = rule(extendableOf(workspace), input.days, now);
  if (!result.ok) throw new MockProblem(409, result.problem);

  recordAudit({
    action: which === 'trial' ? 'workspace.trial_extended' : 'workspace.grace_extended',
    entityType: 'workspace',
    entityId: workspace.id,
    workspaceId: workspace.id,
    actor,
    changes: {
      days: { from: null, to: input.days },
      reason: { from: null, to: input.reason },
      accessEndsAt: {
        from: workspace.accessEndsAt?.toISOString() ?? null,
        to: result.accessEndsAt.toISOString(),
      },
      graceEndsAt: {
        from: workspace.graceEndsAt?.toISOString() ?? null,
        to: result.graceEndsAt.toISOString(),
      },
    },
  });
  workspace.accessEndsAt = result.accessEndsAt;
  workspace.graceEndsAt = result.graceEndsAt;
  workspace.updatedAt = now;
  workspace.updatedBy = actor;
  workspace.version += 1;
  return workspaceOf(workspace, now);
}

// ---------------------------------------------------------------------------------------------
// A bank transfer's price (D6), by the checkout's rules

function currentOf(workspace: MockWorkspace, now: Date): BillingCurrent {
  return {
    periodKind: workspace.periodKind,
    status: subscriptionStatus(workspace, now),
    planCode: workspace.planCode,
    interval: workspace.interval,
    planRank: workspace.planRank,
    addons: new Map(workspace.addons.map((addon) => [addon.code, addon.quantity])),
    periodStartedAt: workspace.periodStartedAt,
    accessEndsAt: workspace.accessEndsAt,
    hasNextPeriod: workspace.nextPaymentId !== null,
  };
}

function paidOf(tenantId: string): ConsolePayment[] {
  return payments
    .filter((made) => made.tenantId === tenantId && made.payment.status === 'paid')
    .map((made) => made.payment);
}

interface Priced {
  quote: BillingQuote;
  plan: PlanSnapshotProduct;
  planRank: string;
  discount: string;
  couponMonths: number;
}

function priceTransfer(workspace: MockWorkspace, choice: BankTransferChoice, now: Date): Priced {
  const { number } = liveProducts(choice.planCode);
  const plan = transferPlanPrice(choice.planCode, choice.interval, choice.customPrice);
  const addons = choice.addons.map((addon) => ({
    ...pricedProduct(addon.code, ['addon', 'module'], choice.interval),
    quantity: addon.quantity,
  }));
  // A ৳0 plan is the Free plan: it never ends, so an add-on on it would never end either
  if (isZeroMoney(plan.amount) && addons.length > 0) {
    throw new MockProblem(422, 'billing_addons_free_plan');
  }
  // A "Talk to us" plan has no price of its own: it is ranked by the price typed for it
  const planRank =
    monthlyRankOf(plan.product.prices) ??
    monthlyRankOf([{ interval: choice.interval, amount: plan.amount }]) ??
    plan.amount;

  const current = currentOf(workspace, now);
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
  if (!change.ok) throw new MockProblem(409, change.problem);

  const items: BillingItem[] = [{ ...plan, quantity: 1 }, ...addons].map(
    ({ product, amount, quantity }) => ({
      code: product.code,
      type: product.type,
      name: product.name,
      quantity,
      unitPrice: amount,
    }),
  );
  const lines = billingLinesOf(items, choice.interval, change.kind, current, now);
  const subtotal = sumMoney(lines.map((line) => line.amount));

  const paid = paidOf(workspace.id);
  let coupon: BillingQuote['coupon'] = null;
  let couponProblem: BillingQuote['couponProblem'] = null;
  let discount = '0';
  let couponMonths = 0;
  if (choice.couponCode !== null) {
    const code = choice.couponCode;
    // An archived coupon is one nobody may take: the same answer as one that never was
    const found = coupons.find(
      (candidate) => candidate.code === code && candidate.archivedAt === null,
    );
    const judged = judgePlanCoupon(found && { ...found, uses: usesOf(found.code) }, {
      planCode: choice.planCode,
      interval: choice.interval,
      kind: change.kind,
      subtotal,
      now,
      paidBefore: paid.length > 0,
      monthsUsed: payments
        .filter(
          (made) =>
            made.tenantId === workspace.id &&
            made.payment.status === 'paid' &&
            made.payment.couponCode === code,
        )
        .reduce((sum, made) => sum + made.couponMonths, 0),
    });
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
              (payment) =>
                payment.appliedAt !== null &&
                Date.parse(payment.startsAt) >= workspace.periodStartedAt.getTime() &&
                Date.parse(payment.endsAt) > now.getTime(),
            )
            .map((payment) => ({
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
      release: number,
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
    plan: plan.product,
    planRank,
    discount,
    couponMonths,
  };
}

export function quoteTransfer(tenantId: string, choice: BankTransferChoice): BillingQuote {
  return priceTransfer(findWorkspace(tenantId), choice, new Date()).quote;
}

// The day the money arrived, against Omnivo's today in Dhaka: not later, and not more than 90
// days before it (checkReceivedOn)
function checkReceivedOn(receivedOn: string, now: Date): void {
  const today = platformDayOf(now);
  const earliest = platformDayOf(
    new Date(platformDayStart(today).getTime() - BANK_TRANSFER_MAX_AGE_DAYS * DAY_MS),
  );
  if (receivedOn > today || receivedOn < earliest) {
    throw new MockProblem(
      422,
      'console_received_on_range',
      { receivedOn: ['console_received_on_range'] },
      { days: BANK_TRANSFER_MAX_AGE_DAYS },
    );
  }
}

// A receipt number with no gap, per fiscal year (July to June): OMN-2026-27-00005
function receiptNumber(paidAt: Date): string {
  const [year, month] = platformDayOf(paidAt).split('-').map(Number);
  if (year === undefined || month === undefined) throw new Error('A day has a year and a month');
  const first = month >= 7 ? year : year - 1;
  const prefix = `OMN-${String(first)}-${String((first + 1) % 100).padStart(2, '0')}-`;
  const taken = payments.filter((made) => made.payment.receipt?.number.startsWith(prefix)).length;
  return `${prefix}${String(taken + 1).padStart(5, '0')}`;
}

// The receipt's PDF, drawn by the worker in the real API. A mock link: nothing answers it
function receiptOf(number: string) {
  return {
    number,
    download: {
      url: `${API_URL}/mock-storage/receipts/${number}.pdf`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    },
  };
}

// A paid payment's days (24b's settle for a payment paid at once): they start now, or wait for
// the days running now to end. A waiting period moves the end dates at once (decision 52) and the
// plan at its start
function applyPaid(workspace: MockWorkspace, payment: ConsolePayment, planRank: string, now: Date) {
  const startsAt = new Date(payment.startsAt);
  const endsAt = new Date(payment.endsAt);
  if (startsAt.getTime() > now.getTime()) {
    workspace.nextPaymentId = payment.id;
    workspace.accessEndsAt = endsAt;
    workspace.graceEndsAt = graceAfter(endsAt);
    return;
  }
  payment.appliedAt = now.toISOString();
  const bought = payment.lines
    .filter((line) => line.type !== 'plan')
    .map((line) => ({ code: line.code, quantity: line.quantity }));
  if (payment.kind === 'addons') {
    // More add-ons, to the end of the plan's days: the bought quantity is on top of today's
    for (const addon of bought) {
      const had = workspace.addons.find((candidate) => candidate.code === addon.code);
      if (had === undefined) workspace.addons.push(addon);
      else had.quantity += addon.quantity;
    }
  } else {
    workspace.periodKind = 'paid';
    workspace.planCode = payment.plan.code;
    workspace.release = payment.release;
    workspace.interval = payment.interval;
    workspace.planRank = planRank;
    workspace.addons = bought;
    workspace.periodStartedAt = startsAt;
    workspace.accessEndsAt = endsAt;
    workspace.graceEndsAt = graceAfter(endsAt);
  }
  if (workspace.planCode !== null) {
    workspace.entitlements = entitlementsOf(workspace.planCode, workspace.addons);
  }
}

export function recordTransfer(
  tenantId: string,
  input: RecordBankTransferInput,
  actor: Person,
): ConsolePayment {
  const now = new Date();
  const workspace = findWorkspace(tenantId);
  checkReceivedOn(input.receivedOn, now);
  const priced = priceTransfer(workspace, input, now);
  const { quote } = priced;
  // A coupon typed and not taken: as at the checkout, recording without it is a new choice
  if (quote.couponProblem !== null) {
    throw new MockProblem(422, quote.couponProblem, { couponCode: [quote.couponProblem] });
  }
  // The total on Finance's screen is the one the money matched; anything else is a new price
  if (compareMoney(quote.total, input.total) !== 0) {
    throw new MockProblem(409, 'billing_quote_changed');
  }
  if (isZeroMoney(quote.total)) throw new MockProblem(422, 'console_bank_transfer_zero');

  const id = crypto.randomUUID();
  const notes: PaymentNote[] =
    input.note === null
      ? []
      : [
          {
            id: crypto.randomUUID(),
            text: input.note,
            createdAt: now.toISOString(),
            by: actorOf(actor),
          },
        ];
  const payment: ConsolePayment = {
    id,
    status: 'paid',
    kind: quote.kind,
    method: 'bank_transfer',
    release: quote.release,
    plan: { code: priced.plan.code, name: priced.plan.name },
    interval: input.interval,
    lines: quote.lines,
    subtotal: quote.subtotal,
    discount: priced.discount,
    couponCode: quote.coupon?.code ?? null,
    credit: quote.credit,
    total: quote.total,
    startsAt: quote.startsAt,
    endsAt: quote.endsAt,
    paidAt: now.toISOString(),
    appliedAt: null,
    paidWith: null,
    receipt: receiptOf(receiptNumber(now)),
    createdAt: now.toISOString(),
    // Typed by Finance, not made by a member
    createdBy: null,
    workspace: refOf(workspace),
    gateway: null,
    bankTransfer: {
      receivedOn: input.receivedOn,
      reference: input.bankReference,
      recordedBy: actorOf(actor),
    },
    notes,
  };
  payments.push({ tenantId, couponMonths: priced.couponMonths, payment });
  applyPaid(workspace, payment, priced.planRank, now);
  workspace.updatedAt = now;
  workspace.updatedBy = null;
  workspace.version += 1;

  recordAudit({
    action: 'subscription_payment.recorded',
    entityType: 'subscription_payment',
    entityId: id,
    workspaceId: tenantId,
    actor,
    changes: {
      receiptNo: { from: null, to: payment.receipt?.number ?? null },
      plan: { from: null, to: payment.plan.code },
      interval: { from: null, to: payment.interval },
      total: { from: null, to: payment.total },
      receivedOn: { from: null, to: input.receivedOn },
      bankReference: { from: null, to: input.bankReference },
    },
  });
  return payment;
}

// ---------------------------------------------------------------------------------------------
// The payments (D8)

function findPayment(paymentId: string): MockPayment {
  const made = payments.find((candidate) => candidate.payment.id === paymentId);
  if (made === undefined) throw new MockProblem(404, 'not_found');
  return made;
}

interface PaymentFilters {
  method?: SubscriptionPaymentMethod | undefined;
  from?: string | undefined;
  to?: string | undefined;
  search?: string | undefined;
  tenantId?: string | undefined;
}

// The day of a payment is the day it was made, in Omnivo's time zone, both ends included
function keeps(made: MockPayment, filters: PaymentFilters): boolean {
  const { payment } = made;
  const day = platformDayOf(new Date(payment.createdAt));
  const search = filters.search ?? '';
  return (
    (filters.method === undefined || payment.method === filters.method) &&
    (filters.from === undefined || day >= filters.from) &&
    (filters.to === undefined || day <= filters.to) &&
    (filters.tenantId === undefined || made.tenantId === filters.tenantId) &&
    (search === '' ||
      contains(payment.receipt?.number, search) ||
      contains(payment.gateway?.tranId, search) ||
      contains(payment.workspace.name, search) ||
      contains(payment.workspace.subdomain, search))
  );
}

function newestFirst(a: MockPayment, b: MockPayment): number {
  return b.payment.createdAt.localeCompare(a.payment.createdAt);
}

function paymentRowOf(payment: ConsolePayment): ConsolePaymentRow {
  return {
    id: payment.id,
    workspace: payment.workspace,
    status: payment.status,
    kind: payment.kind,
    method: payment.method,
    plan: payment.plan,
    interval: payment.interval,
    total: payment.total,
    receiptNo: payment.receipt?.number ?? null,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
  };
}

type PaymentQuery = z.output<typeof consolePaymentQuerySchema>;

export function listPayments(query: PaymentQuery): ConsolePaymentPage {
  const matching = payments
    .filter((made) => keeps(made, query))
    .filter((made) => query.status === undefined || made.payment.status === query.status)
    .sort(newestFirst);
  const page = pageOf(matching, query.limit, query.cursor);
  return {
    items: page.items.map((made) => paymentRowOf(made.payment)),
    nextCursor: page.nextCursor,
  };
}

type SummaryQuery = z.output<typeof consolePaymentSummaryQuerySchema>;

export function paymentSummary(query: SummaryQuery): ConsolePaymentSummary {
  const paid = payments.filter((made) => made.payment.status === 'paid' && keeps(made, query));
  return {
    paidTotal: sumMoney(paid.map((made) => made.payment.total)),
    paidCount: paid.length,
    byMethod: SUBSCRIPTION_PAYMENT_METHODS.map((method) => {
      const these = paid.filter((made) => made.payment.method === method);
      return {
        method,
        total: sumMoney(these.map((made) => made.payment.total)),
        count: these.length,
      };
    }),
  };
}

export function getPayment(paymentId: string): ConsolePayment {
  return findPayment(paymentId).payment;
}

// The settle of 24b asks SSLCommerz. The mock's gateway knows nothing new about any payment: a
// started one stays started (the owner is still on its page), and the rest are final already
export function checkPayment(paymentId: string): ConsolePayment {
  return findPayment(paymentId).payment;
}

export function addNote(
  paymentId: string,
  input: AddPaymentNoteInput,
  actor: Person,
): ConsolePayment {
  const made = findPayment(paymentId);
  const when = new Date().toISOString();
  made.payment.notes.push({
    id: crypto.randomUUID(),
    text: input.text,
    createdAt: when,
    by: actorOf(actor),
  });
  recordAudit({
    action: 'subscription_payment.noted',
    entityType: 'subscription_payment',
    entityId: paymentId,
    workspaceId: made.tenantId,
    actor,
    changes: { note: { from: null, to: input.text } },
  });
  return made.payment;
}

// ---------------------------------------------------------------------------------------------
// The coupons (D9)

// Paid payments that took it, as 24b counts a use when the payment is paid
function usesOf(code: string): number {
  return payments.filter(
    (made) => made.payment.status === 'paid' && made.payment.couponCode === code,
  ).length;
}

// Any payment that named it, paid or not: its receipt or its try says what it took off
function isLocked(code: string): boolean {
  return payments.some((made) => made.payment.couponCode === code);
}

function couponOf(coupon: MockCoupon, now: Date): PlanCoupon {
  const uses = usesOf(coupon.code);
  return {
    id: coupon.id,
    code: coupon.code,
    kind: coupon.kind,
    value: coupon.value,
    duration: coupon.duration,
    months: coupon.months,
    planCodes: coupon.planCodes,
    ...couponDaysOf(coupon),
    maxUses: coupon.maxUses,
    uses,
    locked: isLocked(coupon.code),
    status: planCouponStatus({ ...coupon, uses }, now),
    version: coupon.version,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString(),
  };
}

function findCoupon(id: string): MockCoupon {
  const coupon = coupons.find((candidate) => candidate.id === id);
  if (coupon === undefined) throw new MockProblem(404, 'not_found');
  return coupon;
}

type CouponQuery = z.output<typeof planCouponQuerySchema>;

export function listCoupons(query: CouponQuery): PlanCouponPage {
  const now = new Date();
  const search = query.search ?? '';
  const matching = coupons
    .filter((coupon) => (query.view === 'archived') === (coupon.archivedAt !== null))
    .filter((coupon) => search === '' || contains(coupon.code, search))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const page = pageOf(matching, query.limit, query.cursor);
  return { items: page.items.map((coupon) => couponOf(coupon, now)), nextCursor: page.nextCursor };
}

type CouponFields = CreatePlanCouponInput;

// What the audit log keeps of a coupon: the API's snapshot(), the plans as one line of text
function auditFields(coupon: CouponFields) {
  return {
    code: coupon.code,
    kind: coupon.kind,
    value: addMoney(coupon.value, '0'),
    duration: coupon.duration,
    months: coupon.months,
    planCodes: coupon.planCodes.join(', '),
    startsOn: coupon.startsOn,
    lastDay: coupon.lastDay,
    maxUses: coupon.maxUses,
  };
}

function fieldsOf(coupon: MockCoupon): CouponFields {
  return {
    code: coupon.code,
    kind: coupon.kind,
    value: coupon.value,
    duration: coupon.duration,
    months: coupon.months,
    planCodes: coupon.planCodes,
    ...couponDaysOf(coupon),
    maxUses: coupon.maxUses,
  };
}

// The refusals of the API's create and update, in its order: a code another coupon has (archived
// ones too: a code is never given twice), then a plan the team never made
function checkCoupon(input: CouponFields, id: string | null): void {
  if (coupons.some((coupon) => coupon.code === input.code && coupon.id !== id)) {
    throw new MockProblem(409, 'plan_coupon_code_taken', { code: ['plan_coupon_code_taken'] });
  }
  if (!input.planCodes.every(isPlanCode)) {
    throw new MockProblem(422, 'plan_coupon_plan_unknown', {
      planCodes: ['plan_coupon_plan_unknown'],
    });
  }
}

function write(coupon: MockCoupon, input: CouponFields, now: Date): void {
  const range = couponRangeOf(input);
  coupon.code = input.code;
  coupon.kind = input.kind;
  coupon.value = input.value;
  coupon.duration = input.duration;
  coupon.months = input.months;
  coupon.planCodes = [...input.planCodes];
  coupon.startsAt = range.startsAt;
  coupon.endsAt = range.endsAt;
  coupon.maxUses = input.maxUses;
  coupon.updatedAt = now;
}

export function createCoupon(input: CreatePlanCouponInput, actor: Person): PlanCoupon {
  const now = new Date();
  checkCoupon(input, null);
  const coupon: MockCoupon = {
    id: crypto.randomUUID(),
    code: '',
    kind: input.kind,
    value: '',
    duration: input.duration,
    months: null,
    planCodes: [],
    startsAt: null,
    endsAt: null,
    maxUses: null,
    archivedAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  write(coupon, input, now);
  coupons.push(coupon);
  recordAudit({
    action: 'plan_coupon.created',
    entityType: 'plan_coupon',
    entityId: coupon.id,
    actor,
    changes: auditCreated(auditFields(input)),
  });
  return couponOf(coupon, now);
}

export function updateCoupon(id: string, input: UpdatePlanCouponInput, actor: Person): PlanCoupon {
  const now = new Date();
  const coupon = findCoupon(id);
  if (coupon.version !== input.version) throw new MockProblem(409, 'version_conflict');
  const before = fieldsOf(coupon);
  // What it takes off stays once a payment named it; its days, uses and plans may still change
  if (isLocked(coupon.code) && planCouponLockedChange(before, input)) {
    throw new MockProblem(409, 'plan_coupon_locked');
  }
  checkCoupon(input, id);
  write(coupon, input, now);
  coupon.version += 1;
  recordAudit({
    action: 'plan_coupon.updated',
    entityType: 'plan_coupon',
    entityId: id,
    actor,
    changes: auditDiff(auditFields(before), auditFields(input)),
  });
  return couponOf(coupon, now);
}

export function setCouponArchived(
  id: string,
  version: number,
  archived: boolean,
  actor: Person,
): PlanCoupon {
  const now = new Date();
  const coupon = findCoupon(id);
  if (coupon.version !== version) throw new MockProblem(409, 'version_conflict');
  if ((coupon.archivedAt !== null) === archived) {
    throw new MockProblem(409, archived ? 'plan_coupon_archived' : 'plan_coupon_not_archived');
  }
  coupon.archivedAt = archived ? now : null;
  coupon.updatedAt = now;
  coupon.version += 1;
  recordAudit({
    action: archived ? 'plan_coupon.archived' : 'plan_coupon.restored',
    entityType: 'plan_coupon',
    entityId: id,
    actor,
  });
  return couponOf(coupon, now);
}

// ---------------------------------------------------------------------------------------------
// Shop templates (step 42), as the API's ConsoleDesignsService does it: what the shop draws, else
// what the workspace was given, else Classic. The mock never says a shop is not open yet

function templateOf(workspace: MockWorkspace): ShopDesignId {
  return (
    workspace.shopDesign ?? assignedDesignOf(workspace.designGrants.map((grant) => grant.design))
  );
}

export function listDesigns(query: z.output<typeof consoleDesignQuerySchema>): ConsoleDesignPage {
  const search = query.search ?? '';
  const counts: ConsoleDesignPage['counts'] = { classic: 0, bento: 0 };
  for (const workspace of workspaces) counts[templateOf(workspace)] += 1;
  const matching = workspaces
    .filter(
      (workspace) =>
        search === '' ||
        contains(workspace.name, search) ||
        contains(workspace.subdomain, search) ||
        workspace.owners.some((owner) => contains(owner.email, search)),
    )
    .filter((workspace) => query.design === undefined || templateOf(workspace) === query.design)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const page = pageOf(matching, query.limit, query.cursor);
  return {
    items: page.items.map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      subdomain: workspace.subdomain,
      design: templateOf(workspace),
      shop: workspace.shopDesign === null ? 'not_set_up' : 'open',
    })),
    nextCursor: page.nextCursor,
    counts,
  };
}

export function assignDesign(
  tenantId: string,
  input: AssignDesignInput,
  actor: Person,
): ConsoleWorkspace {
  const workspace = findWorkspace(tenantId);
  const before = templateOf(workspace);
  if (before !== input.design) {
    if (workspace.shopDesign !== null) workspace.shopDesign = input.design;
    workspace.designGrants =
      input.design === 'classic'
        ? []
        : [{ design: input.design, grantedAt: new Date(), grantedBy: actor }];
    recordAudit({
      action: 'workspace.design_assigned',
      entityType: 'workspace',
      entityId: workspace.id,
      workspaceId: workspace.id,
      actor,
      changes: {
        design: { from: before, to: input.design },
        reason: { from: null, to: input.reason },
      },
    });
  }
  return workspaceOf(workspace, new Date());
}

// ---------------------------------------------------------------------------------------------
// The seed
//
// Six workspaces, one per thing the console must show: a trial that signed up from the Growth
// button, a paid workspace with add-ons and a smaller plan already paid to follow, one in its
// grace days with a full user limit, one read only, one on the Free plan with no owner left, and
// a trial with a yearly plan paid to start when it ends (so it gets no More trial days). The
// people are made up; the staff are the mock team's (fixtures.ts).

const [, , rafiq, mitu] = STAFF;
if (rafiq === undefined || mitu === undefined) throw new Error('The mock team has four people');

const WORKSPACE_IDS = {
  rahman: '5b7d2e40-1c3a-4f6e-9d21-7a8b9c0d1e2f',
  sylhet: '8e1f3a52-6b4c-4d7e-a930-2c5d6e7f8a9b',
  chattogram: 'c2d4e6f8-0a1b-4c3d-8e5f-6a7b8c9d0e1f',
  nirvor: '1a3c5e7a-9b2d-4f6a-8c1e-3d5f7a9b2c4d',
  dhaka: '7f9e8d6c-5b4a-4392-8170-6e5d4c3b2a1f',
  karim: 'a4b6c8d0-e2f4-4a6b-9c8d-0e2f4a6b8c0d',
  bogura: 'd6e8f0a2-b4c6-4d8e-9f0a-2b4c6d8e0f1a',
  // Step 41 (41.5): two the cleanup lists, one due for its warning and one warned
  comilla: 'e7f9a1b3-c5d7-4e9f-a1b3-c5d7e9f1a3b5',
  narayanganj: 'f8a0b2c4-d6e8-4f0a-b2c4-d6e8f0a2b4c6',
} as const;

const PAYMENT_IDS = {
  sylhetPaid: '0b2d4f6a-8c1e-4a3b-9d5f-7a9b1c3d5e7f',
  sylhetTransfer: '6e8a0c2e-4f6b-4d8a-a1c3-5e7f9b1d3f5a',
  chattogramPaid: '3c5e7a9c-1e3a-4c5e-8a7c-9e1a3c5e7a9c',
  chattogramFailed: 'd8f0b2d4-6f8a-4b0d-9f2b-4d6f8b0d2f4b',
  nirvorNotOpened: '4f6b8d0f-2b4d-4f6b-a8d0-f2b4d6f8b0d2',
  dhakaCoupon: 'e9a1c3e5-7a9c-4e1a-8c5e-7a9c1e3a5c7e',
  rahmanStarted: '2a4c6e8a-0c2e-4a6c-9e8a-0c2e4a6c8e0a',
  karimPaid: 'b5d7f9b1-3d5f-4b7d-8f9b-1d3f5b7d9f1b',
  karimExpired: '9c1e3a5c-7e9a-4c1e-a3a5-c7e9a1c3e5a7',
} as const;

function used(users: number, branches: number, registers: number, invoices: number) {
  return {
    'limit.users': users,
    'limit.branches': branches,
    'limit.pos_registers': registers,
    'limit.invoices_per_month': invoices,
  } satisfies Record<PlanLimitKey, number>;
}

function rankOf(code: string): string {
  const rank = monthlyRankOf(productOf(code).prices);
  if (rank === null) throw new Error(`${code} has no price in the mock's release`);
  return rank;
}

function trialWorkspace(seed: {
  id: string;
  name: string;
  subdomain: string;
  madeDaysAgo: number;
  owners: MockOwner[];
  chosenPlanCode: string | null;
  used: Record<PlanLimitKey, number>;
}): MockWorkspace {
  const createdAt = at(-seed.madeDaysAgo);
  const accessEndsAt = new Date(createdAt.getTime() + 14 * DAY_MS);
  return {
    id: seed.id,
    name: seed.name,
    subdomain: seed.subdomain,
    createdAt,
    timeZone: 'Asia/Dhaka',
    owners: seed.owners,
    periodKind: 'trial',
    planCode: null,
    release: null,
    interval: null,
    planRank: null,
    periodStartedAt: createdAt,
    accessEndsAt,
    graceEndsAt: graceAfter(accessEndsAt),
    chosenPlanCode: seed.chosenPlanCode,
    addons: [],
    entitlements: TRIAL,
    used: seed.used,
    nextPaymentId: null,
    shopDesign: null,
    designGrants: [],
    updatedAt: createdAt,
    updatedBy: null,
    version: 1,
  };
}

// A paid workspace: its plan's days from `startedDaysAgo` for one interval
function paidWorkspace(seed: {
  id: string;
  name: string;
  subdomain: string;
  madeDaysAgo: number;
  owners: MockOwner[];
  planCode: string;
  interval: PlanInterval;
  addons: { code: string; quantity: number }[];
  startedDaysAgo: number;
  used: Record<PlanLimitKey, number>;
}): MockWorkspace {
  const periodStartedAt = at(-seed.startedDaysAgo);
  const accessEndsAt = addPeriod(periodStartedAt, seed.interval);
  return {
    id: seed.id,
    name: seed.name,
    subdomain: seed.subdomain,
    createdAt: at(-seed.madeDaysAgo),
    timeZone: 'Asia/Dhaka',
    owners: seed.owners,
    periodKind: 'paid',
    planCode: seed.planCode,
    release: newestRelease()?.number ?? 1,
    interval: seed.interval,
    planRank: rankOf(seed.planCode),
    periodStartedAt,
    accessEndsAt,
    graceEndsAt: graceAfter(accessEndsAt),
    chosenPlanCode: null,
    addons: seed.addons,
    entitlements: entitlementsOf(seed.planCode, seed.addons),
    used: seed.used,
    nextPaymentId: null,
    shopDesign: null,
    designGrants: [],
    updatedAt: periodStartedAt,
    updatedBy: null,
    version: 2,
  };
}

workspaces.push(
  trialWorkspace({
    id: WORKSPACE_IDS.rahman,
    name: 'Rahman Garments',
    subdomain: 'rahman',
    madeDaysAgo: 9,
    owners: [
      {
        userId: '6c1a9e2b-3d4f-4a5b-8c6d-7e8f9a0b1c2d',
        fullName: 'Farhana Rahman',
        email: 'farhana@rahmangarments.com',
      },
    ],
    chosenPlanCode: 'growth',
    used: used(4, 2, 1, 37),
  }),
  paidWorkspace({
    id: WORKSPACE_IDS.sylhet,
    name: 'Sylhet Pharma Distribution',
    subdomain: 'sylhetpharma',
    madeDaysAgo: 40,
    owners: [
      {
        userId: '9d2b4f6a-8c1e-4b3d-9f5a-7c9e1b3d5f7a',
        fullName: 'Shamim Hossain',
        email: 'shamim@sylhetpharma.com.bd',
      },
      {
        userId: '2e4a6c8e-0b2d-4f6a-8c1e-3b5d7f9a1c3e',
        fullName: 'Rokeya Begum',
        email: 'rokeya@sylhetpharma.com.bd',
      },
      {
        userId: 'f1a3c5e7-9b2d-4e6f-a8c1-d3e5f7a9b2c4',
        fullName: 'Kamrul Islam',
        email: 'kamrul@sylhetpharma.com.bd',
      },
    ],
    planCode: 'growth',
    interval: 'month',
    addons: [{ code: 'extra_users_5', quantity: 2 }],
    startedDaysAgo: 10,
    used: used(17, 3, 2, 412),
  }),
  paidWorkspace({
    id: WORKSPACE_IDS.chattogram,
    name: 'Chattogram Traders',
    subdomain: 'ctgtraders',
    madeDaysAgo: 75,
    owners: [
      {
        userId: '5a7c9e1b-3d5f-4a7c-9e1b-3d5f7a9c1e3b',
        fullName: 'Mohammad Ali',
        email: 'ali@ctgtraders.com',
      },
    ],
    planCode: 'starter',
    interval: 'month',
    addons: [],
    // A month from 34 days ago ended 3 or 4 days ago: its 7 grace days still run
    startedDaysAgo: 34,
    used: used(5, 1, 1, 12),
  }),
  trialWorkspace({
    id: WORKSPACE_IDS.nirvor,
    name: 'Nirvor Shop',
    subdomain: 'nirvorshop',
    // 14 trial days and 7 grace days from 41 days ago (one week more given, below): read only
    // since 13 days ago
    madeDaysAgo: 41,
    owners: [
      {
        userId: '8b0d2f4a-6c8e-4a0b-9d2f-4a6c8e0b2d4f',
        fullName: 'Sumaiya Akter',
        email: 'sumaiya@nirvorshop.com',
      },
    ],
    chosenPlanCode: 'starter',
    used: used(2, 1, 0, 0),
  }),
  {
    // On the Free plan since its paid month ended, and every owner left: support sees "No owner"
    ...paidWorkspace({
      id: WORKSPACE_IDS.dhaka,
      name: 'Dhaka Fabrics',
      subdomain: 'dhakafabrics',
      madeDaysAgo: 80,
      owners: [],
      planCode: 'free',
      interval: 'month',
      addons: [],
      startedDaysAgo: 40,
      used: used(1, 1, 0, 3),
    }),
    periodKind: 'free',
    interval: null,
    accessEndsAt: null,
    graceEndsAt: null,
  },
  trialWorkspace({
    id: WORKSPACE_IDS.karim,
    name: 'Karim Electronics',
    subdomain: 'karimelectronics',
    madeDaysAgo: 12,
    owners: [
      {
        userId: '3e5a7c9e-1b3d-4f5a-8c9e-1b3d5f7a9c1e',
        fullName: 'Abdul Karim',
        email: 'karim@karimelectronics.com.bd',
        emailConfirmed: false,
      },
    ],
    chosenPlanCode: 'growth',
    used: used(6, 2, 2, 58),
  }),
  // Step 31b: a sign-up from two days ago whose owner never opened the link, with nothing in it:
  // the one the delete dialog lets go
  trialWorkspace({
    id: WORKSPACE_IDS.bogura,
    name: 'Bogura Mart',
    subdomain: 'boguramart',
    madeDaysAgo: 2,
    owners: [
      {
        userId: '4f6a8c0e-2b4d-4f6a-8c0e-2b4d6f8a0c2e',
        fullName: 'Rafiq Uddin',
        email: 'rafiq@boguramart.com',
        emailConfirmed: false,
      },
    ],
    chosenPlanCode: null,
    used: used(1, 1, 0, 0),
  }),
  // Step 41 (41.5): trials nobody opened again after their first week. No payment, no books: the
  // cleanup's own case
  trialWorkspace({
    id: WORKSPACE_IDS.comilla,
    name: 'Comilla Traders',
    subdomain: 'comillatraders',
    madeDaysAgo: 120,
    owners: [
      {
        userId: '5a7c9e1b-3d5f-4a7c-9e1b-3d5f7a9c1e3b',
        fullName: 'Shahidul Islam',
        email: 'shahidul@comillatraders.com',
      },
    ],
    chosenPlanCode: null,
    used: used(1, 1, 0, 0),
  }),
  {
    ...trialWorkspace({
      id: WORKSPACE_IDS.narayanganj,
      name: 'Narayanganj Knit',
      subdomain: 'narayanganjknit',
      madeDaysAgo: 140,
      owners: [
        {
          userId: '6b8d0f2c-4e6a-4b8d-8f2c-4e6a8b0d2f4c',
          fullName: 'Tahmina Akter',
          email: 'tahmina@narayanganjknit.com',
        },
      ],
      chosenPlanCode: null,
      used: used(2, 1, 0, 0),
    }),
    deletionNotice: { warnedAt: at(-3), deletesAt: at(4), lastActiveAt: at(-94) },
  },
);

// Step 41 (41.5): GET /admin/cleanup, in dry_run like the demo's first weeks. The two trials above,
// and one sign-up from 9 days ago that never confirmed its email
export function cleanupOf(): ConsoleCleanup {
  const comilla = mustWorkspace(WORKSPACE_IDS.comilla);
  const narayanganj = mustWorkspace(WORKSPACE_IDS.narayanganj);
  return {
    mode: 'dry_run',
    workspaces: [
      {
        tenantId: narayanganj.id,
        name: narayanganj.name,
        subdomain: narayanganj.subdomain,
        lastActiveAt: at(-94).toISOString(),
        state: 'warned',
        warnedAt: at(-3).toISOString(),
        deletesAt: at(4).toISOString(),
      },
      {
        tenantId: comilla.id,
        name: comilla.name,
        subdomain: comilla.subdomain,
        lastActiveAt: at(-91).toISOString(),
        state: 'due',
        warnedAt: null,
        deletesAt: null,
      },
    ],
    signups: [
      {
        userId: '7c9e1a3d-5f7b-4c9e-9a3d-5f7b9c1e3a5d',
        email: 'monir@jashorepharma.com',
        fullName: 'Monirul Haque',
        createdAt: at(-9).toISOString(),
        workspace: {
          tenantId: '8d0f2b4e-6a8c-4d0f-ab4e-6a8c0d2f4b6e',
          name: 'Jashore Pharma',
          subdomain: 'jashorepharma',
        },
      },
    ],
    more: { workspaces: false, signups: false },
    serverTime: new Date().toISOString(),
  };
}

function mustWorkspace(id: string): MockWorkspace {
  const workspace = workspaces.find((candidate) => candidate.id === id);
  if (workspace === undefined) throw new Error(`${id} is not a mock workspace`);
  return workspace;
}

// Nirvor Shop got a week more once (the trial ended 34 days ago, then 27): it shows in its
// history, and its trial now ends 20 days ago
const nirvor = mustWorkspace(WORKSPACE_IDS.nirvor);
if (nirvor.accessEndsAt !== null) {
  const was = { access: nirvor.accessEndsAt, grace: nirvor.graceEndsAt };
  nirvor.accessEndsAt = new Date(nirvor.accessEndsAt.getTime() + 7 * DAY_MS);
  nirvor.graceEndsAt = graceAfter(nirvor.accessEndsAt);
  nirvor.updatedAt = at(-27);
  nirvor.updatedBy = rafiq;
  nirvor.version = 2;
  recordAudit({
    action: 'workspace.trial_extended',
    entityType: 'workspace',
    entityId: nirvor.id,
    workspaceId: nirvor.id,
    actor: rafiq,
    at: nirvor.updatedAt.toISOString(),
    changes: {
      days: { from: null, to: 7 },
      reason: { from: null, to: 'The owner was moving the shop to a new address that week' },
      accessEndsAt: { from: was.access.toISOString(), to: nirvor.accessEndsAt.toISOString() },
      graceEndsAt: {
        from: was.grace?.toISOString() ?? null,
        to: nirvor.graceEndsAt.toISOString(),
      },
    },
  });
}

// Step 29e: the shops. Nirvor Shop sells on Classic and has nothing given, like nirvorshop in
// production. Karim Electronics was given Bento by Nusrat (super admin) 6 days ago and its owner
// switched to it, so the card shows "In use" and no Take back. The others never set a shop up
const [nusrat] = STAFF;
if (nusrat === undefined) throw new Error('The mock team has four people');
mustWorkspace(WORKSPACE_IDS.nirvor).shopDesign = 'classic';
const karimShop = mustWorkspace(WORKSPACE_IDS.karim);
karimShop.shopDesign = 'bento';
karimShop.designGrants = [{ design: 'bento', grantedAt: at(-6), grantedBy: nusrat }];
recordAudit({
  action: 'workspace.design_granted',
  entityType: 'workspace',
  entityId: karimShop.id,
  workspaceId: karimShop.id,
  actor: nusrat,
  at: at(-6).toISOString(),
  changes: { design: { from: null, to: 'bento' } },
});

function seedCoupon(seed: {
  code: string;
  kind: PlanCouponKind;
  value: string;
  duration: PlanCouponDuration;
  months?: number;
  planCodes?: string[];
  firstDay?: number;
  lastDay?: number;
  maxUses?: number;
  archivedDaysAgo?: number;
  madeDaysAgo: number;
}): void {
  const range = couponRangeOf({
    startsOn: seed.firstDay === undefined ? null : platformDayOf(at(seed.firstDay)),
    lastDay: seed.lastDay === undefined ? null : platformDayOf(at(seed.lastDay)),
  });
  coupons.push({
    id: crypto.randomUUID(),
    code: seed.code,
    kind: seed.kind,
    value: seed.value,
    duration: seed.duration,
    months: seed.months ?? null,
    planCodes: seed.planCodes ?? [],
    ...range,
    maxUses: seed.maxUses ?? null,
    archivedAt: seed.archivedDaysAgo === undefined ? null : at(-seed.archivedDaysAgo),
    version: 1,
    createdAt: at(-seed.madeDaysAgo),
    updatedAt: at(-seed.madeDaysAgo),
  });
}

// Oldest first; the list shows them newest first. LAUNCH20 and PARTNER100 are named by payments
// below, so what they take off is locked
seedCoupon({
  code: 'PARTNER100',
  kind: 'percent',
  value: '100',
  duration: 'first_payment',
  maxUses: 1,
  madeDaysAgo: 90,
});
seedCoupon({
  code: 'PUJA15',
  kind: 'percent',
  value: '15',
  duration: 'first_payment',
  firstDay: -70,
  lastDay: -55,
  madeDaysAgo: 72,
});
seedCoupon({
  code: 'LAUNCH20',
  kind: 'percent',
  value: '20',
  duration: 'first_payment',
  firstDay: -60,
  maxUses: 100,
  madeDaysAgo: 60,
});
seedCoupon({
  code: 'WINTER10',
  kind: 'percent',
  value: '10',
  duration: 'first_payment',
  archivedDaysAgo: 5,
  madeDaysAgo: 30,
});
seedCoupon({
  code: 'EID500',
  kind: 'amount',
  value: '500',
  duration: 'first_months',
  months: 3,
  planCodes: ['growth'],
  firstDay: 10,
  lastDay: 20,
  madeDaysAgo: 3,
});

interface SeedPayment {
  id: string;
  tenantId: string;
  status: SubscriptionPaymentStatus;
  kind: SubscriptionChangeKind;
  method: SubscriptionPaymentMethod;
  planCode: string;
  interval: PlanInterval;
  addons?: { code: string; quantity: number }[];
  couponCode?: string;
  createdAt: Date;
  startsAt: Date;
  // Only a paid payment: paid a few minutes after it was made, its days applied or waiting
  paid?: { appliedAt: Date | null; paidWith: string | null };
  gateway?: ConsolePayment['gateway'];
  bankTransfer?: ConsolePayment['bankTransfer'];
  notes?: PaymentNote[];
  createdBy?: { id: string; name: string } | null;
}

function seedPayment(seed: SeedPayment): void {
  const workspace = mustWorkspace(seed.tenantId);
  const live = newestRelease();
  const items: BillingItem[] = [{ code: seed.planCode, quantity: 1 }, ...(seed.addons ?? [])].map(
    ({ code, quantity }) => {
      const product = productOf(code);
      const price = product.prices.find((candidate) => candidate.interval === seed.interval);
      if (price === undefined) throw new Error(`${code} has no ${seed.interval} price`);
      return { code, type: product.type, name: product.name, quantity, unitPrice: price.amount };
    },
  );
  const lines = billingLinesOf(
    items,
    seed.interval,
    seed.kind,
    { addons: new Map(), periodStartedAt: seed.startsAt, accessEndsAt: null },
    seed.startsAt,
  );
  const subtotal = sumMoney(lines.map((line) => line.amount));
  // The seed's coupons are taken by the checkout's own rule, as on the day they were paid
  let discount = '0';
  let couponMonths = 0;
  if (seed.couponCode !== undefined) {
    const code = seed.couponCode;
    const found = coupons.find((candidate) => candidate.code === code);
    const judged = judgePlanCoupon(found && { ...found, uses: 0 }, {
      planCode: seed.planCode,
      interval: seed.interval,
      kind: seed.kind,
      subtotal,
      now: seed.createdAt,
      paidBefore: false,
      monthsUsed: 0,
    });
    if (!judged.ok) throw new Error(`${code} is refused in the seed: ${judged.problem}`);
    discount = judged.discount;
    couponMonths = judged.months;
  }
  const charge = billingChargeOf(subtotal, discount, '0');
  const paidAt =
    seed.paid === undefined ? null : new Date(seed.createdAt.getTime() + 3 * 60 * 1000);
  const plan = productOf(seed.planCode);
  payments.push({
    tenantId: seed.tenantId,
    couponMonths,
    payment: {
      id: seed.id,
      status: seed.status,
      kind: seed.kind,
      method: seed.method,
      release: live?.number ?? 1,
      plan: { code: plan.code, name: plan.name },
      interval: seed.interval,
      lines,
      subtotal,
      discount,
      couponCode: seed.couponCode ?? null,
      credit: '0',
      total: charge.total,
      startsAt: seed.startsAt.toISOString(),
      endsAt: addPeriod(seed.startsAt, seed.interval).toISOString(),
      paidAt: paidAt?.toISOString() ?? null,
      appliedAt: seed.paid?.appliedAt?.toISOString() ?? null,
      paidWith: seed.paid?.paidWith ?? null,
      receipt: null,
      createdAt: seed.createdAt.toISOString(),
      createdBy: seed.createdBy ?? null,
      workspace: refOf(workspace),
      gateway: seed.gateway ?? null,
      bankTransfer: seed.bankTransfer ?? null,
      notes: seed.notes ?? [],
    },
  });
}

const sylhet = mustWorkspace(WORKSPACE_IDS.sylhet);
const chattogram = mustWorkspace(WORKSPACE_IDS.chattogram);
const karim = mustWorkspace(WORKSPACE_IDS.karim);
const shamim = { id: '9d2b4f6a-8c1e-4b3d-9f5a-7c9e1b3d5f7a', name: 'Shamim Hossain' };

seedPayment({
  // Its Starter month 70 days ago, free with PARTNER100; the Free plan since that month ended
  id: PAYMENT_IDS.dhakaCoupon,
  tenantId: WORKSPACE_IDS.dhaka,
  status: 'paid',
  kind: 'start',
  method: 'none',
  planCode: 'starter',
  interval: 'month',
  couponCode: 'PARTNER100',
  createdAt: at(-70),
  startsAt: at(-70, 3),
  paid: { appliedAt: at(-70, 3), paidWith: null },
});
seedPayment({
  id: PAYMENT_IDS.chattogramPaid,
  tenantId: WORKSPACE_IDS.chattogram,
  status: 'paid',
  kind: 'start',
  method: 'sslcommerz',
  planCode: 'starter',
  interval: 'month',
  createdAt: new Date(chattogram.periodStartedAt.getTime() - 3 * 60 * 1000),
  startsAt: chattogram.periodStartedAt,
  paid: { appliedAt: chattogram.periodStartedAt, paidWith: 'NAGAD-Nagad' },
  gateway: {
    tranId: 'C3T8M1K6Q9W2E5R7Y4UA',
    valId: '2611011112309Z8Qk4Lp7Vb',
    bankTranId: '26110111123015bXy7Q',
    storeAmount: '877.5000',
    fee: '22.5000',
  },
  createdBy: { id: '5a7c9e1b-3d5f-4a7c-9e1b-3d5f7a9c1e3b', name: 'Mohammad Ali' },
});
seedPayment({
  // Its renewal try two days ago: the bank refused the card
  id: PAYMENT_IDS.chattogramFailed,
  tenantId: WORKSPACE_IDS.chattogram,
  status: 'failed',
  kind: 'start',
  method: 'sslcommerz',
  planCode: 'starter',
  interval: 'month',
  createdAt: at(-2),
  startsAt: at(-2),
  gateway: {
    tranId: 'F9L2X7B4N1M8C5V3Z6QA',
    valId: null,
    bankTranId: null,
    storeAmount: null,
    fee: null,
  },
  createdBy: { id: '5a7c9e1b-3d5f-4a7c-9e1b-3d5f7a9c1e3b', name: 'Mohammad Ali' },
});
seedPayment({
  id: PAYMENT_IDS.nirvorNotOpened,
  tenantId: WORKSPACE_IDS.nirvor,
  status: 'not_opened',
  kind: 'start',
  method: 'sslcommerz',
  planCode: 'starter',
  interval: 'month',
  createdAt: at(-15),
  startsAt: at(-15),
  gateway: {
    tranId: 'N4P7S2D9F6G3H8J1K5LB',
    valId: null,
    bankTranId: null,
    storeAmount: null,
    fee: null,
  },
  createdBy: { id: '8b0d2f4a-6c8e-4a0b-9d2f-4a6c8e0b2d4f', name: 'Sumaiya Akter' },
});
seedPayment({
  // Growth with two packs of 5 more users, 20% off with LAUNCH20, paid by bKash
  id: PAYMENT_IDS.sylhetPaid,
  tenantId: WORKSPACE_IDS.sylhet,
  status: 'paid',
  kind: 'start',
  method: 'sslcommerz',
  planCode: 'growth',
  interval: 'month',
  addons: [{ code: 'extra_users_5', quantity: 2 }],
  couponCode: 'LAUNCH20',
  createdAt: new Date(sylhet.periodStartedAt.getTime() - 3 * 60 * 1000),
  startsAt: sylhet.periodStartedAt,
  paid: { appliedAt: sylhet.periodStartedAt, paidWith: 'BKASH-BKash' },
  gateway: {
    tranId: 'K7Q2M9XPA4RT8VB3N6CD',
    valId: '2611230945112Lq8Xk2Mn5Rt',
    bankTranId: '261123094511Z7Kd9',
    storeAmount: '1638.0000',
    fee: '42.0000',
  },
  createdBy: shamim,
});
if (sylhet.accessEndsAt !== null) {
  // Starter from the end of its Growth month, paid by a bank transfer two days ago. It waits: the
  // end dates moved to the Starter month's end at once
  seedPayment({
    id: PAYMENT_IDS.sylhetTransfer,
    tenantId: WORKSPACE_IDS.sylhet,
    status: 'paid',
    kind: 'downgrade',
    method: 'bank_transfer',
    planCode: 'starter',
    interval: 'month',
    createdAt: at(-2),
    startsAt: sylhet.accessEndsAt,
    paid: { appliedAt: null, paidWith: null },
    bankTransfer: {
      receivedOn: platformDayOf(at(-3)),
      reference: 'DBBL-FT-2611-48213',
      recordedBy: actorOf(mitu),
    },
    notes: [
      {
        id: 'b1d3f5a7-9c1e-4b3d-8f5a-7c9e1b3d5f7b',
        text: 'The owner asked to move to Starter from next month. Transfer matched on the statement.',
        createdAt: at(-2, 5).toISOString(),
        by: actorOf(mitu),
      },
    ],
  });
  const transfer = payments.find((made) => made.payment.id === PAYMENT_IDS.sylhetTransfer);
  if (transfer !== undefined) {
    sylhet.nextPaymentId = transfer.payment.id;
    sylhet.accessEndsAt = new Date(transfer.payment.endsAt);
    sylhet.graceEndsAt = graceAfter(sylhet.accessEndsAt);
    sylhet.updatedAt = at(-2);
    recordAudit({
      action: 'subscription_payment.recorded',
      entityType: 'subscription_payment',
      entityId: transfer.payment.id,
      workspaceId: sylhet.id,
      actor: mitu,
      at: at(-2).toISOString(),
      changes: {
        plan: { from: null, to: 'starter' },
        interval: { from: null, to: 'month' },
        total: { from: null, to: transfer.payment.total },
        receivedOn: { from: null, to: transfer.payment.bankTransfer?.receivedOn ?? null },
        bankReference: { from: null, to: 'DBBL-FT-2611-48213' },
      },
    });
  }
}
if (karim.accessEndsAt !== null) {
  // A Growth year, paid by card in the trial: it starts when the trial ends (B1), so the trial
  // can get no more days
  seedPayment({
    id: PAYMENT_IDS.karimExpired,
    tenantId: WORKSPACE_IDS.karim,
    status: 'expired',
    kind: 'start',
    method: 'sslcommerz',
    planCode: 'growth',
    interval: 'year',
    createdAt: at(-1),
    startsAt: karim.accessEndsAt,
    gateway: {
      tranId: 'E2X5P8R1T4Y7U3I6O9AB',
      valId: null,
      bankTranId: null,
      storeAmount: null,
      fee: null,
    },
    createdBy: { id: '3e5a7c9e-1b3d-4f5a-8c9e-1b3d5f7a9c1e', name: 'Abdul Karim' },
  });
  seedPayment({
    id: PAYMENT_IDS.karimPaid,
    tenantId: WORKSPACE_IDS.karim,
    status: 'paid',
    kind: 'start',
    method: 'sslcommerz',
    planCode: 'growth',
    interval: 'year',
    createdAt: at(-1, 40),
    startsAt: karim.accessEndsAt,
    paid: { appliedAt: null, paidWith: 'VISA-Dutch Bangla' },
    gateway: {
      tranId: 'V6B9N2M5K8J1H4G7F3DC',
      valId: '2612021530227Hj3Kp9Lm1Qw',
      bankTranId: '261202153022V8xN4',
      storeAmount: '14625.0000',
      fee: '375.0000',
    },
    createdBy: { id: '3e5a7c9e-1b3d-4f5a-8c9e-1b3d5f7a9c1e', name: 'Abdul Karim' },
  });
  const paid = payments.find((made) => made.payment.id === PAYMENT_IDS.karimPaid);
  if (paid !== undefined) {
    karim.nextPaymentId = paid.payment.id;
    karim.accessEndsAt = new Date(paid.payment.endsAt);
    karim.graceEndsAt = graceAfter(karim.accessEndsAt);
  }
}
seedPayment({
  // Farhana is on SSLCommerz's page right now: "Check with SSLCommerz" has nothing new yet
  id: PAYMENT_IDS.rahmanStarted,
  tenantId: WORKSPACE_IDS.rahman,
  status: 'started',
  kind: 'start',
  method: 'sslcommerz',
  planCode: 'growth',
  interval: 'month',
  createdAt: at(0, -8),
  startsAt: at(5),
  gateway: {
    tranId: 'R4H7M2N9Q3T6W8X1Z5CB',
    valId: null,
    bankTranId: null,
    storeAmount: null,
    fee: null,
  },
  createdBy: { id: '6c1a9e2b-3d4f-4a5b-8c6d-7e8f9a0b1c2d', name: 'Farhana Rahman' },
});

// The receipts, numbered in the order the payments were paid, as the API numbers them
for (const made of [...payments]
  .filter((candidate) => candidate.payment.paidAt !== null)
  .sort((a, b) => (a.payment.paidAt ?? '').localeCompare(b.payment.paidAt ?? ''))) {
  const { paidAt } = made.payment;
  if (paidAt !== null) made.payment.receipt = receiptOf(receiptNumber(new Date(paidAt)));
}

// Step 31b: what stops the delete of a workspace (the API's platform_workspace_delete_blockers):
// in the mock, a payment of any status or a granted design stands for "records"
export function workspaceDeleteBlockers(tenantId: string): ConsolePersonDeleteBlocker[] {
  const workspace = mustWorkspace(tenantId);
  const records =
    payments.some((made) => made.tenantId === tenantId) || workspace.designGrants.length > 0;
  return records ? ['workspace_has_records'] : [];
}

// Step 31b: the workspace goes with the person who made it
export function removeWorkspace(tenantId: string): void {
  const index = workspaces.findIndex((workspace) => workspace.id === tenantId);
  if (index >= 0) workspaces.splice(index, 1);
}
