import {
  adminPlanReleaseRoutes,
  CONSOLE_WORKSPACE_STATES,
  consoleCouponRoutes,
  consoleDesignRoutes,
  consolePaymentRoutes,
  consoleWorkspaceRoutes,
  type ConsoleWorkspaceState,
  type PlanCouponView,
  type PlanSnapshotProduct,
  SHOP_DESIGN_IDS,
  type ShopDesignId,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PAYMENT_STATUSES,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentStatus,
} from '@omnivo/contracts';
import { infiniteQueryOptions, keepPreviousData, queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { call } from './api';
import { PLANS_KEY } from './plans';

// Step 24d.5: what the Workspaces, Payments and Coupons pages share: their filters in the
// address, their queries, and the small rules of what a row says.

// ---------------------------------------------------------------------------------------------
// The filters, in the address
//
// Like the audit log's (lib/audit.ts): only what the API takes, and every key named, undefined
// when not valid, because the router lays the validator's answer over the address's own values.
// A typed-in address with a wrong value shows everything, never an error page

const searchTextSchema = z.string().trim().min(1).max(120);
const daySchema = z.iso.date();

function textOf(value: unknown): string | undefined {
  const parsed = searchTextSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function oneOf<T extends string>(list: readonly T[], value: unknown): T | undefined {
  return list.find((item) => item === value);
}

function dayOf(value: unknown): string | undefined {
  const parsed = daySchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

// /workspaces?search=rahman&state=past_due
export interface WorkspacesSearch {
  search?: string | undefined;
  state?: ConsoleWorkspaceState | undefined;
}

export function workspacesSearch(search: Record<string, unknown>): WorkspacesSearch {
  return { search: textOf(search.search), state: oneOf(CONSOLE_WORKSPACE_STATES, search.state) };
}

// /templates?search=sunan&design=bento
export interface TemplatesSearch {
  search?: string | undefined;
  design?: ShopDesignId | undefined;
}

export function templatesSearch(search: Record<string, unknown>): TemplatesSearch {
  return { search: textOf(search.search), design: oneOf(SHOP_DESIGN_IDS, search.design) };
}

// /payments?method=bank_transfer&status=paid&from=2026-12-01&to=2026-12-31&search=OMN
export interface PaymentsSearch {
  search?: string | undefined;
  method?: SubscriptionPaymentMethod | undefined;
  status?: SubscriptionPaymentStatus | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

export function paymentsSearch(search: Record<string, unknown>): PaymentsSearch {
  return {
    // The API takes at most 64 characters here (a receipt number or a transaction id)
    search: textOf(search.search)?.slice(0, 64),
    method: oneOf(SUBSCRIPTION_PAYMENT_METHODS, search.method),
    status: oneOf(SUBSCRIPTION_PAYMENT_STATUSES, search.status),
    from: dayOf(search.from),
    to: dayOf(search.to),
  };
}

// The last day before the first is refused by the API (console_dates_order). The page says so
// under the box and asks nothing, rather than dropping one of the days without a word. ISO dates
// compare as text
export function daysInOrder(search: Pick<PaymentsSearch, 'from' | 'to'>): boolean {
  return search.from === undefined || search.to === undefined || search.from <= search.to;
}

// ---------------------------------------------------------------------------------------------
// The queries
//
// One key per page, so one invalidateQueries after a change asks again for everything it moved:
// more days change the workspace, its row in the list and its history; a bank transfer changes the
// workspace and the payments

export const WORKSPACES_KEY = ['workspaces'] as const;
export const PAYMENTS_KEY = ['payments'] as const;
export const COUPONS_KEY = ['coupons'] as const;

// 50 a page, the API's default; the table asks the next page at its end (onEndReached)
export const PAGE = 50;

export function workspacesQuery(search: WorkspacesSearch) {
  return infiniteQueryOptions({
    queryKey: [...WORKSPACES_KEY, 'list', search.search ?? '', search.state ?? 'all'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consoleWorkspaceRoutes.list, {
        query: {
          limit: PAGE,
          ...(search.search !== undefined && { search: search.search }),
          ...(search.state !== undefined && { state: search.state }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    // A new filter keeps the old rows on screen until its own answer: no empty flash
    placeholderData: keepPreviousData,
  });
}

// Step 42: under WORKSPACES_KEY, so a changed template asks the list again with everything else
export function templatesQuery(search: TemplatesSearch) {
  return infiniteQueryOptions({
    queryKey: [...WORKSPACES_KEY, 'templates', search.search ?? '', search.design ?? 'all'],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consoleDesignRoutes.listDesigns, {
        query: {
          limit: PAGE,
          ...(search.search !== undefined && { search: search.search }),
          ...(search.design !== undefined && { design: search.design }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

export function workspaceQuery(tenantId: string) {
  return queryOptions({
    queryKey: [...WORKSPACES_KEY, 'one', tenantId],
    queryFn: () => call(consoleWorkspaceRoutes.get, { params: { tenantId } }),
  });
}

// 20 at a time: the card shows the last few things done, and "Show more" the rest
export function workspaceHistoryQuery(tenantId: string) {
  return infiniteQueryOptions({
    queryKey: [...WORKSPACES_KEY, 'history', tenantId],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consoleWorkspaceRoutes.history, {
        params: { tenantId },
        query: { limit: 20, ...(pageParam !== null && { cursor: pageParam }) },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

// The list's filters, and one workspace's payments (its page) with `tenantId`
export type PaymentFilters = PaymentsSearch & { tenantId?: string | undefined };

function paymentFilterQuery(filters: PaymentFilters) {
  return {
    ...(filters.search !== undefined && { search: filters.search }),
    ...(filters.method !== undefined && { method: filters.method }),
    ...(filters.from !== undefined && { from: filters.from }),
    ...(filters.to !== undefined && { to: filters.to }),
    ...(filters.tenantId !== undefined && { tenantId: filters.tenantId }),
  };
}

export function paymentsQuery(filters: PaymentFilters) {
  return infiniteQueryOptions({
    queryKey: [
      ...PAYMENTS_KEY,
      'list',
      filters.tenantId ?? 'all',
      filters.search ?? '',
      filters.method ?? '',
      filters.status ?? '',
      filters.from ?? '',
      filters.to ?? '',
    ],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consolePaymentRoutes.list, {
        query: {
          limit: PAGE,
          ...paymentFilterQuery(filters),
          ...(filters.status !== undefined && { status: filters.status }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

// The KPI strip over the list. No status: it counts the paid payments the other filters keep
export function paymentSummaryQuery(filters: PaymentFilters) {
  return queryOptions({
    queryKey: [
      ...PAYMENTS_KEY,
      'summary',
      filters.search ?? '',
      filters.method ?? '',
      filters.from ?? '',
      filters.to ?? '',
    ],
    queryFn: () => call(consolePaymentRoutes.summary, { query: paymentFilterQuery(filters) }),
    placeholderData: keepPreviousData,
  });
}

export function paymentQuery(paymentId: string) {
  return queryOptions({
    queryKey: [...PAYMENTS_KEY, 'one', paymentId],
    queryFn: () => call(consolePaymentRoutes.get, { params: { paymentId } }),
  });
}

export function couponsQuery(view: PlanCouponView, search: string) {
  return infiniteQueryOptions({
    queryKey: [...COUPONS_KEY, 'list', view, search],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      call(consoleCouponRoutes.list, {
        query: {
          limit: PAGE,
          view,
          ...(search !== '' && { search }),
          ...(pageParam !== null && { cursor: pageParam }),
        },
      }),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });
}

// The release on the website: what a bank transfer can be for. The quote prices from the newest
// release (24b), so the dialog offers that release's plans, never the draft's. Two requests: the
// list's first row is the newest, and its page holds the products. null before the first publish.
// Under PLANS_KEY, so a publish asks it again with everything else of the plans
export function liveReleaseQuery() {
  return queryOptions({
    queryKey: [...PLANS_KEY, 'releases', 'live'],
    queryFn: async () => {
      const page = await call(adminPlanReleaseRoutes.listReleases, { query: { limit: 1 } });
      const newest = page.items[0];
      if (newest === undefined) return null;
      return call(adminPlanReleaseRoutes.getRelease, { params: { id: newest.id } });
    },
  });
}

// ---------------------------------------------------------------------------------------------
// The rules of what a row says

// The plans a bank transfer can be for: every plan of the release that costs something. The ৳0
// plan is never paid for (the workspace moves to it when its days end, 24a), and a "Talk to us"
// plan is (Finance types its agreed price, D6). Hidden plans stay: a plan sold only by a direct
// link is still sold
export function transferPlans(products: readonly PlanSnapshotProduct[]): PlanSnapshotProduct[] {
  return products.filter(
    (product) =>
      product.type === 'plan' &&
      (product.contactSales || product.prices.some((price) => !/^0+(?:\.0+)?$/.test(price.amount))),
  );
}

export function transferAddons(products: readonly PlanSnapshotProduct[]): PlanSnapshotProduct[] {
  return products.filter((product) => product.type !== 'plan' && product.prices.length > 0);
}

// The interval a plan can be paid by: one it has a price for. "Talk to us" has none, and either
// works, because Finance types the price
export function transferIntervals(product: PlanSnapshotProduct): ('month' | 'year')[] {
  if (product.contactSales) return ['month', 'year'];
  return product.prices.map((price) => price.interval);
}

// What the list's "Ends" column and the workspace's plan card say about the dates, by the state:
// the trial's end, the paid days' end, the day it goes read only, the day it went read only, or
// nothing (the Free plan never ends). The words and the date are the page's; this only picks
export type EndWords =
  | { key: 'trialEnds' | 'paidUntil' | 'readOnlyFrom' | 'readOnlySince'; at: string }
  | { key: 'noEnd' };

export function endWordsOf(row: {
  state: ConsoleWorkspaceState;
  accessEndsAt: string | null;
  graceEndsAt: string | null;
  // When a paid period that waits starts. accessEndsAt is then already its end (24b, decision
  // 52), so the days running now end here
  nextPeriodStartsAt: string | null;
}): EndWords {
  const { state, graceEndsAt } = row;
  const accessEndsAt = row.nextPeriodStartsAt ?? row.accessEndsAt;
  if (state === 'trialing' && accessEndsAt !== null) return { key: 'trialEnds', at: accessEndsAt };
  if (state === 'active' && accessEndsAt !== null) return { key: 'paidUntil', at: accessEndsAt };
  if (state === 'past_due' && graceEndsAt !== null) return { key: 'readOnlyFrom', at: graceEndsAt };
  if (state === 'read_only' && graceEndsAt !== null) {
    return { key: 'readOnlySince', at: graceEndsAt };
  }
  return { key: 'noEnd' };
}

// An ISO day as a Date at the browser's own midnight, for format.date. `new Date('2026-12-03')`
// is midnight UTC, which a browser west of London would show as 2 Dec
export function dayDate(day: string): Date {
  return new Date(`${day}T00:00:00`);
}
