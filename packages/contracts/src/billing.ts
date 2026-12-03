import { z } from 'zod';

import { SUBSCRIPTION_PERIOD_KINDS, SUBSCRIPTION_STATUSES } from './billing-status.js';
import { defineRoute } from './http.js';
import {
  localizedTextSchema,
  PLAN_FEATURE_KEYS,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanProductType,
} from './plans.js';

// Step 24: what a workspace has bought, until when, and what that lets it do.
//
// A workspace has one subscription row. It keeps a copy of what its plan gave when it was bought
// (decision 3), never a pointer to the draft or to a release: publishing a new release never takes
// a feature from a workspace that paid for it. The status is never stored: it is worked out from
// the subscription's dates every time it is read (decision 6), so a worker that runs late or not at
// all can never leave a workspace open too long or closed too early.
//
// Step 24c: the days, the status and the rules that need no schema are in billing-status.ts, so
// the app's first page load can use them without this file's schemas.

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
// break an older app's parse (an installed app updates late). hasFeature() and limitOf()
// (billing-status.ts) take only the keys this code knows, so every caller is still typed
export const workspaceEntitlementsSchema = z.object({
  // The flags that are on
  features: z.array(z.string()),
  // Every limit: a number, or null for no limit
  limits: z.record(z.string(), z.number().int().min(0).nullable()),
});
export type WorkspaceEntitlements = z.infer<typeof workspaceEntitlementsSchema>;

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
  // Step 24c: by the month or by the year; null in the trial and on a free plan, which have no
  // paid period. The Plan and billing page starts its Month / Year choice here
  interval: z.enum(PLAN_INTERVALS).nullable(),
  accessEndsAt: z.iso.datetime().nullable(),
  graceEndsAt: z.iso.datetime().nullable(),
  // The plan the website's button named at sign-up (?plan=growth), or null. It only chooses which
  // plan the Plan and billing page shows first; it gives nothing (decision 7)
  chosenPlanCode: z.string().nullable(),
  entitlements: workspaceEntitlementsSchema,
  // Step 24c (decision C8): a paid period waiting to start when these days end (24b's
  // next_payment_id). Every member's app reads it, because the banner must not ask anyone to pay
  // for days that are paid already. Only what the banner and the page say: the plan, the interval
  // and when it starts
  nextPeriod: z
    .object({
      plan: z.object({ code: z.string(), name: localizedTextSchema }),
      interval: z.enum(PLAN_INTERVALS),
      startsAt: z.iso.datetime(),
    })
    .nullable(),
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
