import {
  hasFeature,
  limitOf,
  planNotice,
  type PlanFlagKey,
  type PlanLimitKey,
  type PlanNotice,
  subscriptionStatus,
  type SubscriptionStatus,
  todayIn,
  type WorkspacePlan,
} from '@omnivo/contracts';
import type { Messages } from '@omnivo/i18n';
import { type KeptPlan, planNow } from '@omnivo/sync';
import type { PlanBannerTone } from '@omnivo/ui';

// Step 24c: the plan's rules as the screens use them, with no hook and no query. Apart from
// lib/plan.ts (the hooks that ask GET /billing/plan) so that a screen that must stay small (the POS,
// which reads only the device's copy and never loaded TanStack Query) can use them without the
// query code, and so that every rule here is tested without a page.

// ---------------------------------------------------------------------------------------------
// The words of a flag and a limit

// The plan's keys have dots ('feature.scheduled_reports'), which i18next reads as levels, so the
// words are under short names (24c.3). `satisfies Record<…>` makes a new key in PLAN_FLAG_KEYS a
// type error here until it has its words, and a short name with no words in en.ts one too
export const FEATURE_WORDS = {
  'feature.purchase': 'purchase',
  'feature.pos': 'pos',
  'feature.approvals': 'approvals',
  'feature.storefront': 'storefront',
  'feature.scheduled_reports': 'scheduledReports',
} as const satisfies Record<PlanFlagKey, keyof Messages['billing']['features']>;

export const LIMIT_WORDS = {
  'limit.users': 'users',
  'limit.branches': 'branches',
  'limit.pos_registers': 'posRegisters',
  'limit.invoices_per_month': 'invoicesPerMonth',
} as const satisfies Record<PlanLimitKey, keyof Messages['billing']['limits']>;

// What the screens decide with: an answer and the server's time now, as well as the device can
// tell it (planNow, 24c.2). The status and the banner are always worked out again from the dates
// with this `now` (subscriptionStatus, planNotice), never read from the answer's own `status`: an
// answer kept since yesterday says what was true yesterday.
export interface PlanView {
  plan: WorkspacePlan;
  now: Date;
}

// The fresher of the two: the answer in memory (this tab asked it) and the device's kept copy
// (another tab, or an earlier visit, may have kept a newer one, as after a payment). Newer means a
// later serverTime, the rule keepPlan uses too. null = nothing known: C12 says that opens
// everything, so a device without a copy is never locked out
export function planViewOf(
  live: KeptPlan | null,
  kept: KeptPlan | null,
  deviceNow: number = Date.now(),
): PlanView | null {
  const newest =
    live === null
      ? kept
      : kept === null || Date.parse(live.plan.serverTime) >= Date.parse(kept.plan.serverTime)
        ? live
        : kept;
  return newest === null ? null : { plan: newest.plan, now: planNow(newest, deviceNow) };
}

// ---------------------------------------------------------------------------------------------
// What the plan lets the workspace do. Nothing known = yes (C12)

export function featureOn(view: PlanView | null, key: PlanFlagKey): boolean {
  return view === null || hasFeature(view.plan.entitlements, key);
}

// undefined = not known (nothing kept, offline); null = no limit; a number = the limit
export function limitIn(view: PlanView | null, key: PlanLimitKey): number | null | undefined {
  return view === null ? undefined : limitOf(view.plan.entitlements, key);
}

export function statusIn(view: PlanView | null): SubscriptionStatus | null {
  return view === null ? null : subscriptionStatus(view.plan, view.now);
}

// ---------------------------------------------------------------------------------------------
// The banner (C7)

export type BannerWords =
  | { key: 'trialEnding' | 'paidEnding'; count: number; date: string }
  | { key: 'pastDue'; date: string; readOnlyDate: string }
  | { key: 'readOnly'; date: string };

export interface BannerOf {
  tone: PlanBannerTone;
  words: BannerWords;
  // The link's words with core.billing.manage: choosing a plan in the trial, paying otherwise
  action: 'choosePlan' | 'pay';
}

// planNotice() → what the banner shows. Pure, so its tones are tested without a page: brand while
// the days run, warn from 3 days and after the end (the workspace still works), crit once read only
export function bannerOf(notice: PlanNotice): BannerOf {
  switch (notice.kind) {
    case 'ending':
      return {
        tone: notice.soon ? 'warn' : 'brand',
        words: {
          key: notice.periodKind === 'trial' ? 'trialEnding' : 'paidEnding',
          count: notice.daysLeft,
          date: notice.endsAt,
        },
        action: notice.periodKind === 'trial' ? 'choosePlan' : 'pay',
      };
    case 'past_due':
      return {
        tone: 'warn',
        words: { key: 'pastDue', date: notice.endedAt, readOnlyDate: notice.readOnlyAt },
        action: 'pay',
      };
    case 'read_only':
      return { tone: 'crit', words: { key: 'readOnly', date: notice.since }, action: 'pay' };
  }
}

export function planBanner(view: PlanView | null): BannerOf | null {
  if (view === null) return null;
  const notice = planNotice(view.plan, view.now);
  return notice === null ? null : bannerOf(notice);
}

// ---------------------------------------------------------------------------------------------
// Dates

// An instant from the plan (the trial ends at the minute the workspace was made, 14 days later) as
// the day it falls on in the workspace's time zone, for format.date(). format.date() formats in the
// browser's own zone, so the day is built at the browser's local midnight: the same day comes out,
// whatever zone the browser is in
export function planDay(iso: string, timeZone: string): Date {
  return new Date(`${todayIn(timeZone, new Date(iso))}T00:00:00`);
}

// ---------------------------------------------------------------------------------------------
// Money

// A plan's price shows its paisa only when it has some (৳1,500, but ৳733.87 for the days left of a
// month), like the shop's prices: whole taka would hide why a total is ৳1 off, and ".00" on every
// price is noise. The answer keeps 4 decimals; a payment is in paisa, so only the first two count
export function moneyDecimals(amount: string): number {
  const paisa = amount.split('.')[1] ?? '';
  return /[1-9]/.test(paisa.slice(0, 2)) ? 2 : 0;
}
