import { z } from 'zod';

import { defineRoute } from './http.js';
import {
  localizedTextSchema,
  PLAN_FEATURE_KEYS,
  type PlanEntitlement,
  type PlanFlagKey,
  type PlanLimitKey,
  type PlanProductType,
} from './plans.js';

// Step 24: what a workspace has bought, until when, and what that lets it do.
//
// A workspace has one subscription row. It keeps a copy of what its plan gave when it was bought
// (decision 3), never a pointer to the draft or to a release: publishing a new release never takes
// a feature from a workspace that paid for it. The status is never stored: it is worked out from
// the subscription's dates every time it is read (decision 6), so a worker that runs late or not at
// all can never leave a workspace open too long or closed too early.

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
// What a workspace may do (decision 3)
//
// The subscription keeps the plan's rows (PlanEntitlement, plans.ts) as they were when it was
// bought, and (24b) one more set of rows per add-on or module. These rows are combined into one
// answer: which flags are on, and each limit.

// Everything on, no limit: the trial, and every workspace that existed before step 24 (decision 13)
export const TRIAL_ENTITLEMENTS: readonly PlanEntitlement[] = PLAN_FEATURE_KEYS.map((key) => ({
  key,
  limit: null,
}));

// On the wire the keys are plain strings, like me.permissions: a newer server's new key must not
// break an older app's parse (an installed app updates late). hasFeature() and limitOf() take
// only the keys this code knows, so every caller is still typed
export const workspaceEntitlementsSchema = z.object({
  // The flags that are on
  features: z.array(z.string()),
  // Every limit: a number, or null for no limit
  limits: z.record(z.string(), z.number().int().min(0).nullable()),
});
export type WorkspaceEntitlements = z.infer<typeof workspaceEntitlementsSchema>;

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

// One bought thing: the plan (always one), or an add-on or module with how many of it
export interface EntitlementSource {
  type: PlanProductType;
  quantity: number;
  entitlements: readonly PlanEntitlement[];
}

// The rules of plans.ts, in one place:
// - a flag is on when any source has its row
// - a limit starts at the plan's number (no row on the plan = 0; null = no limit), and each add-on
//   or module adds its number times its quantity; null anywhere = no limit
// - more than one plan is a bug in the caller, never something to guess about
export function combineEntitlements(sources: readonly EntitlementSource[]): WorkspaceEntitlements {
  const plans = sources.filter((source) => source.type === 'plan');
  if (plans.length > 1) throw new Error(`A subscription has one plan, not ${String(plans.length)}`);

  const features = new Set<string>();
  const limits: Record<string, number | null> = {};
  // The plan first, so its number is the start and the add-ons add to it
  const ordered = [...plans, ...sources.filter((source) => source.type !== 'plan')];
  for (const source of ordered) {
    for (const row of source.entitlements) {
      if (row.key.startsWith('feature.')) {
        features.add(row.key);
        continue;
      }
      // undefined = nothing gave this limit yet. Not `?? 0`: that would turn the plan's null (no
      // limit) into 0, and an add-on would then make an unlimited plan a limited one
      const current = limits[row.key];
      if (source.type === 'plan') {
        limits[row.key] = row.limit;
      } else if (current === null || row.limit === null) {
        limits[row.key] = null;
      } else {
        limits[row.key] = (current ?? 0) + row.limit * source.quantity;
      }
    }
  }
  // Every known limit named, 0 when nothing gave it, so the answer reads the same on every client
  for (const key of PLAN_FEATURE_KEYS) {
    if (key.startsWith('limit.') && !(key in limits)) limits[key] = 0;
  }
  // In PLAN_FEATURE_KEYS order, so two answers for the same rows are the same JSON
  return {
    features: PLAN_FEATURE_KEYS.filter((key) => features.has(key)),
    limits,
  };
}

// ---------------------------------------------------------------------------------------------
// The answers

// What every member's app reads (no permission): the banner, the locked pages, and the limits
export const workspacePlanSchema = z.object({
  status: z.enum(SUBSCRIPTION_STATUSES),
  periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
  // The plan bought; null in the trial
  plan: z.object({ code: z.string(), name: localizedTextSchema }).nullable(),
  accessEndsAt: z.iso.datetime().nullable(),
  graceEndsAt: z.iso.datetime().nullable(),
  // The plan the website's button named at sign-up (?plan=growth), or null. It only chooses which
  // plan the Plan and billing page shows first; it gives nothing (decision 7)
  chosenPlanCode: z.string().nullable(),
  entitlements: workspaceEntitlementsSchema,
  // The server's clock when it answered, so the app can work the status out again later from the
  // dates without trusting the device's clock alone
  serverTime: z.iso.datetime(),
});
export type WorkspacePlan = z.infer<typeof workspacePlanSchema>;

// How much of each limit is used. invoices_per_month counts this month in the workspace's time zone
export const billingUsageItemSchema = z.object({
  key: z.string(),
  used: z.number().int().min(0),
  limit: z.number().int().min(0).nullable(),
});
export const billingUsageSchema = z.object({
  items: z.array(billingUsageItemSchema),
  // The month invoices_per_month counts, "2026-12"
  invoiceMonth: z.string().regex(/^\d{4}-\d{2}$/),
});
export type BillingUsage = z.infer<typeof billingUsageSchema>;

export const billingRoutes = {
  plan: defineRoute({
    method: 'GET',
    path: '/billing/plan',
    summary: "The workspace's plan, what it gives, and until when",
    auth: 'bearer',
    status: 200,
    response: workspacePlanSchema,
  }),
  usage: defineRoute({
    method: 'GET',
    path: '/billing/usage',
    summary: 'How much of each plan limit the workspace uses',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    response: billingUsageSchema,
  }),
};
