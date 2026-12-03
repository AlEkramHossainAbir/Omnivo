// Only type imports: this file must stay free of zod, so it costs the app's first load nothing
import type { WorkspaceEntitlements } from './billing.js';
import type { PlanFlagKey, PlanLimitKey } from './plans.js';

// Step 24c: the plan's rules that need no schema, moved out of billing.ts. The app's shell is in
// the first page load (its budget is 260 KB gz, and it was at 257.2 KB after 24b), and it needs
// these on every page: the menu's locks (hasFeature), the banner (planNotice) and the status of
// the copy the device keeps (subscriptionStatus). billing.ts builds its schemas with top-level zod
// calls, which the bundler can never drop (24a.5 found the same with plans.ts), so importing even
// one function from it would pull every billing schema and plans.ts into the first load. The API
// and the worker read them all through the package's index, as before.

// ---------------------------------------------------------------------------------------------
// The days (system-design §13.1, §13.2)

// A new workspace tries everything for 14 days, with no card (decision 7)
export const TRIAL_DAYS = 14;
// After the paid days (or the trial) end, the workspace keeps working for 7 more days with a
// warning; then it is read only. Nothing is ever deleted for not paying
export const GRACE_DAYS = 7;

// ---------------------------------------------------------------------------------------------
// The period a workspace is in
//
// - trial: the first 14 days. No plan; everything is on (TRIAL_ENTITLEMENTS)
// - paid: days paid for (step 24b). Ends on access_ends_at
// - free: a plan with a ৳0 price. Never ends, so it has no grace either
export const SUBSCRIPTION_PERIOD_KINDS = ['trial', 'paid', 'free'] as const;
export type SubscriptionPeriodKind = (typeof SUBSCRIPTION_PERIOD_KINDS)[number];

// What the workspace may do now, worked out from the dates:
// - trialing / active: everything its entitlements give
// - past_due: the same, with a warning, until the grace ends
// - read_only: it can read, export and pay; every other write is refused (workspace_read_only)
export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'read_only'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

// A Date from the database, or an ISO string from the wire (the app works the status out on the
// device too, from the copy it keeps)
type Instant = Date | string;

function msOf(value: Instant): number {
  return typeof value === 'string' ? Date.parse(value) : value.getTime();
}

export interface SubscriptionDates {
  periodKind: SubscriptionPeriodKind;
  // null = never ends (a free plan)
  accessEndsAt: Instant | null;
  // null exactly when accessEndsAt is null (a database check keeps them together)
  graceEndsAt: Instant | null;
}

// The one place the status comes from: the API's guard, the answer to the app, the worker's
// emails and (step 24c) the app's offline copy all call this, so they can never disagree
export function subscriptionStatus(dates: SubscriptionDates, now: Instant): SubscriptionStatus {
  const at = msOf(now);
  if (dates.accessEndsAt === null || at < msOf(dates.accessEndsAt)) {
    return dates.periodKind === 'trial' ? 'trialing' : 'active';
  }
  if (dates.graceEndsAt !== null && at < msOf(dates.graceEndsAt)) return 'past_due';
  return 'read_only';
}

// ---------------------------------------------------------------------------------------------
// What a workspace may do (the rows are combined in billing.ts, combineEntitlements)

export function hasFeature(entitlements: WorkspaceEntitlements, key: PlanFlagKey): boolean {
  return entitlements.features.includes(key);
}

// A limit the answer does not name is 0: the plan does not include it. Never "no limit": a key
// left out by a mistake must close a door, not open it
export function limitOf(entitlements: WorkspaceEntitlements, key: PlanLimitKey): number | null {
  const value = entitlements.limits[key];
  return value === undefined ? 0 : value;
}

// May `adding` more be made when `used` already exist? null = no limit. Used by the API inside the
// transaction that makes the row, and by the app only to show the "5 of 5 users" line early
export function withinLimit(limit: number | null, used: number, adding = 1): boolean {
  return limit === null || used + adding <= limit;
}

// ---------------------------------------------------------------------------------------------
// The banner (24c decision C7)
//
// The app shows a line over every page only when someone has something to do about the plan:
// - ending: the trial or the paid days end within PLAN_NOTICE_DAYS and nothing is paid after them.
//   The 24d reminder emails go 7, 3 and 1 days before, so the banner starts with the first email
//   and turns warn with the second (soon)
// - past_due: the days ended; the workspace still works until the grace ends
// - read_only: the grace ended
// A free plan never ends, and paid days with the next period already paid end into that period
// (the payment moved the dates at once, 24b decision 52), so neither has a banner.

export const PLAN_NOTICE_DAYS = 7;
export const PLAN_NOTICE_SOON_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

export type PlanNotice =
  | {
      kind: 'ending';
      periodKind: 'trial' | 'paid';
      endsAt: string;
      // Whole days, rounded up: 30 hours left is "2 days left", 5 hours "1 day left". Never 0
      // while the days run, so the banner never says "0 days left" on the last day
      daysLeft: number;
      soon: boolean;
    }
  | { kind: 'past_due'; endedAt: string; readOnlyAt: string }
  | { kind: 'read_only'; since: string };

export interface PlanNoticeInput {
  periodKind: SubscriptionPeriodKind;
  // ISO strings, as GET /billing/plan and the device's copy hold them
  accessEndsAt: string | null;
  graceEndsAt: string | null;
  // The paid period waiting to start when these days end (24c decision C8), or null
  nextPeriod: { startsAt: string } | null;
}

// `now` is the server's time as the app knows it (the device's clock corrected by the answer's
// serverTime), never the device's clock alone: a wrong clock must not hide the banner
export function planNotice(plan: PlanNoticeInput, now: Instant): PlanNotice | null {
  const status = subscriptionStatus(plan, now);
  if (status === 'read_only') {
    // graceEndsAt is null only on a plan that never ends, which is never read only; the database
    // keeps the two dates together. The check is for the type, and falls back to the access end
    return { kind: 'read_only', since: plan.graceEndsAt ?? plan.accessEndsAt ?? '' };
  }
  if (status === 'past_due' && plan.accessEndsAt !== null && plan.graceEndsAt !== null) {
    return { kind: 'past_due', endedAt: plan.accessEndsAt, readOnlyAt: plan.graceEndsAt };
  }
  if (plan.accessEndsAt === null || plan.nextPeriod !== null) return null;
  if (plan.periodKind === 'free') return null;
  const daysLeft = Math.ceil((msOf(plan.accessEndsAt) - msOf(now)) / DAY_MS);
  if (daysLeft > PLAN_NOTICE_DAYS) return null;
  return {
    kind: 'ending',
    periodKind: plan.periodKind,
    endsAt: plan.accessEndsAt,
    daysLeft,
    soon: daysLeft <= PLAN_NOTICE_SOON_DAYS,
  };
}
