# Step 24a: Billing, part 1 — what a plan lets a workspace do, the trial, and read only

> The implementation guide for "Phase 8 → Step 24", the first part, of [build-plan.bn.md](build-plan.bn.md).
> Step 24 has four parts:
>
> - **24a (this guide):** each workspace's subscription and what it gives (`can()` and `limit()`), the routes a
>   plan flag closes, the limits, the 14-day trial at sign-up, and read only after the grace days. In the
>   database and the API, with tests.
> - **24b:** paying: Omnivo's own SSLCommerz page, the gateway's notice handled once, the receipt, changing the plan,
>   add-ons, and the platform's coupons at checkout.
> - **24c:** the app's screens: Plan and billing, the trial and read-only banners, the locked pages, and the plan in
>   the device's copy.
> - **24d:** the Admin console's Workspaces, Payments and Coupons pages, a bank transfer typed by Finance, a longer
>   trial or grace, and the reminder emails.

> Every file in this guide was placed in a separate copy of the repo (on top of commit `bb94437`, "pricing api
> ready", which is 23c) and checked on 2026-12-01: `pnpm dedupe --check`, `pnpm build`, `pnpm format`, the three ESLint
> runs, `pnpm typecheck`, `pnpm test` (1,885, of them 758 in `packages/contracts`, 307 in `apps/api`, 281 in
> `apps/app`, 274 in `apps/shop`, 119 in `packages/sync`, 44 in `packages/auth`, 30 in `apps/admin`, 29 in
> `apps/website`, 22 in `packages/ui` and 21 in `packages/i18n`), `pnpm test:integration` on Testcontainers (1,026 in
> 59 files), `pnpm test:tenant-leak` (214 in 30 files), `pnpm boundaries`, `pnpm test:openapi`, `pnpm
> test:bundle-size` (first load 256.7 KB gz of 260), the app's Playwright suite on a computer and on a phone (508
> passed and 3 skipped on purpose on the first run; the 5 that failed on a busy machine are not 24a's and passed when
> run again, part 5), the PWA tests (4), the shop's Playwright suite (50 passed, 2 skipped), the Admin console's (44)
> and the website's (30 passed, 2 skipped). Not run: a real deploy. 24a has no screen, so "Try it" (part 5) checks it
> with `curl` and `psql`.

## Goal

💳 **A plan that means something.** Since step 23 the Omnivo team sets what each plan gives (POS or not, how many
users, how many branches), and the website shows it. But nothing checks it: every workspace can do everything, for
ever, for free. After step 24 a workspace starts with a 14-day trial of everything, then pays for a plan (or moves to
the Free plan), and the API keeps it inside what that plan gives. A workspace that stops paying keeps working for 7
more days, then becomes read only. Its data is never deleted for not paying.

24a builds the rules: the subscription, the checks, the trial and read only. There is no way to pay yet (24b) and no
screen for it yet (24c); the tests set the dates themselves.

## Decisions

These were agreed before the code was written (2026-12-01):

1. Four guides: 24a (rules), 24b (paying), 24c (the app's screens), 24d (the Admin console and the reminder emails).
2. Prepaid periods, by the month or the year. No card is kept and nothing is charged by itself: Bangladesh's
   gateways rarely keep a card, and SSLCommerz's page already offers bKash, Nagad and cards. Stripe (USD), a direct
   bKash or Nagad link and storage metering come later.
3. A subscription keeps a copy of what its plan gave when it was bought, never a pointer to a release. A new release
   never takes a feature from a workspace that paid for it.
4. The subscription tables belong to the workspace (RLS), but the app's database role may only read them. Only the
   platform's role writes them, so a bug in a workspace's own code can never give it a bigger plan.
5. Gating comes from the contracts, like permissions: a list of the routes each plan flag closes, read by one global
   guard. Limits are checked inside the transaction that makes the row, under a lock, so two requests at once can't
   pass a limit together.
6. The status is worked out from the dates every time; it is never a stored column. A worker that runs late can
   never leave a workspace open too long or closed too early.
7. The trial is 14 days of everything, with no card. The website's `?plan=` only chooses which plan Plan and billing
   shows first. When the trial ends, a workspace moves to the Free plan if the newest release has one; otherwise it
   gets the 7 grace days, then read only.
8. Read only refuses every write except the ones that must still work: reading, exporting, paying, taking a person
   or a device out. A shop stops taking new orders, but its couriers' news and payments keep arriving. Nothing is
   ever deleted.
9. A bigger plan starts at once, and the unused days of the old one become money off. A smaller plan starts when
   the paid days end. Over a limit after that, nothing is archived or deleted; only new rows are refused.
10. Staff: Support and Finance see the workspaces' plans (never their data), Finance types a bank transfer, Catalog
    Managers make coupons (24d).
11. Platform coupons: percent or taka off, for some days, a number of uses, some plans; on the first payment only,
    or the first few months.
12. Reminders by email and the bell: 7, 3 and 1 days before the end, then on grace days 1, 4 and 7 (24d).
13. Every workspace that exists before step 24 gets a 30-day trial of everything, from the day the migration runs.
14. A page of a feature the plan does not have stays in the menu, with an empty state that says so (24c).

And three answers about Omnivo itself:

- Omnivo has no BIN yet, so its receipt is a payment receipt with no VAT line.
- Omnivo has no SSLCommerz account yet. 24b is built on the fake gateway and SSLCommerz's sandbox; going live is a
  later step on the server.
- Finance may type a payment that came by bank transfer (24d).

My own decisions while writing the code are numbered from 15 and named where they apply.

<!-- PART 24a.1 -->

## Part 1: The contracts

Everything starts in `packages/contracts`. This part splits the plan's keys into flags and limits, adds the
billing file (the dates, the status, how the rows of a plan become one answer), adds the gating file (which routes a
flag closes, which writes still run while read only), a new permission, three error codes, and the plan the
website's button names at sign-up.

### Flags and limits as their own lists

```diff
@@ -4,6 +4,7 @@ import { errorCode } from './errors.js';
 import { optionalText, versionSchema } from './fields.js';
 import { defineRoute } from './http.js';
 import { pageOf, pageQuerySchema } from './pagination.js';
+import { planCodeSchema } from './plan-code.js';
 
 // Step 23: what Omnivo sells — its plans, modules and add-ons, their prices and what each one
 // gives a workspace. The Admin console edits them as a draft; "Publish" makes the draft a release
@@ -47,19 +48,32 @@ export const MAX_PLAN_PRODUCTS = 100;
 // - limit: how many. A row with a number = that many; null = no limit. On a plan the number is the
 //   whole limit; on an add-on or a module it is how many it adds to the plan's
 //
-// Nothing here is checked yet in step 23: gating starts in step 24. Branches have only a limit (one
-// branch = no multi-branch), so there are never two ways to say the same thing.
-export const PLAN_FEATURE_KEYS = [
+// Step 24 checks them (billing.ts and gating.ts): a workspace's subscription keeps a copy of its
+// plan's rows, never a pointer to the draft or a release. Branches have only a limit (one branch =
+// no multi-branch), so there are never two ways to say the same thing.
+// Step 24: the two kinds as their own lists, so can() takes only a flag and limit() only a limit
+// (a type error, not a wrong answer, when someone asks limit('feature.pos')). The prefix says the
+// kind too, and a spec keeps the prefix, the list and PLAN_FEATURE_KIND in step
+export const PLAN_FLAG_KEYS = [
   'feature.purchase',
   'feature.pos',
   'feature.approvals',
   'feature.storefront',
   'feature.scheduled_reports',
+] as const;
+export type PlanFlagKey = (typeof PLAN_FLAG_KEYS)[number];
+
+export const PLAN_LIMIT_KEYS = [
   'limit.users',
   'limit.branches',
   'limit.pos_registers',
   'limit.invoices_per_month',
 ] as const;
+export type PlanLimitKey = (typeof PLAN_LIMIT_KEYS)[number];
+
+// The same nine keys in the same order as before step 24: the console's rows and every release's
+// snapshot list them in this order
+export const PLAN_FEATURE_KEYS = [...PLAN_FLAG_KEYS, ...PLAN_LIMIT_KEYS] as const;
 export type PlanFeatureKey = (typeof PLAN_FEATURE_KEYS)[number];
 
 export const PLAN_FEATURE_KINDS = ['flag', 'limit'] as const;
@@ -111,14 +125,8 @@ export const PLAN_BADGE_MAX = 24;
 // The lines on a pricing card. Twelve is already a long card; more means the card is a table
 export const MAX_PLAN_BULLETS = 12;
 
-// The code names the product in links and, from step 24, on every subscription (growth,
-// payroll_addon). Lower case, digits and underscores, starting with a letter, so it is safe in a
-// URL and in a log line
-export const planCodeSchema = z
-  .string()
-  .trim()
-  .toLowerCase()
-  .regex(/^[a-z][a-z0-9_]{1,39}$/, errorCode('plan_code_format'));
+// The code's format lives in plan-code.ts, so the sign-up form can use it without this file
+export { planCodeSchema };
 
 // ---------------------------------------------------------------------------------------------
 // Prices
```

Step 23 had one list of nine keys. Step 24 needs two kinds of question: "may it?" for a flag and "how many?" for a
limit. With one list, `limitOf(entitlements, 'feature.pos')` would type-check and quietly answer 0. With
`PLAN_FLAG_KEYS` and `PLAN_LIMIT_KEYS`, a function can take only one kind, so asking the wrong question is a type
error.

`PLAN_FEATURE_KEYS` is now the two lists joined, `as const`, so its type is still the exact nine keys and its order
is the same as before. That order matters: the console's rows and every release's snapshot list the keys in it, and
`combineEntitlements()` (below) answers in it.

The comment that said "nothing here is checked yet" is now wrong, so it says where the checks are.

`planCodeSchema` moves out of this file into `plan-code.ts` (see "The plan at sign-up" below), and this file imports
it and exports it again, so every place that imported it from here still works.

### The billing file

```ts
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
```

**The days.** `TRIAL_DAYS` and `GRACE_DAYS` are the numbers of system-design §13.2. They live in the contracts
because the API (the trial's end, the grace's end) and the app (24c, "3 days left") must count the same days.

**The period kinds.** `trial`, `paid` and `free`. A free plan never ends, so it has no end date and no grace; the
database (part 2) keeps "no end" and "no grace" together.

**`subscriptionStatus()`.** This is decision 6. The status (`trialing`, `active`, `past_due`, `read_only`) is never
written to a column: it is worked out from `accessEndsAt` and `graceEndsAt` and the time now. If it were a column,
a worker would have to change it at midnight, and a worker that ran late (a deploy, a crash) would leave a workspace
open after its grace, or closed after it paid. Worked out on every read, it can't be wrong.

The comparisons are `at < end`: at the end instant itself the period is over. Both the trial's end and the grace's
start are that same instant, so there is no moment where a workspace is in neither.

It takes a `Date` (from the database) or an ISO string (from the wire), because the app works the status out too,
from the copy it keeps on the device (24c), and both sides must call the same function so they can never disagree.

**`TRIAL_ENTITLEMENTS`.** Every key with `limit: null`: everything on, no limit. It is in the same row shape as a
plan's entitlements (`PlanEntitlement`), because the subscription keeps rows of that shape (decision 3). The trial
and every workspace that existed before step 24 (decision 13) keep these rows.

**`workspaceEntitlementsSchema`.** The keys on the wire are plain strings, not `z.enum(...)`. An installed app
updates later than the server; if the server added a tenth key, an older app with `z.enum` would fail to read the
whole answer and lose every locked page. `me.permissions` is a `z.string()` for the same reason. The typed helpers
below take only the keys this code knows, so callers are still checked by TypeScript.

**`limitOf()`.** A limit the answer does not name is 0. This is on purpose: a key left out by a mistake must close a
door, not open it. "No limit" is only ever an explicit `null`.

**`withinLimit()`.** `used + adding <= limit`. The API calls it inside the transaction that makes the row (part 3),
after counting under a lock; the app (24c) calls it only to show "5 of 5 users" early. `adding` is there for
actions that make more than one row.

**`combineEntitlements()`.** The rules of plans.ts in one place:

- a flag is on when any bought thing has its row (a module can turn on a feature);
- a limit starts at the plan's number; each add-on adds its number times how many were bought; `null` anywhere is
  no limit;
- the plan is read first, whatever order the rows came in, so "5 users + 2 × 5 more" is 15 even when the add-on
  row came first;
- two plans throw: a subscription has exactly one, and guessing which one counts would hide a bug.

Note the comment on `current`: the first version of this function used `limits[row.key] ?? 0`. That turns a plan's
`null` (no limit) into 0, and an add-on would then make an unlimited plan limited. The spec checks this case.

Every known limit is put in the answer, as 0 when nothing gave it, and the flags are listed in `PLAN_FEATURE_KEYS`
order. Two answers for the same rows are then the same JSON, which keeps the app's offline copy (24c) from changing
when nothing changed.

**The answers.** `workspacePlanSchema` is what every member's app reads: the banner and the locked pages need it,
so its route has no permission. `plan` is `null` in the trial (there is no plan yet). `chosenPlanCode` is the plan
the website's button named; it gives nothing (decision 7). `serverTime` lets the app work the status out again
later without trusting only the device's clock.

`billingUsageSchema` is how much of each limit is used; only someone with `core.billing.manage` reads it, because
counting is a few queries and only the owner acts on it. `invoiceMonth` names the month that
`limit.invoices_per_month` counts, in the workspace's time zone, so "12 of 50 this month" says which month.

### Which routes a flag closes, and which writes run while read only

```ts
import { approvalRuleRoutes } from './approvals.js';
import { authRoutes } from './auth.js';
import { deviceRoutes } from './devices.js';
import { documentOutputRoutes } from './document-output.js';
import type { RouteDef } from './http.js';
import { invitationRoutes } from './invitations.js';
import { memberRoutes } from './members.js';
import { notificationRoutes } from './notifications.js';
import { PLAN_FLAG_KEYS, type PlanFlagKey } from './plans.js';
import { posRoutes } from './pos.js';
import { posShiftRoutes } from './pos-shifts.js';
import { meRoutes } from './preferences.js';
import { purchaseAccountRoutes } from './purchase-accounts.js';
import { purchaseOrderRoutes } from './purchase-orders.js';
import { reportScheduleRoutes } from './report-schedules.js';
import { reportExportRoutes } from './reports.js';
import { requisitionRoutes } from './requisitions.js';
import { shippingRoutes } from './shipping.js';
import { storefrontRoutes } from './storefront-admin.js';
import { storefrontAppearanceRoutes } from './storefront-appearance.js';
import { storefrontCouponRoutes } from './storefront-coupons.js';
import { storefrontPaymentRoutes } from './storefront-payments.js';
import { supplierGroupRoutes, supplierRoutes } from './suppliers.js';
import { syncRoutes } from './sync.js';

// Step 24: which routes a plan flag closes, and which writes still run while a workspace is read
// only. Both are read by the API's EntitlementGuard and written into the OpenAPI file, like a
// route's permission. They are lists of the route objects themselves, not of names, so a renamed
// or deleted route is a type error here, never a rule that quietly stops matching.

// A flag closes only the routes that START new work of its feature: a new supplier, a new purchase
// order, a new register, a new listing, a new schedule. It never closes reading, and never the
// routes that FINISH what was started (receive the goods of an ordered PO, pay a bill that is owed,
// close a shift, move a shop order on, approve a round that is waiting). A workspace that loses a
// feature (a downgrade, a trial that ended on the Free plan) must still be able to put its books
// and its stock right; closing those would strand money or goods half way (decision 5).
//
// The POS's sales, shifts and returns come through /sync/push and are never refused for the plan,
// like they are never refused for a permission: the money is in the drawer already. Step 24c's app
// stops a device from starting them when the flag is off.
export const PLAN_GATED_ROUTES = {
  'feature.purchase': [
    supplierRoutes.create,
    supplierRoutes.fromCustomer,
    supplierGroupRoutes.create,
    requisitionRoutes.create,
    purchaseOrderRoutes.create,
    purchaseAccountRoutes.update,
  ],
  'feature.pos': [
    posRoutes.createRegister,
    posRoutes.restoreRegister,
    // A device takes a register to start selling at it; giving it back stays open
    posRoutes.claimRegister,
    posShiftRoutes.createCashReason,
    posShiftRoutes.restoreCashReason,
  ],
  // Only the levels. Approve and reject stay open, so a round that waits is never stuck, and with
  // the flag off a submitted document needs no approval (the API treats it as no levels)
  'feature.approvals': [approvalRuleRoutes.update],
  'feature.storefront': [
    storefrontRoutes.createSettings,
    storefrontRoutes.launch,
    storefrontRoutes.createCategory,
    storefrontRoutes.createListing,
    storefrontRoutes.publishListing,
    storefrontAppearanceRoutes.createBanner,
    storefrontAppearanceRoutes.createCollection,
    storefrontCouponRoutes.createCoupon,
    storefrontCouponRoutes.restoreCoupon,
    storefrontPaymentRoutes.createPaymentGateway,
    shippingRoutes.createCourier,
    shippingRoutes.restoreCourier,
  ],
  // The worker also stops sending the schedules while the flag is off (they stay, paused in effect)
  'feature.scheduled_reports': [reportScheduleRoutes.create, reportScheduleRoutes.resume],
} as const satisfies Record<PlanFlagKey, readonly RouteDef[]>;

// The writes a read-only workspace may still make (decision 8). Every other write of a 'bearer'
// route is refused with workspace_read_only; reads (GET) always run. Each one is here for a reason:
// - switching to another workspace, the person's own language and theme, the bell
// - an export and a document's PDF: a workspace that does not pay still owns its data and must be
//   able to take it away (system-design §4.7)
// - taking a person or a device out: the owner of a closed workspace must still be able to stop
//   someone who left, or a lost phone, from reading the books
// - the sync push: it decides per command (the POS's commands are always taken, the rest wait)
// - 24b adds the routes that pay, so a read-only workspace can open itself again
export const READ_ONLY_ALLOWED_ROUTES: readonly RouteDef[] = [
  authRoutes.switchTenant,
  meRoutes.updatePreferences,
  notificationRoutes.markRead,
  notificationRoutes.markAllRead,
  reportExportRoutes.create,
  documentOutputRoutes.file,
  documentOutputRoutes.revokeShare,
  memberRoutes.remove,
  invitationRoutes.revoke,
  deviceRoutes.revoke,
  syncRoutes.registerDevice,
  syncRoutes.push,
];

// The flag a route needs, by the route object the API's @Endpoint holds
const FEATURE_OF = new Map<RouteDef, PlanFlagKey>();
for (const key of PLAN_FLAG_KEYS) {
  for (const route of PLAN_GATED_ROUTES[key]) FEATURE_OF.set(route, key);
}

export function planFeatureOf(route: RouteDef): PlanFlagKey | undefined {
  return FEATURE_OF.get(route);
}

const READ_ONLY_ALLOWED = new Set<RouteDef>(READ_ONLY_ALLOWED_ROUTES);

export function runsWhenReadOnly(route: RouteDef): boolean {
  return route.method === 'GET' || READ_ONLY_ALLOWED.has(route);
}
```

This file is the plan's version of a route's `permission` (decision 5). It is a list of the route objects
themselves, not of their names: a route renamed or deleted is a type error here, never a rule that quietly stops
matching.

**What a flag closes.** Only the routes that start new work of the feature: a new supplier, a new purchase order, a
new register, a new shop listing, a new schedule. It never closes reading, and never a route that finishes work
that was started: receiving the goods of an ordered PO, paying a bill that is owed, closing a shift, moving a shop
order on, approving a round that waits. A workspace that loses a feature (a smaller plan, a trial that ended on the
Free plan) must still be able to put its books and its stock right. If paying a supplier's bill were closed, the
money owed would stay in the books for ever.

So the purchase flag closes only the starting points: a supplier, a supplier group, a requisition, a purchase order,
and the purchase accounts' setting. A goods receipt is made only from a purchase order (step 17b), and a bill from a
goods receipt or for an expense, so they finish work.

**POS.** The flag closes the setup (a register, taking a register, the cash reasons). The sales, the shifts and the
returns come through `/sync/push`, and the API never refuses them for the plan, for the same reason it never refuses
them for a permission: the customer has paid and the money is in the drawer. The app (24c) stops a device from
starting a shift when the flag is off.

**Approvals.** Only the levels' setting is closed. Approve and reject stay open, so a round that waits is never
stuck. Part 3 makes a submitted document need no approval while the flag is off; otherwise a document would wait for
ever for a round nobody may set up.

**Storefront.** The setup, new categories, listings, banners, collections, coupons, the payment gateway and new
courier accounts. Moving the shop's orders on, their deliveries and the couriers' payouts stay open: those are
orders a shopper already paid for or waits for. Part 3 also stops the shop's checkout (decision 8).

**Scheduled reports.** A new schedule and resuming one. The worker also stops sending them while the flag is off
(part 3); the schedules stay, so they come back when the flag does.

`as const satisfies Record<PlanFlagKey, readonly RouteDef[]>` makes TypeScript check that every flag has a list, so
a sixth flag added to plans.ts is a type error here until someone decides what it closes.

**What runs while read only.** Every write of a member's route is refused, except this short list, each with its
reason in the comment: switching workspace, the person's own preferences and the bell; an export and a document's
PDF (a workspace that does not pay still owns its data, system-design §4.7); taking a person, an invitation, a share
link or a device out (the owner of a closed workspace must still be able to stop someone who left, or a lost phone);
registering a device and the sync push (the push decides per command, part 3). 24b adds the routes that pay.

**`planFeatureOf()` and `runsWhenReadOnly()`.** The lists become a `Map` and a `Set` once, when the module loads, so
the API's guard asks in constant time on every request. The map is filled by looping over `PLAN_FLAG_KEYS` and
indexing `PLAN_GATED_ROUTES[key]`, which keeps every type without a cast (`Object.entries` would lose the key's
type). `runsWhenReadOnly()` answers true for every `GET`, so a read is never refused.

### The OpenAPI file says it too

```diff
@@ -1,6 +1,7 @@
 import { z } from 'zod';
 
 import { problemSchema } from './errors.js';
+import { planFeatureOf, runsWhenReadOnly } from './gating.js';
 import type { RouteDef } from './http.js';
 
 type JsonSchema = z.core.JSONSchema.BaseSchema;
@@ -50,6 +51,11 @@ const SECURITY: Readonly<Record<RouteDef['auth'], Record<string, []>[]>> = {
 };
 
 function operation(tag: string, name: string, route: RouteDef) {
+  // Step 24 (gating.ts): the plan flag the route needs, and whether a write still runs while the
+  // workspace is read only. Extensions only: the description keeps the permission's one sentence
+  const feature = planFeatureOf(route);
+  const readOnlyWrite =
+    route.auth === 'bearer' && route.method !== 'GET' && runsWhenReadOnly(route);
   return {
     operationId: `${tag}.${name}`,
     tags: [tag],
@@ -71,6 +77,8 @@ function operation(tag: string, name: string, route: RouteDef) {
     // Step 23b: null = any member of the team (http.ts). Said in words, with no extension: a tool
     // that reads x-staff-permission must not take a missing one for "nobody may"
     ...(route.staffPermission === null && { description: 'Any member of the Omnivo team.' }),
+    ...(feature !== undefined && { 'x-plan-feature': feature }),
+    ...(readOnlyWrite && { 'x-runs-when-read-only': true }),
     parameters: [...parameters(route.params, 'path'), ...parameters(route.query, 'query')],
     ...(route.body && {
       requestBody: {
```

A route's plan flag becomes `x-plan-feature`, and a write that still runs while read only becomes
`x-runs-when-read-only`, next to `x-permission`. They are extensions only; the description keeps its one sentence
about the permission, so the document does not grow a paragraph per route.

### The new permission

```diff
@@ -11,6 +11,10 @@ export const PERMISSION_KEYS = [
   'core.branch.manage',
   'core.audit.read',
   'core.report.schedule',
+  // Step 24: the workspace's plan: how much of each limit is used, and (24b) paying, changing the
+  // plan and the add-ons. No template gets it: the Owner has every permission, and a plan is the
+  // owner's money
+  'core.billing.manage',
   'accounting.account.manage',
   'accounting.journal.read',
   'accounting.journal.create',
@@ -103,6 +107,7 @@ export const PERMISSION_GROUP_OF = {
   'core.branch.manage': 'workspace',
   'core.audit.read': 'workspace',
   'core.report.schedule': 'workspace',
+  'core.billing.manage': 'workspace',
   'accounting.account.manage': 'accounting',
   'accounting.journal.read': 'accounting',
   'accounting.journal.create': 'accounting',
```

```diff
@@ -16,6 +16,8 @@ const DESCRIPTIONS = {
   'core.audit.read': 'View the audit log',
   'core.report.schedule':
     'Send reports by email on a schedule, to members who may read them, and change or stop those emails',
+  'core.billing.manage':
+    "See how much of the plan's limits the workspace uses, and pay for, change and cancel its plan",
   'accounting.account.manage':
     'Add, edit, move, archive and delete accounts in the chart of accounts',
   'accounting.journal.read': 'View journal entries, ledgers and opening balances',
```

`core.billing.manage` reads the usage now, and (24b) pays and changes the plan. No role template gets it: the
Owner has every permission already (step 7), and a plan is the owner's money. An owner can still give it to an
accountant's role by hand. It is in the Workspace group of the role matrix, next to the settings.

The database's description is in `permission-catalog.ts`; `syncPermissions()` writes it into the `permissions`
table on the next migrate, so there is no migration for it.

### The error codes and their words

```diff
@@ -911,6 +911,11 @@ export const ERROR_CODES = [
   'staff_self',
   'staff_last_super_admin',
   'staff_not_found',
+  // Step 24 (gating.ts). The plan has no such flag on (403, params.feature); a limit is used up
+  // (403, params.limit and params.key); the workspace's plan and its grace ended (423)
+  'plan_feature_missing',
+  'plan_limit_reached',
+  'workspace_read_only',
 ] as const;
 
 export type ErrorCode = (typeof ERROR_CODES)[number];
```

```diff
@@ -7423,6 +7423,8 @@ export const en = {
       branch: { manage: 'Add, edit and archive branches' },
       audit: { read: 'See the audit log' },
       report: { schedule: 'Email reports on a schedule' },
+      // Step 24
+      billing: { manage: 'See the plan’s usage, and pay for and change the plan' },
     },
     accounting: {
       account: { manage: 'Add, change, archive and delete accounts' },
@@ -9372,6 +9374,14 @@ export const en = {
     staff_self: 'You can’t change your own staff account here. Ask another super admin.',
     staff_last_super_admin: 'The team needs at least one super admin. Make someone else one first.',
     staff_not_found: 'This person is not on the Omnivo team any more. Reload the list.',
+    // Step 24. params.feature = the flag's key; the app names it with billing.features.<key>
+    plan_feature_missing:
+      'Your plan does not include this. The workspace owner can choose a bigger plan on Plan and billing.',
+    // params.limit = the plan's number, params.key = the limit's key
+    plan_limit_reached:
+      'Your plan allows {{limit}} of these. Archive one, or ask the workspace owner for a bigger plan.',
+    workspace_read_only:
+      'This workspace is read only because its plan has ended. You can still read and export. The owner can pay on Plan and billing to open it again.',
   } satisfies Record<ErrorCode, string>,
   ui: {
     dataTable: {
```

```diff
@@ -6804,6 +6804,8 @@ export const bn: Messages = {
       branch: { manage: 'ব্রাঞ্চ যোগ, বদল আর আর্কাইভ' },
       audit: { read: 'অডিট লগ দেখা' },
       report: { schedule: 'রিপোর্ট নিয়মিত ইমেইলে পাঠানো' },
+      // Step 24
+      billing: { manage: 'Plan-এর ব্যবহার দেখা, plan-এর টাকা দেওয়া আর plan বদলানো' },
     },
     accounting: {
       account: { manage: 'অ্যাকাউন্ট যোগ, বদল, আর্কাইভ আর মোছা' },
@@ -8668,6 +8670,13 @@ export const bn: Messages = {
     staff_self: 'নিজের staff অ্যাকাউন্ট এখান থেকে বদলানো যায় না। আরেকজন super admin-কে বলুন।',
     staff_last_super_admin: 'টিমে অন্তত একজন super admin লাগবে। আগে আরেকজনকে super admin করুন।',
     staff_not_found: 'এই মানুষটা আর Omnivo টিমে নেই। তালিকা রিলোড করুন।',
+    // Step 24
+    plan_feature_missing:
+      'আপনার plan-এ এটা নেই। ওয়ার্কস্পেসের মালিক Plan and billing থেকে বড় plan নিতে পারেন।',
+    plan_limit_reached:
+      'আপনার plan-এ এর {{limit}}টা পর্যন্ত চলে। একটা আর্কাইভ করুন, বা ওয়ার্কস্পেসের মালিককে বড় plan নিতে বলুন।',
+    workspace_read_only:
+      'Plan শেষ হয়ে গেছে, তাই এই ওয়ার্কস্পেস এখন শুধু পড়া যায়। পড়া আর export চলবে। মালিক Plan and billing থেকে টাকা দিলে আবার খুলবে।',
   },
   ui: {
     dataTable: {
```

- `plan_feature_missing` (403): the route is closed by a flag. `params.feature` names the flag, so 24c can say
  which feature.
- `plan_limit_reached` (403): a limit is used up. `params.limit` is the plan's number, which the words show ("Your
  plan allows 5 of these"); `params.key` is for the app.
- `workspace_read_only` (423, "Locked"): the plan and its grace days ended. 423 and not 403, so a client can tell
  "your workspace is closed" from "you may not do this" without reading the code.

Each message says what to do (archive one, ask the owner, pay on Plan and billing), as the copy rules ask, and says
that reading and exporting still work, so nobody thinks their data is gone.

### The plan at sign-up

```ts
import { z } from 'zod';

import { errorCode } from './errors.js';

// The code names the product in links and, from step 24, on every subscription (growth,
// payroll_addon). Lower case, digits and underscores, starting with a letter, so it is safe in a
// URL and in a log line.
//
// Its own file, not plans.ts: the sign-up form (auth.ts) needs it, and the sign-up form is in the
// app's first load. plans.ts builds the console's plan schemas at its top level, and the bundler
// cannot prove those calls are free of side effects, so importing one schema from it brought the
// whole file (about 1.6 KB gzipped) into every first load. plans.ts re-exports it
export const planCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, errorCode('plan_code_format'));
```

```diff
@@ -2,6 +2,7 @@ import { z } from 'zod';
 
 import { errorCode } from './errors.js';
 import { defineRoute } from './http.js';
+import { planCodeSchema } from './plan-code.js';
 import { preferencesSchema } from './preferences.js';
 import { SETUP_STATUSES } from './setup.js';
 
@@ -65,6 +66,12 @@ export const signUpInputSchema = z.object({
   fullName: fullNameSchema,
   email: emailSchema,
   password: newPasswordSchema,
+  // Step 24: the plan the website's button named (/sign-up?plan=growth). It gives nothing: the
+  // trial has everything, and this only chooses the plan Plan and billing shows first. A code that
+  // is not a code becomes undefined (catch): a link someone typed by hand must never stop a sign-up
+  // on a field the form does not even show. From plan-code.ts, not plans.ts: this form is in the
+  // app's first load, and plans.ts would bring every plan schema with it
+  plan: planCodeSchema.optional().catch(undefined),
 });
 export type SignUpInput = z.infer<typeof signUpInputSchema>;
 
```

The website's buttons go to `/sign-up?plan=growth` (step 23c). The sign-up now takes that code. It uses
`planCodeSchema` (lower case, the code's format), `.optional()` because most people come without it, and
`.catch(undefined)`: a code that is not one (a link someone typed by hand) becomes `undefined` instead of an error.
The form does not show this field, so an error on it would stop a sign-up with a message about nothing the person
can see. The code itself gives nothing (decision 7); part 3 keeps it only to choose the plan Plan and billing shows
first.

The code's format gets a file of its own, `plan-code.ts`, and `auth.ts` imports it from there, not from `plans.ts`.
The reason is the app's first load. The sign-up form's schema is in the first chunk every visitor downloads.
`plans.ts` builds the console's plan schemas (`z.object(...)`) at its top level, and the bundler cannot prove that
those calls have no side effects, so it keeps all of them once anything is imported from the file. Importing only
`planCodeSchema` from `plans.ts` added about 1.6 KB gzipped to every first load (256.4 KB to 258.0 KB, with a 260 KB
budget), for schemas only the Admin console uses. The bundle check in part 5 found it. With its own file, the first
load is 256.7 KB: the extra 0.3 KB is the four new error texts and their codes, which every screen needs.

### The routes and the exports

```diff
@@ -6,6 +6,7 @@ import { approvalRoutes, approvalRuleRoutes } from './approvals.js';
 import { attachmentRoutes } from './attachments.js';
 import { auditRoutes } from './audit.js';
 import { authRoutes } from './auth.js';
+import { billingRoutes } from './billing.js';
 import { billRoutes } from './bills.js';
 import { branchRoutes } from './branches.js';
 import { defineRoute } from './http.js';
@@ -186,6 +187,7 @@ type Routes = Readonly<{
   staffMe: typeof staffMeRoutes;
   staffTeam: typeof staffTeamRoutes;
   platformAudit: typeof platformAuditRoutes;
+  billing: typeof billingRoutes;
 }>;
 
 // API-র প্রতিটা endpoint এখানে। নতুন মডিউল = এখানে এক লাইন; API-র টেস্ট দেখে যে Nest-এর রুট আর
@@ -281,4 +283,5 @@ export const routes: Routes = {
   staffMe: staffMeRoutes,
   staffTeam: staffTeamRoutes,
   platformAudit: platformAuditRoutes,
+  billing: billingRoutes,
 };
```

```diff
@@ -5,6 +5,7 @@ export * from './approvals.js';
 export * from './attachments.js';
 export * from './audit.js';
 export * from './auth.js';
+export * from './billing.js';
 export * from './bills.js';
 export * from './branches.js';
 export * from './credit-notes.js';
@@ -17,6 +18,7 @@ export * from './devices.js';
 export * from './document-output.js';
 export * from './errors.js';
 export * from './fields.js';
+export * from './gating.js';
 export * from './goods-receipts.js';
 export * from './http.js';
 export * from './invitations.js';
```

`billing` joins the registry, so the API's contract spec (which checks that the API serves exactly these routes)
fails until part 3 adds the controller. That is expected while you build part by part.

### The specs

```ts
import { describe, expect, it } from 'vitest';

import { signUpInputSchema } from './auth.js';
import {
  combineEntitlements,
  hasFeature,
  limitOf,
  subscriptionStatus,
  TRIAL_ENTITLEMENTS,
  withinLimit,
} from './billing.js';
import { PLAN_FEATURE_KEYS, PLAN_FEATURE_KIND, PLAN_FLAG_KEYS, PLAN_LIMIT_KEYS } from './plans.js';

const ends = '2026-12-15T00:00:00.000Z';
const grace = '2026-12-22T00:00:00.000Z';

describe('plan feature keys', () => {
  it('keeps the prefix, the two lists and the kind map in step', () => {
    for (const key of PLAN_FLAG_KEYS) {
      expect(key.startsWith('feature.')).toBe(true);
      expect(PLAN_FEATURE_KIND[key]).toBe('flag');
    }
    for (const key of PLAN_LIMIT_KEYS) {
      expect(key.startsWith('limit.')).toBe(true);
      expect(PLAN_FEATURE_KIND[key]).toBe('limit');
    }
    // The order before step 24, which every release's snapshot follows
    expect(PLAN_FEATURE_KEYS).toEqual([...PLAN_FLAG_KEYS, ...PLAN_LIMIT_KEYS]);
  });
});

describe('subscriptionStatus', () => {
  it('works the status out from the dates', () => {
    const trial = { periodKind: 'trial' as const, accessEndsAt: ends, graceEndsAt: grace };
    expect(subscriptionStatus(trial, '2026-12-14T23:59:59.999Z')).toBe('trialing');
    // The end itself is no longer inside: the same instant the grace starts
    expect(subscriptionStatus(trial, ends)).toBe('past_due');
    expect(subscriptionStatus(trial, '2026-12-21T12:00:00.000Z')).toBe('past_due');
    expect(subscriptionStatus(trial, grace)).toBe('read_only');

    const paid = {
      periodKind: 'paid' as const,
      accessEndsAt: new Date(ends),
      graceEndsAt: new Date(grace),
    };
    expect(subscriptionStatus(paid, new Date('2026-12-01T00:00:00.000Z'))).toBe('active');
    expect(subscriptionStatus(paid, new Date('2026-12-30T00:00:00.000Z'))).toBe('read_only');
  });

  it('never ends a free plan', () => {
    const free = { periodKind: 'free' as const, accessEndsAt: null, graceEndsAt: null };
    expect(subscriptionStatus(free, '2099-01-01T00:00:00.000Z')).toBe('active');
  });
});

describe('combineEntitlements', () => {
  it('gives everything in the trial', () => {
    const all = combineEntitlements([
      { type: 'plan', quantity: 1, entitlements: TRIAL_ENTITLEMENTS },
    ]);
    expect(all.features).toEqual([...PLAN_FLAG_KEYS]);
    for (const key of PLAN_LIMIT_KEYS) expect(limitOf(all, key)).toBeNull();
  });

  it('reads a missing row as not included', () => {
    const starter = combineEntitlements([
      {
        type: 'plan',
        quantity: 1,
        entitlements: [
          { key: 'feature.pos', limit: null },
          { key: 'limit.users', limit: 5 },
        ],
      },
    ]);
    expect(hasFeature(starter, 'feature.pos')).toBe(true);
    expect(hasFeature(starter, 'feature.purchase')).toBe(false);
    expect(limitOf(starter, 'limit.users')).toBe(5);
    // Named in the answer, as 0
    expect(starter.limits['limit.branches']).toBe(0);
    expect(limitOf(starter, 'limit.branches')).toBe(0);
  });

  it('adds add-ons to the plan, and keeps no limit as no limit', () => {
    const sources = [
      {
        type: 'addon' as const,
        quantity: 2,
        entitlements: [
          { key: 'limit.users' as const, limit: 5 },
          { key: 'limit.branches' as const, limit: 1 },
        ],
      },
      {
        type: 'plan' as const,
        quantity: 1,
        entitlements: [
          { key: 'limit.users' as const, limit: 5 },
          { key: 'limit.branches' as const, limit: null },
        ],
      },
    ];
    const growth = combineEntitlements(sources);
    // The plan counts first whatever the order: 5 + 2 × 5
    expect(limitOf(growth, 'limit.users')).toBe(15);
    // The plan's null stays null; `?? 0` would have made it 2
    expect(limitOf(growth, 'limit.branches')).toBeNull();
  });

  it('turns a flag on from a module', () => {
    const plan = combineEntitlements([
      { type: 'plan', quantity: 1, entitlements: [] },
      { type: 'module', quantity: 1, entitlements: [{ key: 'feature.storefront', limit: null }] },
    ]);
    expect(plan.features).toEqual(['feature.storefront']);
  });

  it('refuses two plans', () => {
    const plan = { type: 'plan' as const, quantity: 1, entitlements: [] };
    expect(() => combineEntitlements([plan, plan])).toThrow();
  });
});

describe('limits', () => {
  it('reads an unknown answer key as 0, never as no limit', () => {
    expect(limitOf({ features: [], limits: {} }, 'limit.users')).toBe(0);
  });

  it('checks a limit before the new row', () => {
    expect(withinLimit(5, 4)).toBe(true);
    expect(withinLimit(5, 5)).toBe(false);
    expect(withinLimit(5, 3, 2)).toBe(true);
    expect(withinLimit(null, 1_000_000)).toBe(true);
    expect(withinLimit(0, 0)).toBe(false);
  });
});

describe('sign-up plan', () => {
  const base = {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman-garments',
    fullName: 'Farhana Rahman',
    email: 'farhana@example.com',
    password: 'a-long-password-1',
  };

  it('keeps a plan code from the website', () => {
    expect(signUpInputSchema.parse({ ...base, plan: 'Growth' }).plan).toBe('growth');
  });

  it('drops a code that is not one, and never refuses the sign-up for it', () => {
    const parsed = signUpInputSchema.safeParse({ ...base, plan: '../admin' });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.plan).toBeUndefined();
    expect(signUpInputSchema.parse(base).plan).toBeUndefined();
  });
});
```

The status is checked at the exact end instants (the end itself is already past due, the grace's end already read
only), and a free plan never ends. `combineEntitlements()` is checked with the trial's rows, a plan with missing
rows (0, and named in the answer), an add-on listed before its plan (15 users, and the plan's `null` branches stay
`null`: this is the `?? 0` bug), a module that turns a flag on, and two plans. The sign-up keeps `Growth` as
`growth` and drops `../admin` without refusing the sign-up.

```ts
import { describe, expect, it } from 'vitest';

import { approvalRoutes } from './approvals.js';
import { billRoutes } from './bills.js';
import { debitNoteRoutes } from './debit-notes.js';
import {
  PLAN_GATED_ROUTES,
  planFeatureOf,
  READ_ONLY_ALLOWED_ROUTES,
  runsWhenReadOnly,
} from './gating.js';
import { goodsReceiptRoutes } from './goods-receipts.js';
import type { RouteDef } from './http.js';
import { PLAN_FLAG_KEYS, type PlanFlagKey } from './plans.js';
import { posRoutes } from './pos.js';
import { posShiftRoutes } from './pos-shifts.js';
import { purchaseAccountRoutes } from './purchase-accounts.js';
import { purchaseOrderRoutes } from './purchase-orders.js';
import { purchaseReturnRoutes } from './purchase-returns.js';
import { reportScheduleRoutes } from './report-schedules.js';
import { requisitionRoutes } from './requisitions.js';
import { routes } from './routes.js';
import { shippingRoutes } from './shipping.js';
import { storefrontRoutes } from './storefront-admin.js';
import { storefrontAppearanceRoutes } from './storefront-appearance.js';
import { storefrontCouponRoutes } from './storefront-coupons.js';
import { storefrontPaymentRoutes } from './storefront-payments.js';
import { supplierPaymentRoutes } from './supplier-payments.js';
import { supplierRefundRoutes } from './supplier-refunds.js';
import { supplierGroupRoutes, supplierRoutes } from './suppliers.js';

// Every route the API serves, by object
// Typed per group: Object.values of the whole registry is a union of every group's own type, which
// Object.values can't read as one record
const ALL: RouteDef[] = Object.values(routes).flatMap((group: Readonly<Record<string, RouteDef>>) =>
  Object.values(group),
);

// The route groups of each feature. A route of these groups whose name starts new work (create…,
// restore…) must be either closed by the flag or named below as one that finishes work, so a new
// "create" route can't join a feature without someone deciding which it is
const FEATURE_GROUPS: Record<PlanFlagKey, Record<string, RouteDef>[]> = {
  'feature.purchase': [
    supplierRoutes,
    supplierGroupRoutes,
    requisitionRoutes,
    purchaseOrderRoutes,
    goodsReceiptRoutes,
    billRoutes,
    supplierPaymentRoutes,
    purchaseReturnRoutes,
    debitNoteRoutes,
    supplierRefundRoutes,
    purchaseAccountRoutes,
  ],
  'feature.pos': [posRoutes, posShiftRoutes],
  'feature.approvals': [approvalRoutes],
  'feature.storefront': [
    storefrontRoutes,
    storefrontAppearanceRoutes,
    storefrontCouponRoutes,
    storefrontPaymentRoutes,
    shippingRoutes,
  ],
  'feature.scheduled_reports': [reportScheduleRoutes],
};

// They make a document out of one that exists (a receipt of an ordered PO, the bill of received
// goods, a payment of an owed bill, a return), bring back a supplier someone still owes, or add a
// photo to a listing that exists
const FINISHING: RouteDef[] = [
  goodsReceiptRoutes.create,
  billRoutes.create,
  supplierPaymentRoutes.create,
  purchaseReturnRoutes.create,
  debitNoteRoutes.create,
  supplierRefundRoutes.create,
  supplierRoutes.restore,
  storefrontRoutes.createUpload,
];

describe('plan gating', () => {
  it('closes only writes of a member', () => {
    for (const key of PLAN_FLAG_KEYS) {
      for (const route of PLAN_GATED_ROUTES[key]) {
        expect(route.auth).toBe('bearer');
        expect(route.method).not.toBe('GET');
        expect(planFeatureOf(route)).toBe(key);
      }
    }
  });

  it('decides every route that starts new work in a feature', () => {
    const undecided: string[] = [];
    for (const key of PLAN_FLAG_KEYS) {
      for (const group of FEATURE_GROUPS[key]) {
        for (const [name, route] of Object.entries(group)) {
          if (!/^(create|restore)/.test(name) || route.auth !== 'bearer') continue;
          if (planFeatureOf(route) === undefined && !FINISHING.includes(route)) {
            undecided.push(`${key} ${route.method} ${route.path}`);
          }
        }
      }
    }
    expect(undecided).toEqual([]);
  });

  it('never closes approving a waiting round', () => {
    expect(planFeatureOf(approvalRoutes.approve)).toBeUndefined();
    expect(planFeatureOf(approvalRoutes.reject)).toBeUndefined();
  });

  it('gates only routes the API serves', () => {
    for (const key of PLAN_FLAG_KEYS) {
      for (const route of PLAN_GATED_ROUTES[key]) expect(ALL).toContain(route);
    }
  });
});

describe('read only', () => {
  it('lets every read run', () => {
    for (const route of ALL.filter((each) => each.method === 'GET')) {
      expect(runsWhenReadOnly(route)).toBe(true);
    }
  });

  it('names only member writes the API serves, and none a plan flag closes', () => {
    for (const route of READ_ONLY_ALLOWED_ROUTES) {
      expect(ALL).toContain(route);
      expect(route.auth).toBe('bearer');
      expect(route.method).not.toBe('GET');
      expect(planFeatureOf(route)).toBeUndefined();
    }
  });

  it('refuses the writes it does not name', () => {
    expect(runsWhenReadOnly(purchaseOrderRoutes.create)).toBe(false);
    expect(runsWhenReadOnly(routes.invoices.post)).toBe(false);
    expect(runsWhenReadOnly(routes.sync.push)).toBe(true);
  });
});
```

The second test is the one that keeps the gating honest. For each flag it lists the route groups of that feature,
and every route of those groups whose name starts new work (`create…`, `restore…`) must be either closed by the flag
or named in `FINISHING` (a document made from one that exists, a supplier someone still owes, a photo of a listing
that exists). A new `create` route added to a feature later fails this test until someone decides which it is.

The other tests check that a flag closes only member writes the API serves, that approving and rejecting are never
closed, that every read runs while read only, and that the read-only list names only member writes, none of them
closed by a flag (a route on both lists would be refused anyway, which would make its place on the read-only list a
lie).

### Check part 1

```bash
pnpm turbo build --filter='./packages/*'
pnpm --filter @omnivo/contracts typecheck
pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/contracts gen:openapi
pnpm typecheck
pnpm exec eslint packages/contracts/src packages/db/src packages/i18n/src
```

The contracts' tests pass (758). `pnpm typecheck` passes in every workspace. The API's unit test `contract.spec.ts`
fails with one missing route group (`billing`) until part 3; every other API unit test passes.

To see the gating spec work, delete `shippingRoutes.restoreCourier` from the storefront list in `gating.ts` and run
`pnpm --filter @omnivo/contracts exec vitest run src/gating.spec.ts`: "decides every route that starts new work"
fails and names `POST /storefront/couriers/:id/restore`. Put the line back.

<!-- PART 24a.2 -->

## Part 2: The database

One new table, `tenant_subscriptions`, with one row per workspace. Two migrations: drizzle-kit writes the
table from the schema file (0094), and a hand-written one (0095) adds what drizzle cannot write: the trial for the
workspaces that exist today, row-level security, the grants, and two triggers.

### The table

```ts
import { PLAN_NAME_MAX, SUBSCRIPTION_PERIOD_KINDS, type PlanEntitlement } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { planPrices, planProducts, planReleases } from './plans.js';
import { tenants } from './tenants.js';

// Step 24a: what each workspace has bought and until when (decisions 3, 4 and 6).
//
// One row per workspace. It belongs to the workspace, so it has row-level security like every
// tenant table, but the ERP's role (omnivo_app) may only read it: migration 0095 takes its other
// rights away, and only omnivo_platform (the console, 24b's payment and the trial-to-Free sweep)
// writes it. A bug in a workspace's own route can therefore never give it a bigger plan.
//
// The row is made by the database itself, by a trigger on tenants (0095), in the transaction that
// makes the workspace. So every workspace has one, whichever code made it: the sign-up, the old
// API during a deploy, the seed or a test's fixture.

// The plan code's format, as plans.ts's plan_products_code_check (the contract's planCodeSchema)
const PLAN_CODE_PATTERN = '^[a-z][a-z0-9_]{1,39}$';

export const tenantSubscriptions = pgTable(
  'tenant_subscriptions',
  {
    // The workspace is the key: one subscription each, held by the database, not by the code
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id),
    // trial, paid or free (billing.ts). The status (trialing, active, past_due, read_only) is not
    // a column: it is worked out from the two dates below on every read (decision 6)
    periodKind: text('period_kind', { enum: SUBSCRIPTION_PERIOD_KINDS }).notNull(),
    // The plan bought, or NULL in the trial. A product is never deleted (23a), so the key holds
    planProductId: uuid('plan_product_id').references(() => planProducts.id),
    // The price paid (24b). NULL in the trial, and on a free plan the ৳0 price may be named or not.
    // With the product, it must be one of that product's own prices (the key below)
    planPriceId: uuid('plan_price_id'),
    // The release the plan was bought from, for the console's "on release 4" (24d)
    releaseNumber: integer('release_number'),
    // Copies of the product's code and name, kept with the row: omnivo_app has no right on any
    // plan_* table (0091), and the app's GET /billing/plan reads only this row
    planCode: text('plan_code'),
    planNameEn: text('plan_name_en'),
    planNameBn: text('plan_name_bn'),
    // What the plan gave when it was bought, as the release's rows (decision 3): a new release
    // never changes it. Always [] in the trial (the check below): the API reads TRIAL_ENTITLEMENTS
    // for a trial instead, so a key added to the code later is in every trial at once, and no row
    // can hold a trial that gives less than everything
    entitlements: jsonb('entitlements').$type<PlanEntitlement[]>().notNull().default([]),
    // When this period began: the trial's day, or (24b) the day a payment started the paid days.
    // 24b counts the unused days of a plan from it when a bigger plan is bought
    periodStartedAt: timestamp('period_started_at', { withTimezone: true }).notNull().defaultNow(),
    // The end of the paid days (or the trial), and the end of the grace days after them. Both
    // NULL on a free plan, which never ends
    accessEndsAt: timestamp('access_ends_at', { withTimezone: true }),
    graceEndsAt: timestamp('grace_ends_at', { withTimezone: true }),
    // The plan the website's button named at sign-up (?plan=growth). It gives nothing (decision 7)
    chosenPlanCode: text('chosen_plan_code'),
    createdAt: baseColumns().createdAt,
    updatedAt: baseColumns().updatedAt,
    // A staff member (24d), or NULL when the system changed it (the sweep, a payment). No foreign
    // key, like plan_products.updated_by
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    // (plan_product_id, plan_price_id) → plan_prices (product_id, id): the price must be the
    // plan's own, as plan_products' price keys (23a). A NULL in either skips it (MATCH SIMPLE)
    foreignKey({
      name: 'tenant_subscriptions_plan_price_fk',
      columns: [table.planProductId, table.planPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    foreignKey({
      name: 'tenant_subscriptions_release_fk',
      columns: [table.releaseNumber],
      foreignColumns: [planReleases.number],
    }),
    // The reminders (24d) and the trial-to-Free sweep look across every workspace for periods
    // that end soon or have ended. A free plan (NULL) is never in that list
    index('tenant_subscriptions_access_ends_idx')
      .on(table.accessEndsAt)
      .where(sql`${table.accessEndsAt} IS NOT NULL`),
    // The list from the contracts, as SQL (sql.raw is safe: code writes it, never a person)
    check(
      'tenant_subscriptions_period_kind_check',
      sql`${table.periodKind} IN (${sql.raw(SUBSCRIPTION_PERIOD_KINDS.map((kind) => `'${kind}'`).join(', '))})`,
    ),
    // An end comes with its grace, and the grace never ends first. Each "IS NULL" is true or
    // false, never NULL, so this cannot let a row through by giving NULL (23a.2's trap)
    check(
      'tenant_subscriptions_dates_check',
      sql`(${table.accessEndsAt} IS NULL) = (${table.graceEndsAt} IS NULL)
        AND (${table.graceEndsAt} IS NULL OR ${table.graceEndsAt} >= ${table.accessEndsAt})`,
    ),
    // The plan and its copies come together, or not at all
    check(
      'tenant_subscriptions_plan_copy_check',
      sql`(${table.planProductId} IS NULL) = (${table.planCode} IS NULL)
        AND (${table.planProductId} IS NULL) = (${table.planNameEn} IS NULL)
        AND (${table.planProductId} IS NULL) = (${table.releaseNumber} IS NULL)
        AND (${table.planProductId} IS NOT NULL OR ${table.planNameBn} IS NULL)
        AND (${table.planProductId} IS NOT NULL OR ${table.planPriceId} IS NULL)`,
    ),
    // What each kind of period must have:
    // - trial: no plan, an end, and no rows of its own (everything, from the code)
    // - paid: a plan, the price paid and an end
    // - free: a plan and no end
    check(
      'tenant_subscriptions_period_check',
      sql`(${table.periodKind} = 'trial' AND ${table.planProductId} IS NULL
          AND ${table.accessEndsAt} IS NOT NULL AND ${table.entitlements} = '[]'::jsonb)
        OR (${table.periodKind} = 'paid' AND ${table.planProductId} IS NOT NULL
          AND ${table.planPriceId} IS NOT NULL AND ${table.accessEndsAt} IS NOT NULL)
        OR (${table.periodKind} = 'free' AND ${table.planProductId} IS NOT NULL
          AND ${table.accessEndsAt} IS NULL)`,
    ),
    check(
      'tenant_subscriptions_plan_code_check',
      sql`${table.planCode} IS NULL OR ${table.planCode} ~ ${sql.raw(`'${PLAN_CODE_PATTERN}'`)}`,
    ),
    check(
      'tenant_subscriptions_chosen_plan_code_check',
      sql`${table.chosenPlanCode} IS NULL OR ${table.chosenPlanCode} ~ ${sql.raw(`'${PLAN_CODE_PATTERN}'`)}`,
    ),
    check(
      'tenant_subscriptions_plan_name_check',
      sql`(${table.planNameEn} IS NULL OR char_length(${table.planNameEn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))})
        AND (${table.planNameBn} IS NULL OR char_length(${table.planNameBn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))})`,
    ),
    // Only the list's shape; its rows are the release's, which the API checked when it made it
    check(
      'tenant_subscriptions_entitlements_check',
      sql`jsonb_typeof(${table.entitlements}) = 'array'`,
    ),
  ],
);
```

```diff
@@ -61,3 +61,4 @@ export * from './storefront-shipping.js';
 export * from './storefront-payouts.js';
 export * from './platform.js';
 export * from './plans.js';
+export * from './subscriptions.js';
```

**One row per workspace (decision 26).** `tenant_id` is the primary key, as in `tenant_settings`. A second
subscription for one workspace is then impossible in the database itself, so no code ever has to choose which row
counts. Add-ons and payments get their own tables in 24b.

**No status column.** `period_kind` says which kind of period it is (trial, paid, free). Whether the workspace is
trialing, active, past due or read only is worked out from `access_ends_at` and `grace_ends_at` by
`subscriptionStatus()` (part 1), on every read (decision 6).

**The plan's copies.** `plan_code`, `plan_name_en` and `plan_name_bn` repeat what `plan_products` says. This looks
like duplication, but it is needed: migration 0091 took every right on the `plan_*` tables from `omnivo_app`, and
`GET /billing/plan` runs as `omnivo_app`. With the copies, that route reads one row and joins nothing. The names
are two columns, like `plan_products`, so the check can refuse an empty English name.

**Two keys to the plan's tables.** `plan_product_id` points at the product. `(plan_product_id, plan_price_id)`
points at `plan_prices (product_id, id)`, the same two-column key 23a uses for a product's month and year price:
the price must be this plan's own, not another product's. When the price is `NULL` (a trial, or a free plan with no
price named) the key is skipped, because Postgres skips a foreign key when any of its columns is `NULL` (`MATCH
SIMPLE`). `release_number` points at `plan_releases (number)`, so the console (24d) can say "bought on release 4".
No key uses `ON DELETE`: a product, a price and a release are never deleted (23a's triggers).

**The trial keeps no rows of its own (decision 27).** `entitlements` is the plan's rows as they were when it was
bought (decision 3). In a trial the check forces it to be `[]`, and the API (part 3) reads `TRIAL_ENTITLEMENTS` from
the contracts instead. Two things follow. A key added to the code later (a tenth feature) is in every running trial
at once, with no migration. And no row can hold a trial that gives less than everything: "trial" always means "all
of it".

**`period_started_at`.** When the trial began, or (24b) when a payment started the paid days. 24b needs it to count
the unused days of a plan when a bigger one is bought (decision 9).

**The index.** The trial-to-Free sweep (part 3) and the reminders (24d) look across every workspace for periods that
end soon or have ended. A free plan has no end, so the index is partial (`WHERE access_ends_at IS NOT NULL`) and
holds only the rows those jobs can want.

**The checks.** Each one holds a rule that a bug in the API must not be able to break:

- `dates_check`: an end always comes with its grace, and the grace never ends before the paid days. Each side is
  written as `(x IS NULL) = (y IS NULL)`, which is always true or false. A check that gives `NULL` lets the row
  through, which was the trap found in 23a.2.
- `plan_copy_check`: the product, its code, its English name and its release come together or not at all. A Bangla
  name or a price without a plan is refused.
- `period_check`: what each kind must have. A trial: no plan, an end, and `[]`. A paid period: a plan, the price
  paid and an end. A free plan: a plan and no end (it never ends, so it has no grace either).
- `plan_code_check` and `chosen_plan_code_check`: the code's format, the same pattern as `plan_products_code_check`.
- `plan_name_check`: the names' lengths, the contract's `PLAN_NAME_MAX`.
- `entitlements_check`: only that it is a JSON array. The rows inside come from a release, which the API checked
  with `planSnapshotSchema` when the release was made.

### The rules: the backfill, row-level security, the grants and the triggers

```sql
-- Custom SQL migration file, put your code below! --
-- Step 24a: every workspace's subscription. 0094 made the table; this file gives every workspace
-- that exists now its 30-day trial, adds the row-level security every tenant table has, lets the
-- ERP only read it, lets the platform's role change it, and makes the database start a trial for
-- every new workspace by itself.
--
-- Safe while the old API still runs: the old code never reads this table, and the trigger in step
-- 5 only adds a row next to each workspace the old code makes.

-- 1) Every workspace that exists before step 24 gets a 30-day trial of everything, from the moment
--    this runs, then the usual 7 grace days (decision 13). Their owners never chose a plan, so
--    closing anything on the day of the deploy would be a surprise.
--    Before step 2 on purpose: once FORCE row-level security is on, the migrator too would need a
--    workspace context for each row. Deleted workspaces get one as well, so "every workspace has a
--    row" holds without an exception
INSERT INTO tenant_subscriptions (tenant_id, period_kind, period_started_at, access_ends_at,
  grace_ends_at)
SELECT id, 'trial', now(), now() + interval '30 days', now() + interval '37 days'
FROM tenants;

-- 2) Row-level security, like every table with a tenant_id (rls-coverage.tenant-leak.int.spec.ts)
ALTER TABLE tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_subscriptions
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 3) The ERP may only read it (decision 4). The init script's default privileges (01-roles.sql)
--    gave omnivo_app SELECT, INSERT, UPDATE and DELETE on every new table. With them, a bug in any
--    workspace's route could move its own access_ends_at a year on
REVOKE ALL ON tenant_subscriptions FROM omnivo_app;
GRANT SELECT ON tenant_subscriptions TO omnivo_app;

-- 4) The platform's role (0091) changes it: 24b's payments, 24d's console and the trial-to-Free
--    sweep. It reads and updates; it never inserts (step 5 makes every row) and never deletes (a
--    workspace that does not pay keeps its row, read only). Every column but the workspace, the
--    day the row was made and the plan the website's button named at sign-up.
--    These jobs work across workspaces (the sweep finds every ended trial; the console lists
--    every workspace's plan), so the role gets two policies of its own that see every row. They
--    are on this table only: omnivo_platform still has no right on any other workspace table, so
--    it can read who has which plan, never their books
GRANT SELECT ON tenant_subscriptions TO omnivo_platform;
GRANT UPDATE (period_kind, plan_product_id, plan_price_id, release_number, plan_code, plan_name_en,
  plan_name_bn, entitlements, period_started_at, access_ends_at, grace_ends_at, updated_at,
  updated_by, version) ON tenant_subscriptions TO omnivo_platform;
CREATE POLICY platform_read ON tenant_subscriptions
  FOR SELECT TO omnivo_platform
  USING (true);
CREATE POLICY platform_update ON tenant_subscriptions
  FOR UPDATE TO omnivo_platform
  USING (true)
  WITH CHECK (true);

-- 5) A new workspace starts its trial in the same transaction that makes it: 14 days of
--    everything, then 7 grace days (TRIAL_DAYS and GRACE_DAYS in the contracts' billing.ts; an
--    integration test in 24a.4 checks that the numbers here are the same). A trigger, not a call
--    in the sign-up's code, so every workspace has its row whichever code made it: the sign-up,
--    the old API during this deploy, the seed or a test's fixture. The API never has to handle
--    "no subscription".
--
--    The plan the website's button named (?plan=growth) comes from the transaction's setting
--    app.chosen_plan_code, which the sign-up sets just before it makes the workspace (24a.3). A
--    value that is not a plan code becomes NULL: it gives nothing, so it must never stop a sign-up.
--
--    SECURITY DEFINER: a trigger's queries run as the role that made the change, and omnivo_app
--    may not insert here (step 3). It runs as the owner, the migrator. FORCE row-level security
--    holds for the owner too, and the new workspace's context is not set yet when its tenants row
--    is made, so the migrator gets an INSERT policy of its own (as 0064 gave it a SELECT one: it
--    owns the table and could turn RLS off anyway, so this gives it nothing new). search_path is
--    fixed for 0064's reason
CREATE POLICY trial_start ON tenant_subscriptions
  FOR INSERT TO omnivo_migrator
  WITH CHECK (true);

CREATE FUNCTION tenants_start_trial() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  chosen text := NULLIF(current_setting('app.chosen_plan_code', true), '');
BEGIN
  -- NULL !~ … is NULL, and IF NULL does nothing, so an unset code stays NULL
  IF chosen !~ '^[a-z][a-z0-9_]{1,39}$' THEN
    chosen := NULL;
  END IF;
  INSERT INTO tenant_subscriptions (tenant_id, period_kind, period_started_at, access_ends_at,
    grace_ends_at, chosen_plan_code)
  VALUES (NEW.id, 'trial', now(), now() + interval '14 days', now() + interval '21 days', chosen);
  RETURN NULL;
END $$;

-- AFTER: the tenants row must exist before the subscription's foreign key can point at it
CREATE TRIGGER tenants_start_trial
  AFTER INSERT ON tenants
  FOR EACH ROW EXECUTE FUNCTION tenants_start_trial();

-- 6) The product a subscription names is a plan, and plan_code is that plan's code. The composite
--    key (0094) already makes the price the plan's own; a key cannot also say "type = 'plan'" (it
--    compares columns, not values), and the code is a copy that must not drift from its product.
--    An add-on as the plan would make combineEntitlements() start every limit from the wrong
--    rows. The API copies the type and the code from the release's snapshot; this is the guard
--    for a bug that copies the wrong one. It runs as the role that made the change, and
--    omnivo_platform may read plan_products (0091).
--    A missing code is left to tenant_subscriptions_plan_copy_check: a BEFORE trigger runs before
--    the checks, and each mistake should get its own error name
CREATE FUNCTION tenant_subscriptions_plan_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.plan_product_id IS NOT NULL AND NEW.plan_code IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM plan_products p
    WHERE p.id = NEW.plan_product_id AND p.type = 'plan' AND p.code = NEW.plan_code
  ) THEN
    RAISE EXCEPTION 'workspace % names product % as its plan %, which it is not',
      NEW.tenant_id, NEW.plan_product_id, NEW.plan_code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tenant_subscriptions_plan_kind';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tenant_subscriptions_plan_guard
  BEFORE INSERT OR UPDATE OF plan_product_id, plan_code ON tenant_subscriptions
  FOR EACH ROW EXECUTE FUNCTION tenant_subscriptions_plan_guard();
```

**1) The backfill (decision 13).** Every workspace that exists when this runs gets a 30-day trial from that moment,
then 7 grace days. Their owners never chose a plan, so closing a feature on the day of the deploy would be a
surprise. The `INSERT` comes **before** row-level security is turned on, on purpose: with `FORCE ROW LEVEL
SECURITY`, even the migrator would need `app.tenant_id` set to each row's workspace, and the insert would be
refused. Deleted workspaces get a row too, so the rule "every workspace has a row" has no exception.

The old API keeps running while this runs (CLAUDE.md, "Migrations run on production at the main deploy"). It never
reads this table, so nothing changes for it.

**2) Row-level security.** The same `tenant_isolation` policy as every tenant table. The leak suite's
`rls-coverage` test would fail on this table without it.

**3) The ERP may only read (decision 4).** The init script gives `omnivo_app` `SELECT`, `INSERT`, `UPDATE` and
`DELETE` on every new table by default. `REVOKE ALL` and then `GRANT SELECT` leaves only reading. Without this, a bug
in any route of a workspace could move its own `access_ends_at` a year forward. The check script below tried that
with the `REVOKE` removed: the update went through (only a date check stopped that one value).

**4) The platform's role (decision 28).** `omnivo_platform` (0091) is the role that changes subscriptions: 24b's
payments, 24d's console, and part 3's trial-to-Free sweep. It gets `SELECT` and an `UPDATE` on a list of columns.
The list leaves out `tenant_id` (a subscription never moves to another workspace), `created_at`, and
`chosen_plan_code` (the sign-up's own choice). It gets no `INSERT` (step 5 makes every row) and no `DELETE` (a
workspace that stops paying keeps its row and becomes read only; decision 8).

Those jobs work across workspaces: the sweep looks for every ended trial, and the console lists every workspace's
plan. So `omnivo_platform` gets two policies of its own, `platform_read` and `platform_update`, that see every row
(`USING (true)`). Policies of one table are combined with OR, so for this role they open the whole table, while
`tenant_isolation` still holds for `omnivo_app`. The policies are on this table only. `omnivo_platform` still has no
right on any other workspace table (0091 gave it no default privileges), so it can read who has which plan, never a
workspace's books.

**5) Every new workspace starts its trial in the database (decision 29).** An `AFTER INSERT` trigger on `tenants`
makes the trial row in the same transaction: 14 days, then 7 grace days. A trigger, and not a line in the sign-up's
code, because then every workspace has its row whatever code made it: the sign-up, the **old** API during this
deploy (it makes workspaces between this migration and its own restart), the seed, and the many test fixtures that
insert into `tenants` directly. Part 3's code never has to handle "this workspace has no subscription", which would
be a third state next to "trial" and "paid" with its own bugs.

The numbers 14 and 21 repeat `TRIAL_DAYS` and `GRACE_DAYS` from the contracts, because SQL cannot import them. An
integration test in part 4 makes a workspace and compares its dates with the contracts' numbers, so the two cannot
drift apart quietly.

The website's plan (`?plan=growth`) reaches the trigger through the transaction's setting `app.chosen_plan_code`,
which the sign-up sets just before it inserts the workspace (part 3). This is how the API already passes context to
the database (`app.tenant_id`, `app.user_id`). A value that is not a plan code becomes `NULL`: the code gives nothing
(decision 7), so it must never stop a sign-up. `NULL !~ '…'` is `NULL`, and `IF NULL` does nothing, so an unset
setting stays `NULL` too.

Why `SECURITY DEFINER`: a trigger runs as the role that made the change, and that is usually `omnivo_app`, which may
not insert here (step 3). As `SECURITY DEFINER`, the function runs as its owner, the migrator. But `FORCE ROW LEVEL
SECURITY` holds for the owner too, and when the `tenants` row is inserted the sign-up has not set `app.tenant_id`
yet (it does that right after, as you can see in `provisionWorkspace`). So the migrator gets an `INSERT` policy of
its own, `trial_start`. This is the same step 0064 took for the shop's address lookup, and it gives the migrator
nothing new: it owns the table and could turn row-level security off. `search_path` is fixed so a caller cannot slip
in a table of its own with the same name.

It is `AFTER INSERT`, not `BEFORE`: the subscription's foreign key points at the `tenants` row, which must exist
first.

**6) The plan is a plan (`tenant_subscriptions_plan_kind`).** The composite key makes the price the plan's own,
but a key compares columns, not values, so it cannot also say `type = 'plan'`. If an add-on were stored as the plan,
`combineEntitlements()` would start every limit from the add-on's rows. And `plan_code` is a copy that must say the
same as its product. The trigger checks both. It runs as the role that made the change, and `omnivo_platform` may
read `plan_products` (0091). It skips a row whose code is missing and leaves that to `plan_copy_check`: a `BEFORE`
trigger runs before the checks, and the first version of this trigger answered "not a plan" for a row whose only
mistake was the missing code. Each mistake now gets its own error name.

### Check part 2

```bash
pnpm --filter @omnivo/db typecheck
pnpm --filter @omnivo/db build
pnpm exec eslint packages/db/src
pnpm --filter @omnivo/api typecheck
pnpm db:migrate
```

`pnpm db:migrate` applies 0094 and 0095 to your development database. Every workspace you already have gets a
30-day trial. Then, in `psql` as the superuser:

```sql
-- Every workspace has exactly one row
SELECT (SELECT count(*) FROM tenants) = (SELECT count(*) FROM tenant_subscriptions);

-- The ERP's role may read but not write (run each in its own transaction)
BEGIN;
SET LOCAL ROLE omnivo_app;
UPDATE tenant_subscriptions SET access_ends_at = access_ends_at + interval '1 year';
-- ERROR: permission denied for table tenant_subscriptions
ROLLBACK;

-- A new workspace starts its own trial, with the chosen plan
BEGIN;
SET LOCAL ROLE omnivo_app;
SELECT set_config('app.chosen_plan_code', 'growth', true);
INSERT INTO tenants (name, slug) VALUES ('Check', 'check-24a') RETURNING id;
SELECT set_config('app.tenant_id', '<the id above>', true);
SELECT period_kind, access_ends_at - now() AS trial, grace_ends_at - access_ends_at AS grace, chosen_plan_code
FROM tenant_subscriptions;
-- trial | 14 days | 7 days | growth
ROLLBACK;
```

While writing this part, a longer script ran on a throwaway database: two workspaces made before 0094 (both got 30
days), a sign-up as `omnivo_app` (14 + 7 days, `growth` kept), a bad code (`../admin`, kept as `NULL`), `omnivo_app`
refused on `INSERT`, `UPDATE` and `DELETE` and seeing only its own row, `omnivo_platform` seeing every row, updating
the plan's columns and refused on `chosen_plan_code`, `tenant_id`, `INSERT`, `DELETE` and `tenant_settings`, then
every check, both foreign keys and the plan trigger each refusing by its own name, and a right paid period and a free
plan taken. Part 4 turns these into integration tests.

<!-- PART 24a.3 -->

## Part 3: The API

This part makes the rules work. A new `billing` module reads each workspace's subscription, a global guard closes
the routes a plan flag closes and refuses writes while read only, and the four limits are checked inside the
transactions that make rows. Then the places where the plan changes what an existing feature does: the sign-up
keeps the chosen plan, approvals need no levels without the flag, the shop's checkout stops, the sync push waits,
scheduled reports skip a run, and a worker job moves ended trials to the Free plan.

My decisions in this part:

30. The plan is read two ways. The guard, the sync push and the shop's checkout read a copy cached in Redis
    (`EntitlementService`), because they run on every request. A check that decides inside a transaction (a limit,
    an approval, the report sweep) reads the row itself (`readWorkspacePlan`), so it sees the row as it is under its
    own locks, and the worker needs no cache for it.
31. The guard runs after `PermissionGuard`. A read with no flag is let through without reading the plan at all.
    Read only is checked before the flag: a closed workspace hears "closed", not "your plan has no POS".
32. The limits count: users = members + open invitations when inviting, members alone when joining; branches and
    registers = the ones not archived; invoices = posted this calendar month in the workspace's time zone, by
    `posted_at`. A shop order's invoice counts but is never refused. Each check takes an advisory lock per workspace
    and limit, because `omnivo_app` may not lock the subscription row itself.
33. With `feature.approvals` off, a submitted document gets no levels, so it is approved at once.
34. The shop's checkout refuses with a new code, `shop_not_taking_orders` (422), whose words speak to the shopper,
    not the owner. Only Confirm Order is refused.
35. While read only, the sync push refuses a customer or an order without keeping the answer, so Retry works once
    the owner pays.
36. While the flag is off or the workspace is read only, the report sweep skips the run and moves `next_run_at` on.
37. The Free plan is the first `plan` in the newest release that is not "contact sales" and has a ৳0 month price.
    The sweep runs every hour, as `omnivo_platform`. It writes no audit row; 24d's console shows the subscription.
38. Accepting an invitation (a public route, which no guard of the plan sees) checks the limit and read only itself.

### The status 423

```diff
@@ -2,8 +2,10 @@ import type { ErrorCode } from '@omnivo/contracts';
 
 // যে status গুলো আমরা ইচ্ছা করে পাঠাই — 500 এখানে নেই, সেটা শুধু অপ্রত্যাশিত error থেকে আসে।
 // Step 23b: 503 = a part of the API this server is not set up for (admin_console_off): nothing is
-// wrong with the request, and it works once the server's .env has what it needs
-export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 503;
+// wrong with the request, and it works once the server's .env has what it needs. Step 24a: 423 =
+// the workspace is read only (workspace_read_only): its plan and grace days ended. Not 403, so a
+// client can tell "closed" from "not allowed" by the status alone
+export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 423 | 429 | 503;
 
 export interface AppErrorOptions {
   // অনুবাদের ভেতরে বসানোর মান: "You need the {{permissions}} permission"
```

`AppError` only allows the statuses we send on purpose. `workspace_read_only` is 423 (part 1, decision 22), so 423
joins the list. Without it, `new AppError(423, …)` would not type-check.

### The subscription as the API sees it

```ts
import {
  combineEntitlements,
  type PlanFlagKey,
  type PlanLimitKey,
  type SubscriptionPeriodKind,
  subscriptionStatus,
  type SubscriptionStatus,
  TRIAL_ENTITLEMENTS,
  type WorkspaceEntitlements,
  type WorkspacePlan,
} from '@omnivo/contracts';
import { tenantSubscriptions } from '@omnivo/db';
import { eq } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 24a: a workspace's subscription as the API uses it. One shape for the cached copy the guard
// reads (EntitlementService) and for the row a transaction reads itself (readWorkspacePlan): the
// dates, the plan's copies and the entitlements already combined. The status is NOT in it: it is
// worked out from the dates at the moment it is asked (decision 6), so a copy kept in Redis for a
// few minutes can never be "active" after its grace ended.
export interface TenantPlan {
  periodKind: SubscriptionPeriodKind;
  plan: { code: string; name: { en: string; bn: string | null } } | null;
  // ISO strings, not Dates: the same value goes into Redis as JSON and comes back unchanged
  accessEndsAt: string | null;
  graceEndsAt: string | null;
  chosenPlanCode: string | null;
  entitlements: WorkspaceEntitlements;
}

type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;

// The row → what the API works with. A trial keeps no rows of its own (decision 27): it always
// has everything, TRIAL_ENTITLEMENTS from the code, so a key added later is in every running trial
// at once. A plan's rows are combined by the contracts' one function; 24b adds the add-ons there.
export function tenantPlanOf(row: SubscriptionRow): TenantPlan {
  const rows = row.periodKind === 'trial' ? TRIAL_ENTITLEMENTS : row.entitlements;
  return {
    periodKind: row.periodKind,
    plan:
      row.planCode === null || row.planNameEn === null
        ? null
        : { code: row.planCode, name: { en: row.planNameEn, bn: row.planNameBn } },
    accessEndsAt: row.accessEndsAt?.toISOString() ?? null,
    graceEndsAt: row.graceEndsAt?.toISOString() ?? null,
    chosenPlanCode: row.chosenPlanCode,
    entitlements: combineEntitlements([{ type: 'plan', quantity: 1, entitlements: rows }]),
  };
}

// The subscription, read inside the caller's transaction (tenant context set). For the checks
// that must see the row as it is now, under the transaction's own locks: a limit, an approval, the
// report sweep. The trigger on tenants (0095) makes a row for every workspace, so none is a bug,
// never "no plan": a 500 that says so, not a guess that would open or close the doors.
export async function readWorkspacePlan(tx: Transaction): Promise<TenantPlan> {
  const tenantId = getTenantId();
  const [row] = await tx
    .select()
    .from(tenantSubscriptions)
    .where(eq(tenantSubscriptions.tenantId, tenantId));
  if (!row) throw new Error(`tenant_subscriptions row missing for tenant ${tenantId}`);
  return tenantPlanOf(row);
}

export function statusOf(plan: TenantPlan, now: Date = new Date()): SubscriptionStatus {
  return subscriptionStatus(plan, now);
}

// The answer of GET /billing/plan
export function workspacePlanAnswer(plan: TenantPlan, now: Date = new Date()): WorkspacePlan {
  return {
    status: statusOf(plan, now),
    periodKind: plan.periodKind,
    plan: plan.plan,
    accessEndsAt: plan.accessEndsAt,
    graceEndsAt: plan.graceEndsAt,
    chosenPlanCode: plan.chosenPlanCode,
    entitlements: plan.entitlements,
    serverTime: now.toISOString(),
  };
}

// ---------------------------------------------------------------------------------------------
// The three refusals (24a.1's decision 22: their statuses are fixed by the contract)

export function workspaceReadOnly(): AppError {
  return new AppError(
    423,
    'workspace_read_only',
    'This workspace is read only because its plan and its grace days ended.',
  );
}

export function planFeatureMissing(feature: PlanFlagKey): AppError {
  return new AppError(403, 'plan_feature_missing', `The plan does not include ${feature}.`, {
    params: { feature },
  });
}

export function planLimitReached(key: PlanLimitKey, limit: number): AppError {
  return new AppError(403, 'plan_limit_reached', `The plan allows ${String(limit)} (${key}).`, {
    params: { limit, key },
  });
}
```

**`TenantPlan`.** One shape for the cached copy and for the row a transaction reads itself. It has the dates, the
plan's copies and the entitlements already combined. It has **no status**: the status is worked out when it is
asked (decision 6). If the status were cached, a copy kept in Redis for five minutes could still say "active" a
few minutes after the grace ended. With only the dates cached, the answer is right at every moment.

The dates are ISO strings, not `Date`s. The same object goes into Redis as JSON and comes back; a `Date` would come
back as a string and the types would lie.

**`tenantPlanOf()`.** A trial uses `TRIAL_ENTITLEMENTS` from the code, never the row's `[]` (decision 27). A paid or
free period uses the rows it kept. Both go through `combineEntitlements()`, so there is one place that knows how
rows become flags and limits; 24b adds the add-ons to the same call.

**`readWorkspacePlan()`.** It reads the row in the caller's transaction. The trigger on `tenants` (part 2) makes a
row for every workspace, so a missing row is a bug. It throws a plain `Error` (a 500 with the tenant in the log),
not an `AppError`: guessing "no plan" would either open every door or close them all.

**The three refusals.** Their codes and statuses come from part 1. `params.feature` and `params.key`/`params.limit`
let the app (24c) name the feature or show "Your plan allows 5".

### The cached copy

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SUBSCRIPTION_PERIOD_KINDS,
  localizedTextSchema,
  workspaceEntitlementsSchema,
} from '@omnivo/contracts';
import type { Redis } from 'ioredis';
import { z } from 'zod';

import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { REDIS, WITH_TENANT } from '../infra/tokens.js';
import { readWorkspacePlan, type TenantPlan } from './workspace-plan.js';

// The guard reads this on every member request, so it lives in Redis like the permissions. The
// row changes only when a plan is bought or moved (24b, 24d, the trial-to-Free sweep), and each of
// those deletes the key after its commit. Five minutes is how long a key an invalidation missed
// (Redis down at that moment) can stay wrong; the dates in it never go stale, because the status
// is worked out from them on every request.
const CACHE_TTL_SECONDS = 300;

// What Redis gives back is data from outside this process: parsed, never cast. A shape that no
// longer parses (an older deploy wrote it) is read again from the database
const cachedPlanSchema = z.object({
  periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
  plan: z.object({ code: z.string(), name: localizedTextSchema }).nullable(),
  accessEndsAt: z.iso.datetime().nullable(),
  graceEndsAt: z.iso.datetime().nullable(),
  chosenPlanCode: z.string().nullable(),
  entitlements: workspaceEntitlementsSchema,
});

// system-design §4.5's key format: every Redis key starts with the tenant
export function planCacheKey(tenantId: string): string {
  return `t:${tenantId}:plan`;
}

// Step 24a: a workspace's plan for the code that must not touch the database on every request:
// the EntitlementGuard, the sync push and the shop's checkout. A check that decides inside a
// transaction (a limit, an approval) reads the row itself with readWorkspacePlan instead, so it
// sees the row as it is under that transaction's locks.
@Injectable()
export class EntitlementService {
  private readonly logger = new Logger(EntitlementService.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
  ) {}

  async forTenant(tenantId: string): Promise<TenantPlan> {
    const key = planCacheKey(tenantId);
    const cached = await this.readCache(key);
    if (cached) return cached;
    const plan = await runWithTenant(tenantId, () => this.withTenant(readWorkspacePlan));
    await this.writeCache(key, plan);
    return plan;
  }

  // After the commit of every change to a subscription, never before: a request between the
  // delete and the commit would read the old row and keep it for five minutes
  async invalidate(tenantIds: readonly string[]): Promise<void> {
    if (tenantIds.length === 0) return;
    try {
      await this.redis.del(...tenantIds.map(planCacheKey));
    } catch (error) {
      this.logger.warn(`plan cache invalidation failed: ${String(error)}`);
    }
  }

  // Redis down: read the database. The cache is speed, not the truth
  private async readCache(key: string): Promise<TenantPlan | null> {
    try {
      const raw = await this.redis.get(key);
      if (raw === null) return null;
      const parsed = cachedPlanSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      this.logger.warn(`plan cache read failed: ${String(error)}`);
      return null;
    }
  }

  private async writeCache(key: string, plan: TenantPlan): Promise<void> {
    try {
      await this.redis.set(key, JSON.stringify(plan), 'EX', CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(`plan cache write failed: ${String(error)}`);
    }
  }
}
```

This is `PermissionService`'s pattern (step 6): one Redis key per workspace, `t:<tenant>:plan`, read on every
member write. What comes back from Redis is parsed with a schema, never cast; a shape that no longer parses (an
older deploy wrote it) is read again from the database.

The cache is short (5 minutes) and cleared after every change of a subscription (the sweep below, and 24b's
payments). `invalidate()` runs **after** the commit: deleting the key before it would let a request in between read
the old row and keep it for five more minutes. If Redis is down, every method falls back to the database: the cache
is speed, not the truth.

`forTenant()` takes the tenant id, not the current principal, because the shop's checkout has no member: it knows
only the shop's workspace.

### The guard

```ts
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { hasFeature, planFeatureOf, runsWhenReadOnly } from '@omnivo/contracts';

import { routeOf } from '../common/http/endpoint.js';
import { currentPrincipal } from '../common/tenant/tenant-context.js';
import { EntitlementService } from './entitlement.service.js';
import { planFeatureMissing, statusOf, workspaceReadOnly } from './workspace-plan.js';

// Step 24a (decision 5): what the workspace's plan lets it do, for every member route. It runs
// after PermissionGuard (app.module.ts's order), so a person without the permission hears that
// first, and a removed member gets 401 before anything about the plan is read.
//
// Which route needs which flag, and which writes still run while read only, come from the
// contracts (gating.ts), like a route's permission: there is no decorator to forget, and the
// OpenAPI file says the same as this guard.
@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(private readonly entitlements: EntitlementService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = routeOf(context);
    // Public, 'shop' and 'staff' routes belong to no member's plan. The shop's checkout checks the
    // plan itself (ShopOrdersService.place), and its other routes finish orders already placed
    if (route?.auth !== 'bearer') return true;
    // A read needs nothing from the plan: no cache read, no work
    const feature = planFeatureOf(route);
    if (route.method === 'GET' && feature === undefined) return true;

    const plan = await this.entitlements.forTenant(currentPrincipal().tenantId);
    // Read only first: a closed workspace hears "closed", never "your plan lacks POS", because
    // paying is what opens both
    if (statusOf(plan) === 'read_only' && !runsWhenReadOnly(route)) throw workspaceReadOnly();
    if (feature !== undefined && !hasFeature(plan.entitlements, feature)) {
      throw planFeatureMissing(feature);
    }
    return true;
  }
}
```

```diff
@@ -12,6 +12,8 @@ import { AuditModule } from './audit/audit.module.js';
 import { AuthGuard } from './auth/auth.guard.js';
 import { AuthMiddleware } from './auth/auth.middleware.js';
 import { AuthModule } from './auth/auth.module.js';
+import { BillingModule } from './billing/billing.module.js';
+import { EntitlementGuard } from './billing/entitlement.guard.js';
 import { BranchesModule } from './branches/branches.module.js';
 import { CustomFieldsModule } from './custom-fields/custom-fields.module.js';
 import { DashboardModule } from './dashboard/dashboard.module.js';
@@ -87,6 +89,8 @@ export class AppModule implements NestModule {
         PlansModule,
         // Step 23b: the team's sign-in, the team page and the platform's audit log
         StaffModule,
+        // Step 24a: each workspace's plan, its guard and the limits
+        BillingModule,
       ],
       controllers: [HealthController, ...(config.exposeDocs ? [DocsController] : [])],
       providers: [
@@ -95,6 +99,10 @@ export class AppModule implements NestModule {
         // Step 27a: "who" for the shop's server: its key, on the 'shop' routes only (→ 401)
         { provide: APP_GUARD, useClass: ShopKeyGuard },
         { provide: APP_GUARD, useClass: PermissionGuard },
+        // Step 24a: what the workspace's plan allows, on the 'bearer' routes only (→ 423 read only,
+        // 403 plan_feature_missing). After PermissionGuard: a removed member gets 401 and a person
+        // without the permission 403 first, before the plan is even read
+        { provide: APP_GUARD, useClass: EntitlementGuard },
         // Step 23a: "what may this staff member do", on the 'staff' routes only (→ 403). After
         // AuthGuard, which answered 401 when there was no staff token
         { provide: APP_GUARD, useClass: StaffGuard },
```

The guard is decision 5: one global guard that reads the gating lists of part 1. No route has a decorator for its
plan flag, so none can be forgotten, and the OpenAPI file says what the guard does.

- **Only `bearer` routes.** Public routes, the shop's server (`shop`) and the Admin console (`staff`) belong to no
  member's plan. The shop's checkout checks the plan in its own service (below).
- **A read with no flag costs nothing.** Most requests are reads; they return before the cache is even read.
- **Read only before the flag.** A read-only workspace on a plan without POS gets `workspace_read_only`, not
  `plan_feature_missing`: paying opens both, so "closed" is the more useful answer.
- **After `PermissionGuard`.** Nest runs global guards in the order they are listed. A removed member gets 401 and a
  person without the permission 403 before the plan is read. That keeps the answers honest (a cashier who may not
  set up registers hears that, not something about the plan) and saves the Redis read for requests that would fail
  anyway.

`BillingModule` is `@Global()`: the guard (in `AppModule`), the sync push and the shop's checkout all need
`EntitlementService`, and their modules should not have to import the billing module for it.

### The limits

```ts
import {
  type BillingUsage,
  limitOf,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
  withinLimit,
} from '@omnivo/contracts';
import {
  branches,
  invitations,
  invoices,
  memberships,
  posRegisters,
  tenantSettings,
} from '@omnivo/db';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';

import { getTenantId } from '../common/tenant/tenant-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import {
  planLimitReached,
  readWorkspacePlan,
  statusOf,
  workspaceReadOnly,
} from './workspace-plan.js';

// Step 24a (decision 5): the plan's limits. Each limit is counted by one function below, and the
// usage route (GET /billing/usage) and the checks use the same ones, so "5 of 5 users" on the
// screen and the refusal of a sixth can never count differently.

type Counter = (tx: Transaction) => Promise<number>;

async function countOf(query: Promise<{ count: number }[]>): Promise<number> {
  const [row] = await query;
  return row?.count ?? 0;
}

// The people now in the workspace (the owner too: an owner is a user of the plan)
export const countMembers: Counter = (tx) =>
  countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(memberships)
      .where(and(eq(memberships.tenantId, getTenantId()), isNull(memberships.deletedAt))),
  );

// And the open invitations: each is a seat promised to someone, so with 4 members and 1 open
// invitation a 5-user plan is full. Otherwise an owner could send 20 invitations to a 5-user plan
// and only find out when the sixth person clicks the link
async function countUsers(tx: Transaction): Promise<number> {
  const open = await countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(invitations)
      .where(
        and(
          eq(invitations.tenantId, getTenantId()),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      ),
  );
  return (await countMembers(tx)) + open;
}

// Archived ones do not count: archiving is how a workspace gets back under a smaller plan
const countBranches: Counter = (tx) =>
  countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(branches)
      .where(and(eq(branches.tenantId, getTenantId()), isNull(branches.archivedAt))),
  );

const countPosRegisters: Counter = (tx) =>
  countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(posRegisters)
      .where(and(eq(posRegisters.tenantId, getTenantId()), isNull(posRegisters.archivedAt))),
  );

// The workspace's time zone: the invoice limit counts its calendar month
async function zoneOf(tx: Transaction): Promise<string> {
  const [settings] = await tx
    .select({ timezone: tenantSettings.timezone })
    .from(tenantSettings)
    .where(eq(tenantSettings.tenantId, getTenantId()));
  return settings?.timezone ?? 'Asia/Dhaka';
}

// The instant this month began in that zone (midnight of the 1st there), in SQL with the
// database's clock, like posted_at itself. Compared in SQL too: a timestamp sent back to
// JavaScript as text and parsed again would be one more place for a time zone to slip
function monthStart(zone: string) {
  return sql`(date_trunc('month', now() AT TIME ZONE ${zone}) AT TIME ZONE ${zone})`;
}

// "2026-12", the month the usage route names
async function invoiceMonthOf(tx: Transaction): Promise<string> {
  const zone = await zoneOf(tx);
  // A raw query's rows are data the types know nothing about: parsed, like holds-permission.ts
  const [month] = z
    .array(z.object({ label: z.string() }))
    .parse(await tx.execute(sql`SELECT to_char(now() AT TIME ZONE ${zone}, 'YYYY-MM') AS label`));
  if (!month) throw new Error('The invoice month query returned no row');
  return month.label;
}

// Posted this month, by when it was posted, not by its date: an invoice dated last month and
// posted today is today's work, and a date typed by hand cannot move one out of the count. Every
// posted invoice counts, the shop's too; only a member's post is ever refused (InvoicesService)
async function countInvoices(tx: Transaction): Promise<number> {
  const zone = await zoneOf(tx);
  return countOf(
    tx
      .select({ count: sql<number>`count(*)::int` })
      .from(invoices)
      .where(
        and(eq(invoices.tenantId, getTenantId()), sql`${invoices.postedAt} >= ${monthStart(zone)}`),
      ),
  );
}

// A Record, so a fifth limit in plans.ts is a type error here until someone says how it counts
const COUNTERS: Record<PlanLimitKey, Counter> = {
  'limit.users': countUsers,
  'limit.branches': countBranches,
  'limit.pos_registers': countPosRegisters,
  'limit.invoices_per_month': countInvoices,
};

// Call inside the transaction that makes the row, before it makes it. Two things make this safe
// when two requests come at once:
// - the advisory lock: one per workspace and limit, held until the transaction ends, so the second
//   request waits here and then counts the first one's row. Without it both would count 4 of 5,
//   both pass, and the workspace would have 6. An advisory lock and not FOR UPDATE on the
//   subscription: omnivo_app may only read that row (decision 4), and FOR UPDATE needs UPDATE
// - the plan read in the same transaction (readWorkspacePlan), not from the cache: a plan that
//   was just made smaller counts from the moment it commits
//
// It refuses a read-only workspace too. The guard does that for member routes, but an invitation
// is accepted on a public route, which no guard of the plan sees.
//
// `count` replaces the limit's own counter where a route counts differently (joining counts the
// members only: the invitation being accepted was a seat already). Over the limit after a smaller
// plan, nothing is taken away; only a new row is refused (decision 9).
export async function assertWithinLimit(
  tx: Transaction,
  key: PlanLimitKey,
  { adding = 1, count = COUNTERS[key] }: { adding?: number; count?: Counter } = {},
): Promise<void> {
  const lock = `plan_limit:${getTenantId()}:${key}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`);
  const plan = await readWorkspacePlan(tx);
  if (statusOf(plan) === 'read_only') throw workspaceReadOnly();
  const limit = limitOf(plan.entitlements, key);
  // No limit: nothing to count
  if (limit === null) return;
  if (!withinLimit(limit, await count(tx), adding)) throw planLimitReached(key, limit);
}

// GET /billing/usage: every limit, how much of it is used, and the month invoices count
export async function usageOf(tx: Transaction): Promise<BillingUsage> {
  const plan = await readWorkspacePlan(tx);
  const items: BillingUsage['items'] = [];
  for (const key of PLAN_LIMIT_KEYS) {
    items.push({ key, used: await COUNTERS[key](tx), limit: limitOf(plan.entitlements, key) });
  }
  return { items, invoiceMonth: await invoiceMonthOf(tx) };
}
```

**One counter per limit.** The usage route and the checks call the same functions, so the screen's "5 of 5 users"
and the refusal of a sixth can never count differently. `COUNTERS` is a `Record<PlanLimitKey, Counter>`: a fifth
limit added to `plans.ts` is a type error here until someone writes how it counts.

**Users = members + open invitations (decision 32).** An open invitation is a seat promised to someone. If only
members counted, an owner on a 5-user plan could send 20 invitations and find out only when the sixth person
clicked the link. Expired, revoked and accepted invitations do not count.

**Branches and registers: only the ones not archived.** Archiving is how a workspace gets back under a smaller plan
(decision 9: nothing is archived for it; the owner chooses what to archive).

**Invoices: posted this month, by `posted_at`.** Not by the invoice's date: an invoice dated last month and posted
today is today's work, and a date typed by hand must not move an invoice out of the count. The month is the
calendar month in the workspace's time zone. `monthStart()` works it out in SQL (`date_trunc` on `now()` in that
zone, then back to an instant), and the comparison stays in SQL too. Sending a timestamp to JavaScript as text and
parsing it again would be one more place for a time zone to slip.

The raw query for the month's label is parsed with zod, like `holds-permission.ts`: `tx.execute()` returns rows the
types know nothing about.

**`assertWithinLimit()`.** It is called inside the transaction that makes the row, before the insert:

1. **An advisory lock** per workspace and limit (`plan_limit:<tenant>:limit.branches`), held until the transaction
   ends. Two requests at once: the second waits here, then counts the first one's row. Without the lock, both
   would count 4 of 5, both would pass, and the workspace would have 6 (decision 5). It is an advisory lock and not
   `FOR UPDATE` on the subscription row, because `FOR UPDATE` needs the `UPDATE` right, which `omnivo_app` does not
   have (decision 4).
2. **The plan read in the same transaction**, not from the cache. A plan made smaller counts from the moment it
   commits.
3. **Read only refused here too.** The guard refuses member writes, but an invitation is accepted on a public route
   (decision 38), and that path reaches this function.
4. **`null` = no limit**, so nothing is counted. In the trial every limit is `null`, so a trial pays only the lock.

`count` replaces the limit's own counter where a route counts differently (joining, below).

### The two routes

```ts
import { Controller, Inject } from '@nestjs/common';
import { type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { currentPrincipal } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../infra/tokens.js';
import { EntitlementService } from './entitlement.service.js';
import { usageOf } from './plan-limits.js';
import { workspacePlanAnswer } from './workspace-plan.js';

type Routes = typeof routes.billing;

// Step 24a: the workspace's plan, read by every member's app (the banners and the locked pages of
// 24c), and its usage, read by whoever may pay (core.billing.manage, in the contract)
@Controller()
export class BillingController {
  constructor(
    private readonly entitlements: EntitlementService,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
  ) {}

  // From the cache the guard fills, so the app's question on every page costs a Redis read. The
  // status and serverTime are worked out now, not cached
  @Endpoint(routes.billing.plan)
  async plan(): Promise<RouteResponse<Routes['plan']>> {
    return workspacePlanAnswer(await this.entitlements.forTenant(currentPrincipal().tenantId));
  }

  // In one transaction, with the plan read from the row (not the cache), like the limit checks
  @Endpoint(routes.billing.usage)
  usage(): Promise<RouteResponse<Routes['usage']>> {
    return this.withTenant(usageOf);
  }
}
```

```ts
import { Global, Module } from '@nestjs/common';

import { BillingController } from './billing.controller.js';
import { EntitlementGuard } from './entitlement.guard.js';
import { EntitlementService } from './entitlement.service.js';

// Step 24a: the plan's side of the API. Global, because the guard (AppModule), the sync push
// and the shop's checkout all ask EntitlementService, and none of their modules should need to
// import this one for it. The limit and approval checks need no service: they are functions on
// the caller's transaction (plan-limits.ts, workspace-plan.ts), so the worker's copies of those
// services use them too, without Redis.
@Global()
@Module({
  controllers: [BillingController],
  providers: [EntitlementService, EntitlementGuard],
  exports: [EntitlementService, EntitlementGuard],
})
export class BillingModule {}
```

`GET /billing/plan` answers from the cache: every page of the app (24c) asks it, so it costs a Redis read. The
status and `serverTime` are worked out at the moment of the answer. `GET /billing/usage` counts in one transaction
with the plan read from the row, like the checks. With the controller in place, the API's `contract.spec.ts` passes
again: the API now serves the `billing` group part 1 added.

### The limits in the services

```diff
@@ -23,6 +23,7 @@ import {
 import { and, asc, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
 
 import { AuthService } from '../auth/auth.service.js';
+import { assertWithinLimit, countMembers } from '../billing/plan-limits.js';
 import { audit, created } from '../common/audit/audit.js';
 import { isUniqueViolation } from '../common/db/pg-errors.js';
 import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
@@ -116,6 +117,9 @@ export class InvitationsService {
             ),
           );
         if (member) throw alreadyMember();
+        // Step 24a: an open invitation is a seat (plan-limits.ts), so the limit is checked here and
+        // not only when the person joins. After "already a member": that answer says more
+        await assertWithinLimit(tx, 'limit.users');
 
         // একই ইমেইলের মেয়াদ পেরোনো খোলা invitation বন্ধ করা — নাহলে partial unique index নতুনটা আটকাত,
         // আর admin-কে আগে পুরনোটা হাতে বাতিল করতে হতো। মেয়াদ আছে এমনটা থাকলে index-ই 409 দেয়
@@ -318,6 +322,15 @@ export class InvitationsService {
       .from(memberships)
       .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId)))
       .for('update');
+    // Step 24a: a person who is not a member now takes a seat. Counted by the members alone: this
+    // invitation was a seat already, but one sent before a smaller plan must not take the
+    // workspace over it. Also refuses a read-only workspace: this route is public, so no guard of
+    // the plan saw it. accept() deletes a new account made for it, as for any refusal here.
+    //
+    // A member already (joined another way meanwhile) takes no new seat. `?.`: no row at all is
+    // undefined, never null, so a person who was never a member takes a seat too
+    const alreadyIn = existing?.deletedAt === null;
+    if (!alreadyIn) await assertWithinLimit(tx, 'limit.users', { count: countMembers });
 
     let membershipId: string;
     if (!existing) {
```

**Inviting** checks `limit.users` after "already a member" (that answer tells the person more) and before the
invitation is inserted.

**Joining** counts the members alone (`countMembers`). The invitation being accepted was a seat already, so
"members + open invitations" would count this person twice and could refuse a join the invite was checked for. But
an invitation sent before the plan became smaller must not take the workspace over its new limit, so the members are
counted again. A person who is a member already (they joined another way in the meantime) takes no new seat, so
nothing is checked. `existing?.deletedAt === null` is true only for a row that exists and is not removed; with no row
it is `undefined`, never `null`. If the join is refused, `accept()` already deletes a new account made for it, as for
any other refusal there.

```diff
@@ -3,6 +3,7 @@ import type { Branch, BranchInput, BranchStatus } from '@omnivo/contracts';
 import { branches, devices, warehouses } from '@omnivo/db';
 import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
 
+import { assertWithinLimit } from '../billing/plan-limits.js';
 import { audit, created, diff } from '../common/audit/audit.js';
 import { isUniqueViolation } from '../common/db/pg-errors.js';
 import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
@@ -66,6 +67,8 @@ export class BranchesService {
     const tenantId = getTenantId();
     try {
       return await this.withTenant(async (tx) => {
+        // Step 24a: archived branches do not count, so archiving one makes room
+        await assertWithinLimit(tx, 'limit.branches');
         const [row] = await tx
           .insert(branches)
           .values({ tenantId, ...input, createdBy: currentPrincipal().userId })
@@ -184,6 +187,9 @@ export class BranchesService {
       const before = await this.lock(tx, id, true);
       if (before.version !== version) throw versionConflict();
       if (before.archivedAt === null) return toBranch(before);
+      // Step 24a: back in use, so it counts again. Checked only when it really comes back: a
+      // restore sent twice answers the restored branch, never "over the limit"
+      await assertWithinLimit(tx, 'limit.branches');
       const after = await this.write(tx, id, { archivedAt: null });
       await audit(tx, { action: 'branch.restored', entityType: 'branch', entityId: id });
       return toBranch(after);
```

```diff
@@ -16,6 +16,7 @@ import {
 import { devices, ledgerAccounts, posRegisters, posShifts, users, warehouses } from '@omnivo/db';
 import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
 
+import { assertWithinLimit } from '../billing/plan-limits.js';
 import { audit, created, diff } from '../common/audit/audit.js';
 import { isCheckViolation, isUniqueViolation } from '../common/db/pg-errors.js';
 import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
@@ -248,6 +249,8 @@ export class PosRegistersService {
   async create(input: PosRegisterInput): Promise<PosRegister> {
     try {
       return await this.withTenant(async (tx) => {
+        // Step 24a: archived registers do not count, so archiving one makes room
+        await assertWithinLimit(tx, 'limit.pos_registers');
         const warehouse = await this.activeWarehouse(tx, input.warehouseId);
         await this.checkAccounts(tx, input.accounts);
         await this.checkOverShort(tx, input.overShortAccountId);
@@ -343,6 +346,8 @@ export class PosRegistersService {
         }
         // Decision 33: only the device knows whether a sale of it still waits in its outbox
         if (archived && before.deviceId !== null) throw inUse();
+        // Step 24a: a register that comes back counts again
+        if (!archived) await assertWithinLimit(tx, 'limit.pos_registers');
         // Its warehouse may have been archived meanwhile: a register comes back to an active one
         const branchId = archived
           ? await this.branchOf(tx, before.warehouseId)
```

A branch and a register are checked when made and when restored. A restore is checked only when the row really comes
back: a restore sent twice answers with the restored row, never "over the limit".

```diff
@@ -37,6 +37,7 @@ import {
 import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
 import { z } from 'zod';
 
+import { assertWithinLimit } from '../billing/plan-limits.js';
 import { audit, created, diff } from '../common/audit/audit.js';
 import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
 import { decodeCursor, toPage } from '../common/pagination/cursor.js';
@@ -242,7 +243,13 @@ export class InvoicesService {
   }
 
   create(input: InvoiceInput): Promise<Invoice> {
-    return this.withTenant(async (tx) => this.read(tx, await this.createIn(tx, input)));
+    return this.withTenant(async (tx) => {
+      // Step 24a: a member's "Save and post" counts against the month's invoices. Only here and in
+      // post(), the member's two routes: createIn() is also a shop order's Delivered, which the
+      // plan never refuses (the goods are at the shopper's door), though it counts like any other
+      if (input.post) await assertWithinLimit(tx, 'limit.invoices_per_month');
+      return this.read(tx, await this.createIn(tx, input));
+    });
   }
 
   // Step 27b: the save (and the post, when asked) in the caller's transaction: create() above,
@@ -337,6 +344,9 @@ export class InvoicesService {
     input: { version: number; overrideCreditLimit: boolean; overrideBelowCost: boolean },
   ): Promise<Invoice> {
     return this.withTenant(async (tx) => {
+      // Step 24a: before the draft's lock, as in create(): every post takes the limit's lock first,
+      // so two posts can never each hold one lock and wait for the other's
+      await assertWithinLimit(tx, 'limit.invoices_per_month');
       const draft = await this.lockDraft(tx, id, input.version);
       await this.postAndLog(tx, draft, input.overrideCreditLimit, input.overrideBelowCost);
       return this.read(tx, id);
```

Only the member's two routes check the invoice limit: "Save and post" (`create` with `post: true`) and `post`.
`createIn()` is also a shop order's Delivered (step 27b), which is never refused: the goods are already at the
shopper's door. Its invoice still counts.

In `post()` the limit's lock comes **before** `lockDraft()`. Every post then takes the same locks in the same order
(the limit, then the invoice, then the numbering), so two posts can never each hold one lock and wait for the
other's.

### Approvals without the flag

```diff
@@ -8,6 +8,7 @@ import {
   type ApprovalRuleInput,
   type ApprovalRuleList,
   type DocumentApproval,
+  hasFeature,
   levelsFor,
   type NotificationType,
   type WaitingApprovalPage,
@@ -26,6 +27,7 @@ import { and, asc, desc, eq, inArray, isNull, ne, type SQL, sql } from 'drizzle-
 import { alias } from 'drizzle-orm/pg-core';
 import { z } from 'zod';
 
+import { readWorkspacePlan } from '../billing/workspace-plan.js';
 import { audit, created, diff } from '../common/audit/audit.js';
 import { isForeignKeyViolation, isUniqueViolation } from '../common/db/pg-errors.js';
 import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
@@ -203,7 +205,12 @@ export class ApprovalsService {
     const tenantId = getTenantId();
     const me = currentPrincipal().userId;
     const target = APPROVAL_TARGETS[document];
-    const levels = levelsFor(await this.levelRows(tx, document), amount);
+    // Step 24a: with the plan's approvals off, no level applies, so the round is approved at once
+    // and the document goes on (a bill or a payment is posted). The levels stay saved for when the
+    // flag comes back; only setting them is closed (gating.ts). Without this, a document would
+    // wait for ever for a round its workspace may no longer set up
+    const approvals = hasFeature((await readWorkspacePlan(tx)).entitlements, 'feature.approvals');
+    const levels = approvals ? levelsFor(await this.levelRows(tx, document), amount) : [];
     const { owner } = await this.myRoles(tx);
     const now = new Date();
 
```

Part 1 closed only the levels' setting. Here, `submit()` treats a workspace without `feature.approvals` as having
no levels: the round is approved at once and the document goes on (a bill or a supplier payment is posted, as
step 17c does when no level applies). The saved levels are not deleted; they apply again when the flag comes back.
Without this, a bill submitted on the Free plan would wait for ever for a round its workspace may no longer set up.

### The sign-up keeps the chosen plan

```diff
@@ -647,6 +647,11 @@ export class AuthService {
   ): Promise<{ tenantId: string }> {
     const { userId } = identity;
     return this.db.transaction(async (tx) => {
+      // Step 24a: the plan the website's button named, for the trigger on tenants (migration 0095)
+      // that starts the trial. Transaction-local (true), set before the insert the trigger runs in.
+      // '' when there is none: the trigger reads '' as no plan, and a pooled connection never
+      // carries a value from another sign-up, because the setting ends with this transaction
+      await tx.execute(sql`SELECT set_config('app.chosen_plan_code', ${input.plan ?? ''}, true)`);
       const [tenant] = await tx
         .insert(tenants)
         .values({ name: input.companyName, slug: input.workspaceSlug })
```

The trigger of part 2 reads `app.chosen_plan_code` when it makes the trial row. The sign-up sets it just before the
insert into `tenants`, in the same transaction. `true` makes it transaction-local: it ends with the commit, so a
pooled connection never carries one sign-up's plan into the next. With no plan it sets `''`, which the trigger reads
as none. The value was already checked by the contract (`planCodeSchema`, part 1), and the trigger turns anything
that is still not a code into `NULL`.

### The shop stops taking orders

```diff
@@ -916,6 +916,9 @@ export const ERROR_CODES = [
   'plan_feature_missing',
   'plan_limit_reached',
   'workspace_read_only',
+  // Step 24a.3: the shop's checkout, while the workspace is read only or its plan has no online
+  // shop (422; the shop's own routes know only their few statuses). Browsing still works
+  'shop_not_taking_orders',
 ] as const;
 
 export type ErrorCode = (typeof ERROR_CODES)[number];
```

```diff
@@ -9382,6 +9382,8 @@ export const en = {
       'Your plan allows {{limit}} of these. Archive one, or ask the workspace owner for a bigger plan.',
     workspace_read_only:
       'This workspace is read only because its plan has ended. You can still read and export. The owner can pay on Plan and billing to open it again.',
+    // The shopper reads this, not the owner: it says nothing about plans or payments
+    shop_not_taking_orders: 'This shop is not taking orders right now. Please try again later.',
   } satisfies Record<ErrorCode, string>,
   ui: {
     dataTable: {
```

```diff
@@ -8677,6 +8677,7 @@ export const bn: Messages = {
       'আপনার plan-এ এর {{limit}}টা পর্যন্ত চলে। একটা আর্কাইভ করুন, বা ওয়ার্কস্পেসের মালিককে বড় plan নিতে বলুন।',
     workspace_read_only:
       'Plan শেষ হয়ে গেছে, তাই এই ওয়ার্কস্পেস এখন শুধু পড়া যায়। পড়া আর export চলবে। মালিক Plan and billing থেকে টাকা দিলে আবার খুলবে।',
+    shop_not_taking_orders: 'এই শপ এখন অর্ডার নিচ্ছে না। একটু পরে আবার চেষ্টা করুন।',
   },
   ui: {
     dataTable: {
```

```diff
@@ -2,6 +2,7 @@ import { Inject, Injectable } from '@nestjs/common';
 import {
   compareMoney,
   type ErrorCode,
+  hasFeature,
   type LanguageCode,
   maskPhone,
   type PublicOrderPlaced,
@@ -29,6 +30,8 @@ import {
 import { and, asc, eq, gt, inArray, ne, sql } from 'drizzle-orm';
 import { z } from 'zod';
 
+import { EntitlementService } from '../../billing/entitlement.service.js';
+import { statusOf } from '../../billing/workspace-plan.js';
 import { AppError, notFound } from '../../common/http/app-error.js';
 import type { Transaction } from '../../common/tenant/with-tenant.js';
 import type { Config } from '../../config.js';
@@ -157,6 +160,7 @@ export class ShopOrdersService {
     private readonly limits: ShopLimits,
     private readonly accounts: GatewayAccounts,
     private readonly pages: PaymentPages,
+    private readonly entitlements: EntitlementService,
     @Inject(CONFIG) private readonly config: Config,
   ) {
     this.mediaUrl = config.storefront.mediaUrl;
@@ -177,6 +181,17 @@ export class ShopOrdersService {
       });
     }
 
+    // The shop's workspace, for the two questions the shop's role may not ask itself: the plan
+    // and the gateway account. Both are read as omnivo_app, before the order's transaction
+    const tenantId = await this.shopDb.read(host, (_tx, scope) => Promise.resolve(scope.tenantId));
+    // Step 24a (decision 8): a read-only workspace, or a plan with no online shop, takes no new
+    // order. Browsing, the orders already placed, their payments and their couriers go on: only
+    // this route starts new work. From the cache, so a busy shop does not read the row per order
+    const plan = await this.entitlements.forTenant(tenantId);
+    if (statusOf(plan) === 'read_only' || !hasFeature(plan.entitlements, 'feature.storefront')) {
+      throw refused(422, 'shop_not_taking_orders', 'The shop is not taking orders now.');
+    }
+
     const token = newToken();
     const orderTokenHash = tokenHash(token);
     const code = newCode();
@@ -184,11 +199,7 @@ export class ShopOrdersService {
     // Step 27d: the gateway account, before the order's transaction. It is read as omnivo_app (the
     // shop's role may not), and the try's row copies its provider and mode. null: online payment
     // cannot be taken now, which the transaction below refuses
-    const account = online
-      ? await this.shopDb
-          .read(host, (_tx, scope) => Promise.resolve(scope.tenantId))
-          .then((tenantId) => this.accounts.open(tenantId))
-      : null;
+    const account = online ? await this.accounts.open(tenantId) : null;
 
     const placed = await this.shopDb.orders(host, async (tx, scope) => {
       const settings = await checkoutSettingsOf(tx, scope);
```

Decision 8 says a read-only shop takes no new orders. A plan without `feature.storefront` (the Free plan, say) takes
none either: the shop's setup routes are closed for it, and an open shop must not go on selling on a plan that does
not include one.

`place()` already read the shop's workspace before its transaction for online orders (the gateway account, step
27d). Now it reads it for every order, asks the cached plan, and refuses with `shop_not_taking_orders` (decision 34)
before any database work. It is 422, because the shop's own routes know only a few statuses (`server/orders.ts`),
and its words speak to the shopper: "This shop is not taking orders right now." They say nothing about plans or
payments, which are the owner's business.

Only Confirm Order is refused. Browsing, the phone code of an order already placed, the payment's return, "Pay on
delivery", tracking, and the couriers' webhooks go on: those finish orders a shopper already placed.

```diff
@@ -46,7 +46,9 @@ export type ShopRefusalCode =
   // is reused: the shop stopped taking the method the button asks for
   | 'shop_payment_no_order'
   | 'shop_payment_tries_used'
-  | 'shop_payment_settled';
+  | 'shop_payment_settled'
+  // Step 24a: the workspace is read only, or its plan has no online shop (Confirm Order only)
+  | 'shop_not_taking_orders';
 
 // Step 27d: what the two buttons on /checkout/paid may be refused with. Their own lists, as for
 // verifyCode(): "Pay on delivery" never uses up tries, so it has no reason to get that refusal
```

```diff
@@ -39,6 +39,8 @@ const REFUSALS = {
   shop_payment_no_order: [404, 'No online order waits for its payment in this browser.'],
   shop_payment_tries_used: [422, 'This order has used all its tries.'],
   shop_payment_settled: [409, 'The order is paid, or it is cash on delivery now.'],
+  // Step 24a: the API's answer while the shop's workspace takes no new orders
+  shop_not_taking_orders: [422, 'The shop is not taking orders now.'],
 } as const satisfies Record<ShopRefusalCode, readonly [ProblemStatus, string]>;
 
 // Step 27d: exported for the payment routes (server/payments.ts), which answer the same way
```

```diff
@@ -100,6 +100,9 @@ export function createApiSource(api: ShopApi): ShopSource {
           // Step 27c: without it here, the API's 422 would be a mistake (internal_error), and the
           // shopper would never learn to take the code out
           'shop_coupon_used_by_phone',
+          // Step 24a: the shop's workspace takes no new orders now (read only, or no online shop
+          // on its plan). The form says so above the button, like the orders-per-hour limit
+          'shop_not_taking_orders',
         ],
         'place order',
       );
```

```diff
@@ -74,7 +74,7 @@ export function checkoutWords({ t, money }: ShopLocale, settings: ShopCheckoutSe
     removedOne: t('shop.cart.removed', { count: 1, replace: { count: '{{count}}' } }),
     removedOther: t('shop.cart.removed', { count: 2, replace: { count: '{{count}}' } }),
     // The error codes the checkout can show: the form's own checks, the order route's refusals
-    // and the promo box. 21 sentences, not the 400 of `errors.*`. `satisfies`: each key must be
+    // and the promo box. 22 sentences, not the 400 of `errors.*`. `satisfies`: each key must be
     // a real error code, so a typo is a type error, not a missing sentence
     errors: {
       required: t('errors.required'),
@@ -100,6 +100,8 @@ export function checkoutWords({ t, money }: ShopLocale, settings: ShopCheckoutSe
       // Step 27c: the quote's "every use is taken", and Confirm Order's "this phone had it"
       shop_coupon_used_up: t('errors.shop_coupon_used_up'),
       shop_coupon_used_by_phone: t('errors.shop_coupon_used_by_phone'),
+      // Step 24a: Confirm Order while the shop takes no new orders
+      shop_not_taking_orders: t('errors.shop_not_taking_orders'),
     } satisfies Partial<Record<ErrorCode, string>>,
   };
 }
```

The shop knows each refusal it may get by name (step 26c). A code not on the place-order list would be taken as a
mistake on one side and shown as "Something went wrong". So the new code joins the list of refusals, gets its
status in `REFUSALS` (the `satisfies` there makes it a type error until it does), joins the place-order route's
codes in the API source, and gets its sentence in the checkout's words. The checkout form already shows any code
it does not tie to a field above the button, like the orders-per-hour limit, so nothing else changes. The mock
source never sends it: a mock shop has no plan.

### The sync push waits while read only

```diff
@@ -21,6 +21,8 @@ import { posReturns, syncCommands } from '@omnivo/db';
 import { and, eq, sql } from 'drizzle-orm';
 import { z } from 'zod';
 
+import { EntitlementService } from '../billing/entitlement.service.js';
+import { statusOf } from '../billing/workspace-plan.js';
 import { isUniqueViolation } from '../common/db/pg-errors.js';
 import { AppError } from '../common/http/app-error.js';
 import { getTenantId, runFromDevice } from '../common/tenant/tenant-context.js';
@@ -123,6 +125,7 @@ export class SyncPushService {
     private readonly posSales: PosSalesService,
     private readonly posShifts: PosShiftsService,
     private readonly posReturns: PosReturnsService,
+    private readonly entitlements: EntitlementService,
   ) {}
 
   async push(input: z.output<typeof syncPushInputSchema>): Promise<SyncPush> {
@@ -138,15 +141,26 @@ export class SyncPushService {
     });
     // The person's roles of now (decision 17), read once for the batch: one request is one moment
     const access = await this.permissions.ofCurrentUser();
+    // Step 24a: and whether the workspace is read only, once for the batch too. The guard let this
+    // route through (gating.ts), because the push decides per command
+    const plan = await this.entitlements.forTenant(getTenantId());
+    const readOnly = statusOf(plan) === 'read_only';
     const results: SyncResult[] = [];
     for (const pushed of input.commands) {
       // One after the other, never in parallel: an order may need the customer before it
-      results.push(await runFromDevice(device.id, () => this.run(device, access, pushed)));
+      results.push(
+        await runFromDevice(device.id, () => this.run(device, access, readOnly, pushed)),
+      );
     }
     return { results, serverTime: new Date().toISOString() };
   }
 
-  private async run(device: DeviceRow, access: Access, pushed: PushedCommand): Promise<SyncResult> {
+  private async run(
+    device: DeviceRow,
+    access: Access,
+    readOnly: boolean,
+    pushed: PushedCommand,
+  ): Promise<SyncResult> {
     // A command the server cannot read is refused alone, and keeps no answer (decision 24): the
     // same bytes always get the same refusal
     if (!isSyncCommandType(pushed.type)) {
@@ -171,6 +185,14 @@ export class SyncPushService {
       // Sent before: answered from what was kept. Even from another device of the workspace (its
       // ids are its own, so only a bug sends one): the answer is still the true one.
       if (stored) return this.answerFrom(tx, device, stored);
+      // Step 24a (decision 8): while read only, a customer or an order made offline waits. Its
+      // refusal is not kept (like a command the server cannot read), so the same command sent
+      // again after the owner pays is taken: Retry on the Sync page then works with no new id.
+      // The POS's work is never refused, as for a permission: the money is in the drawer. After
+      // the stored answer: a command taken before the workspace closed still gets its true answer
+      if (readOnly && !DONE_AT_THE_COUNTER.has(command.type)) {
+        return refused(command.id, { code: 'workspace_read_only' });
+      }
 
       let notices: SyncNotice[];
       try {
```

The guard lets `/sync/push` through while read only (part 1's list), because the push decides per command:

- **The POS's commands are always taken** (`DONE_AT_THE_COUNTER`), for the same reason as for a permission: the
  customer paid and the money is in the drawer. Refusing would only leave the sale out of the books.
- **A customer or an order made offline is refused with `workspace_read_only`.** The refusal is **not kept** in
  `sync_commands` (decision 35), like a command the server cannot read. A kept refusal would be the answer for ever:
  the device would send the same command after the owner paid and get the same "no". Not kept, the same command
  sent again is judged again, so Retry on the Sync page works with no new id.
- **After the stored answer.** A command the server took before the workspace closed (its answer was lost on the
  way) still gets its true answer, "accepted".

The plan is read once for the batch, from the cache, like the person's permissions: one request is one moment.

### Scheduled reports skip a run

```diff
@@ -1,7 +1,9 @@
 import { Inject, Injectable, Logger } from '@nestjs/common';
+import { hasFeature } from '@omnivo/contracts';
 import { type Db, reportSchedules, tenantSettings } from '@omnivo/db';
 import { and, asc, eq, lte } from 'drizzle-orm';
 
+import { readWorkspacePlan, statusOf } from '../billing/workspace-plan.js';
 import { emit } from '../common/outbox/outbox.js';
 import { getTenantId, runWithTenant } from '../common/tenant/tenant-context.js';
 import type { WithTenant } from '../common/tenant/with-tenant.js';
@@ -77,6 +79,22 @@ export class ReportScheduleSweep {
         .where(eq(tenantSettings.tenantId, getTenantId()));
       if (!settings) throw new Error(`tenant_settings row missing for tenant ${row.tenantId}`);
       const { runAt, nextRunAt } = catchUp(whenOf(row), settings.timeZone, row.nextRunAt, now);
+      // Step 24a: no email while the plan has no scheduled reports or the workspace is read only.
+      // The run is skipped, not kept: next_run_at still moves on, so a workspace that pays again
+      // gets its next email on time, not a pile of the ones it missed. last_run_at stays, so the
+      // schedules page's "Last sent" is still the truth. Nothing about the schedule changes: it
+      // was not paused by a person, and it comes back by itself with the flag
+      const plan = await readWorkspacePlan(tx);
+      if (
+        statusOf(plan, now) === 'read_only' ||
+        !hasFeature(plan.entitlements, 'feature.scheduled_reports')
+      ) {
+        await tx
+          .update(reportSchedules)
+          .set({ nextRunAt })
+          .where(and(eq(reportSchedules.tenantId, getTenantId()), eq(reportSchedules.id, row.id)));
+        return false;
+      }
       await emit(tx, 'report.schedule_due', {
         scheduleId: row.id,
         runAt: runAt.toISOString(),
```

Part 1 closed making and resuming a schedule. The sweep (step 21c) still finds the schedules that are due; while
the flag is off or the workspace is read only, it does not hand the run over (decision 36). It still moves
`next_run_at` on, so a workspace that pays again gets its next email on time, not a pile of the ones it missed.
`last_run_at` stays, so the schedules page's "Last sent" stays true. The schedule itself does not change: a person
did not pause it, and it comes back by itself with the flag.

The plan is read in the sweep's own transaction (`readWorkspacePlan`), as `omnivo_app` in that workspace, so the
worker needs no cache. The status uses the sweep's one clock (`now`), like the rest of the sweep.

### Ended trials move to the Free plan

```ts
import { Injectable, Logger } from '@nestjs/common';
import {
  compareMoney,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  planSnapshotSchema,
} from '@omnivo/contracts';
import { planReleases, tenantSubscriptions } from '@omnivo/db';
import { and, desc, eq, lte, sql } from 'drizzle-orm';

import { PlatformDb } from '../platform/platform-db.js';
import { EntitlementService } from './entitlement.service.js';

// The Free plan of a release: a plan (not an add-on) that costs ৳0 a month and is bought on the
// website, not through a call. The first one in the release's order, if the team made two. A
// release without one has no Free plan, and an ended trial then runs into its grace days
// (decision 7). The amount is compared as money (compareMoney), never as text: "0", "0.00" and
// "0.0000" are all ৳0
export function freePlanOf(snapshot: PlanSnapshot): PlanSnapshotProduct | null {
  return (
    snapshot.products.find(
      (product) =>
        product.type === 'plan' &&
        !product.contactSales &&
        product.prices.some(
          (price) => price.interval === 'month' && compareMoney(price.amount, '0') === 0,
        ),
    ) ?? null
  );
}

// Step 24a (decision 7): every hour, the trials that have ended move to the Free plan of the
// newest release. Provided by WorkerModule only.
//
// The status never waits for this job (decision 6): an ended trial is "past due" from its end, by
// its dates, whether this ran or not. So the hour does not matter, and a sweep that fails is the
// next one. What the job changes is what the workspace has after that: on the Free plan it is
// active again, with the Free plan's flags and limits, and it never becomes read only.
//
// It runs as omnivo_platform (PlatformDb), the only role that may write a subscription (decision
// 4), with the cross-workspace policies 0095 gave it: one UPDATE moves every ended trial, with
// no tenant context to set per row.
@Injectable()
export class FreePlanSweep {
  private readonly logger = new Logger(FreePlanSweep.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly entitlements: EntitlementService,
  ) {}

  // The number of workspaces moved
  async run(now: Date = new Date()): Promise<number> {
    const moved = await this.platformDb.staff(async (tx) => {
      const [release] = await tx
        .select({ number: planReleases.number, snapshot: planReleases.snapshot })
        .from(planReleases)
        .orderBy(desc(planReleases.number))
        .limit(1);
      // No release yet (a new server): nothing to move to
      if (!release) return [];
      // The column's type says PlanSnapshot, but the JSON was written by another version of the
      // code: checked, never trusted. A release this code cannot read moves nobody, and says so
      const snapshot = planSnapshotSchema.safeParse(release.snapshot);
      if (!snapshot.success) {
        this.logger.warn(`release ${String(release.number)}: snapshot not readable, no move`);
        return [];
      }
      const free = freePlanOf(snapshot.data);
      if (!free) return [];
      // Its own ৳0 month price, which the subscription keeps like a bought one
      const price = free.prices.find(
        (candidate) => candidate.interval === 'month' && compareMoney(candidate.amount, '0') === 0,
      );

      return tx
        .update(tenantSubscriptions)
        .set({
          periodKind: 'free',
          planProductId: free.id,
          planPriceId: price?.id ?? null,
          releaseNumber: release.number,
          planCode: free.code,
          planNameEn: free.name.en,
          planNameBn: free.name.bn,
          // What the Free plan gives as this release says it, kept with the row (decision 3)
          entitlements: free.entitlements,
          // The free period began when the trial ended, not when this job happened to run. The
          // right-hand side of SET reads the row as it was before this UPDATE
          periodStartedAt: sql`${tenantSubscriptions.accessEndsAt}`,
          // A free plan never ends, so it has no grace either (the table's dates_check)
          accessEndsAt: null,
          graceEndsAt: null,
          updatedAt: now,
          // The system, not a staff member
          updatedBy: null,
          version: sql`${tenantSubscriptions.version} + 1`,
        })
        .where(
          and(
            eq(tenantSubscriptions.periodKind, 'trial'),
            lte(tenantSubscriptions.accessEndsAt, now),
          ),
        )
        .returning({ tenantId: tenantSubscriptions.tenantId });
    });
    // After the commit (PlatformDb's transaction has ended here): their cached rows still say
    // "trial", and would for five more minutes
    await this.entitlements.invalidate(moved.map((row) => row.tenantId));
    return moved.length;
  }
}
```

```diff
@@ -53,6 +53,9 @@ export const PENDING_ORDER_SWEEP = 'storefront-orders.sweep';
 // Step 28a: every 15 minutes, ask the couriers about the parcels on their way (decision 9)
 export const SHIPMENT_POLL = 'storefront-shipments.poll';
 
+// Step 24a: every hour, move the trials that ended to the Free plan (decision 7)
+export const FREE_PLAN_SWEEP = 'subscriptions.free-plan-sweep';
+
 // What a job carries: the outbox row minus its bookkeeping. The job name is the event type.
 // Redis is data from outside this process, so the worker checks this shape before using it.
 export const eventJobDataSchema = z.object({
@@ -170,6 +173,16 @@ export class Queues implements OnApplicationShutdown {
     );
   }
 
+  // Step 24a: the same, for the trial-to-Free sweep. Hourly is enough: the status follows the
+  // dates without it, so a trial that ended at 10:01 is in its grace until the sweep moves it
+  async scheduleFreePlanSweep(): Promise<void> {
+    await this.queues.jobs.upsertJobScheduler(
+      'subscriptions-free-plan-sweep',
+      { every: HOUR_MS },
+      { name: FREE_PLAN_SWEEP },
+    );
+  }
+
   async onApplicationShutdown(): Promise<void> {
     await Promise.all(QUEUE_NAMES.map((name) => this.queues[name].close()));
   }
```

```diff
@@ -8,6 +8,7 @@ import {
 import type { OutboxEventType } from '@omnivo/db';
 import { type Job, UnrecoverableError, Worker } from 'bullmq';
 
+import { FreePlanSweep } from '../billing/free-plan-sweep.js';
 import {
   type OutboxEvent,
   outboxPayloadSchemas,
@@ -26,6 +27,7 @@ import { OutboxRelay } from './outbox-relay.js';
 import {
   eventJobDataSchema,
   type EventJobData,
+  FREE_PLAN_SWEEP,
   isOutboxEventType,
   OUTBOX_CLEANUP,
   PENDING_ORDER_SWEEP,
@@ -54,6 +56,7 @@ export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutd
     private readonly reportSweep: ReportScheduleSweep,
     private readonly orderSweep: PendingOrderSweep,
     private readonly shipmentPoll: ShipmentPoll,
+    private readonly freePlanSweep: FreePlanSweep,
   ) {}
 
   async onApplicationBootstrap(): Promise<void> {
@@ -73,6 +76,7 @@ export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutd
     await this.queues.scheduleReportSweep();
     await this.queues.schedulePendingOrderSweep();
     await this.queues.scheduleShipmentPoll();
+    await this.queues.scheduleFreePlanSweep();
   }
 
   // close() stops taking new jobs and waits for the running ones, before the database closes
@@ -110,6 +114,12 @@ export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutd
       if (asked > 0) this.logger.log(`parcels: asked the couriers about ${String(asked)}`);
       return;
     }
+    // Step 24a: like the sweeps, no retries of its own; the next one is an hour later
+    if (job.name === FREE_PLAN_SWEEP) {
+      const moved = await this.freePlanSweep.run();
+      if (moved > 0) this.logger.log(`subscriptions: ${String(moved)} ended trials on Free`);
+      return;
+    }
     // A job we cannot read will never become readable: no retries
     if (!isOutboxEventType(job.name)) throw new UnrecoverableError(`Unknown job ${job.name}`);
     const data = eventJobDataSchema.safeParse(job.data);
```

```diff
@@ -2,6 +2,8 @@ import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '
 import { createDb, type Db } from '@omnivo/db';
 import { Redis } from 'ioredis';
 
+import { EntitlementService } from '../billing/entitlement.service.js';
+import { FreePlanSweep } from '../billing/free-plan-sweep.js';
 import { createWithTenant } from '../common/tenant/with-tenant.js';
 import { DocumentEmailHandler } from '../documents/email.handler.js';
 import { DocumentFileHandler } from '../documents/file.handler.js';
@@ -21,6 +23,7 @@ import {
   WITH_TENANT,
 } from '../infra/tokens.js';
 import { PostingService } from '../journal/posting.service.js';
+import { PlatformDb } from '../platform/platform-db.js';
 import { createGateway } from '../payments/create-gateway.js';
 import { LowStockHandler } from '../inventory/low-stock.handler.js';
 import { StockBooksService } from '../inventory/stock-books.service.js';
@@ -165,8 +168,9 @@ export class WorkerModule implements OnApplicationShutdown {
         SalesOrdersService,
         ProductsService,
         // What those services ask for. CreditService and BalanceAccess read a member's permissions,
-        // which the shop's sales order never asks (no member; 'storefront_order' skips it), so this
-        // Redis client is never used here: lazyConnect, and it never opens a connection
+        // which the shop's sales order never asks (no member; 'storefront_order' skips it), so the
+        // Redis client below is not used for them: lazyConnect, it connects only when asked (step
+        // 24a's sweep does, to clear the plans it changed)
         CreditService,
         BalanceAccess,
         PermissionService,
@@ -211,6 +215,12 @@ export class WorkerModule implements OnApplicationShutdown {
             config.websitePurge === null ? null : new CloudflarePurger(config.websitePurge),
         },
         WebsitePurgeRunner,
+        // Step 24a: the hourly trial-to-Free sweep. It writes as omnivo_platform (PlatformDb, on
+        // the jobs' pool, which may become that role) and clears the moved workspaces' cached plan
+        // (EntitlementService, on the Redis client above)
+        PlatformDb,
+        EntitlementService,
+        FreePlanSweep,
       ],
     };
   }
```

Decision 7: when a trial ends, the workspace moves to the Free plan of the newest release, if there is one.

**`freePlanOf()`** finds it (decision 37): a `plan` (not an add-on), not "contact sales", with a ৳0 month price. The
amount is compared as money (`compareMoney`), never as text: "0", "0.00" and "0.0000" are all ৳0. The first such
plan in the release's order wins. A release with none has no Free plan, and an ended trial runs into its grace days,
then read only.

**One UPDATE as `omnivo_platform`.** It is the only role that may write a subscription (decision 4), and part 2 gave
it policies that see every workspace's row, so one statement moves every ended trial with no tenant context to set
per row. It copies the plan's product, price, release, code, names and rows from the release (decision 3: the
workspace keeps what the Free plan gave that day). `period_started_at` becomes the trial's end, not the time the job
ran: the right-hand side of `SET` reads the row as it was before the update. The dates become `NULL`, because a free
plan never ends (part 2's `period_check` and `dates_check` insist).

**The snapshot is parsed.** The column's type says `PlanSnapshot`, but the JSON was written by whatever code
published that release. A release this code cannot read moves nobody, and the log says so.

**Why hourly is enough.** The status never waits for this job (decision 6). A trial that ended at 10:01 is past due
by its dates at 10:01, with every feature still on, and the sweep moves it some time in the next hour. A sweep that
fails is simply the next one.

**After the commit,** the moved workspaces' cached plans are cleared; otherwise they would still say "trial" for up
to five minutes.

The worker gets `PlatformDb` (its job pool connects as `omnivo_app`, which migration 0091 lets become
`omnivo_platform`) and `EntitlementService` (on the worker's Redis client, which until now never connected; the
comment there says so now).

### Check part 3

```bash
pnpm turbo build --filter='./packages/*'
pnpm typecheck
pnpm --filter @omnivo/api test
pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/shop test
pnpm --filter @omnivo/contracts gen:openapi
pnpm exec eslint apps/api/src/billing apps/api/src/sync apps/api/src/worker apps/shop/src
```

Every workspace type-checks. The API's unit tests pass, `contract.spec.ts` included (307). The contracts' tests pass
(758), and the shop's (274). `gen:openapi` adds `shop_not_taking_orders` to the error codes.

The existing integration suites of the code this part touched still pass (sign-up, invitations, branches, sync push:
77 tests): in a trial every limit is `null` and every flag is on, so nothing they do is refused. Part 4 adds the
tests for the refusals themselves.

<!-- PART 24a.4 -->

## Part 4: The API's tests

Part 3 was only type-checked, and the existing suites passed because a trial refuses nothing. This part runs every
refusal against a real database. One new integration file tests the plan's own code (the trial, the two routes, the
guard, the branch and user limits, the sweep), one new tenant-leak file tests who may read and write the table, and
the other limits and checks get a test in the file of their own module, which already has the workspace they need:
registers in the POS file, invoices in the invoices file, and so on.

No bug turned up in part 3's code. Three "break it on purpose" checks were run (below), and each was caught.

### Putting a workspace on a plan in a test

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  GRACE_DAYS,
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanEntitlement,
  type PlanFlagKey,
  type PlanLimitKey,
} from '@omnivo/contracts';
import type postgres from 'postgres';

import { EntitlementService } from '../billing/entitlement.service.js';

// Step 24a: puts a workspace on a plan for a test. Paying (24b) and the console (24d) are what
// will move a subscription; until they exist nothing in the API writes one but the trial's
// trigger and the trial-to-Free sweep. So the tests write the row as the superuser, the way the
// order tests write stock_balances: the row is the input here, not what is being tested.

const DAY_MS = 24 * 60 * 60 * 1000;

// A plan product, its month price and a release, made as the superuser. A paid or free row must
// name all three (the table's foreign keys and its plan guard), but what the workspace may do
// comes from the row's own entitlements, so one product serves every test. The release is empty:
// a sweep that reads it finds no Free plan and moves nobody
export interface TestPlan {
  productId: string;
  priceId: string;
  releaseNumber: number;
  code: string;
}

export async function makeTestPlan(sql: postgres.Sql, code = 'business'): Promise<TestPlan> {
  const [product] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order)
    VALUES (gen_random_uuid(), ${code}, 'plan', 'Business', 'For a growing firm',
            (SELECT coalesce(max(sort_order), 0) + 1 FROM plan_products))
    RETURNING id`;
  if (!product) throw new Error('no plan product made');
  const [price] = await sql<{ id: string }[]>`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES (gen_random_uuid(), ${product.id}, 'month', 2500)
    RETURNING id`;
  if (!price) throw new Error('no plan price made');
  const [release] = await sql<{ number: number }[]>`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), (SELECT coalesce(max(number), 0) + 1 FROM plan_releases),
            '{"format": 1, "products": []}')
    RETURNING number`;
  if (!release) throw new Error('no plan release made');
  return { productId: product.id, priceId: price.id, releaseNumber: release.number, code };
}

// The rows a plan gives: the flags named, and the limits named with their numbers (null = no
// limit). A limit left out is 0, as limitOf() reads it
export function entitlementsOf({
  flags = [],
  limits = {},
}: {
  flags?: readonly PlanFlagKey[];
  limits?: Partial<Record<PlanLimitKey, number | null>>;
}): PlanEntitlement[] {
  return [
    ...flags.map((key) => ({ key, limit: null })),
    // In the contracts' order, so the key keeps its type (Object.entries would make it a string)
    ...PLAN_LIMIT_KEYS.flatMap((key) => {
      const limit = limits[key];
      return limit === undefined ? [] : [{ key, limit }];
    }),
  ];
}

// Every flag and no limit, as a trial has, with the given limits in their place
export function everythingWith(
  limits: Partial<Record<PlanLimitKey, number | null>> = {},
): PlanEntitlement[] {
  const none: Partial<Record<PlanLimitKey, null>> = {};
  for (const key of PLAN_LIMIT_KEYS) none[key] = null;
  return entitlementsOf({ flags: PLAN_FLAG_KEYS, limits: { ...none, ...limits } });
}

export type PlanState =
  // Paid days: active until `endsInDays`, then the grace. A negative number is in the past, so
  // -10 with the usual 7 grace days is read only
  | { kind: 'paid'; plan: TestPlan; entitlements: PlanEntitlement[]; endsInDays?: number }
  // A trial that ends in `endsInDays`
  | { kind: 'trial'; endsInDays: number }
  // A free plan: no end
  | { kind: 'free'; plan: TestPlan; entitlements: PlanEntitlement[] };

// Writes the workspace's row as the superuser, then clears the plan the guard keeps in Redis, as
// 24b's payment will after its commit. Without that the guard would go on reading the old row for
// up to five minutes
export async function setPlan(
  app: NestFastifyApplication,
  sql: postgres.Sql,
  tenantId: string,
  state: PlanState,
): Promise<void> {
  const now = Date.now();
  if (state.kind === 'trial') {
    const ends = new Date(now + state.endsInDays * DAY_MS);
    await sql`
      UPDATE tenant_subscriptions
      SET period_kind = 'trial', plan_product_id = NULL, plan_price_id = NULL,
          release_number = NULL, plan_code = NULL, plan_name_en = NULL, plan_name_bn = NULL,
          entitlements = '[]', access_ends_at = ${ends},
          grace_ends_at = ${new Date(ends.getTime() + GRACE_DAYS * DAY_MS)}
      WHERE tenant_id = ${tenantId}`;
  } else {
    const { plan } = state;
    const ends = state.kind === 'paid' ? new Date(now + (state.endsInDays ?? 30) * DAY_MS) : null;
    const grace = ends === null ? null : new Date(ends.getTime() + GRACE_DAYS * DAY_MS);
    await sql`
      UPDATE tenant_subscriptions
      SET period_kind = ${state.kind}, plan_product_id = ${plan.productId},
          plan_price_id = ${plan.priceId}, release_number = ${plan.releaseNumber},
          plan_code = ${plan.code}, plan_name_en = 'Business', plan_name_bn = NULL,
          entitlements = ${sql.json(state.entitlements)}, access_ends_at = ${ends},
          grace_ends_at = ${grace}
      WHERE tenant_id = ${tenantId}`;
  }
  await app.get(EntitlementService).invalidate([tenantId]);
}

// Paid days that ended 10 days ago: past the 7 grace days (GRACE_DAYS), so read only
export function readOnlyState(plan: TestPlan): PlanState {
  return { kind: 'paid', plan, entitlements: everythingWith(), endsInDays: -10 };
}
```

Nothing in the API moves a subscription yet: paying is 24b, the console is 24d. So the tests write the row
themselves, as the superuser, the way the order tests write `stock_balances`. The row is the test's input here, not
what is being tested.

**`makeTestPlan()`** makes a plan product, its month price and a release. A paid or free row must name all three
(part 2's foreign keys and its plan guard check them), but what the workspace may do comes from the row's own
`entitlements`, so one product serves every test. Its release is empty: a sweep that reads it finds no Free plan.

**`entitlementsOf()`** builds the rows a plan gives from a list of flags and a map of limits. It walks
`PLAN_LIMIT_KEYS` instead of `Object.entries(limits)`: `Object.entries` gives each key as a plain `string`, and
putting it back into a `PlanEntitlement` would need a cast. **`everythingWith()`** is every flag and no limit, with
the limits the test names in their place: most tests only want one limit.

**`setPlan()`** writes the row for a trial, paid days or a free plan. Only paid and free name a plan, so the plan is
part of those two states, not a fourth argument a trial would ignore. The paid state's `endsInDays` may be negative:
`-2` is in the grace days, `-10` is past them (`readOnlyState()`). The grace is always `GRACE_DAYS` from the
contracts, so a test can never pass with a number the code does not use. **After the write it clears the cached
plan**, as 24b's payment will after its commit; without that the guard would keep reading the old row from Redis for
up to five minutes, and every test after a change would read the plan before it.

### The plan's own tests

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  billingUsageSchema,
  type Branch,
  branchSchema,
  GRACE_DAYS,
  meResponseSchema,
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type Problem,
  problemSchema,
  roleListSchema,
  TRIAL_DAYS,
  workspacePlanSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { hashInvitationToken } from '../invitations/invitation-token.js';
import { PlatformDb } from '../platform/platform-db.js';
import { createTestApp, eventually, lockWaitsOfApi, testConfig } from '../testing/app.js';
import {
  entitlementsOf,
  everythingWith,
  makeTestPlan,
  readOnlyState,
  setPlan,
  type TestPlan,
} from '../testing/billing.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
import { joinWithoutRoles } from '../testing/workspace.js';
import { EntitlementService } from './entitlement.service.js';
import { FreePlanSweep } from './free-plan-sweep.js';

// Step 24a: the plan's side of the API against a real database: the trial the database starts,
// the plan and usage routes, the guard (read only and the flags), the limits and the hourly move
// of ended trials to the Free plan. The limits of the other documents (POS registers, invoices),
// the approvals, the sync push, the shop's checkout and the report sweep are tested in their own
// modules' files, which already have what those need.
//
// The tests run in order and each sets the plan it needs (setPlan), so a failure is read from the
// first one that failed.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser: writes the plan rows (no route does before 24b) and reads what no route shows
let sql: postgres.Sql;
let plan: TestPlan;
// Rahman Garments: the owner, and Nasrin, a member with no role
let owner: SignedIn;
let viewer: SignedIn;
let tenantId: string;
// Nasrin's own workspace, which nothing here changes on purpose
let nasrin: SignedIn;
let nasrinTenantId: string;

function send(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH',
  url: string,
  payload?: object,
  as: SignedIn | null = owner,
) {
  return app.inject({
    method,
    url,
    ...(as && { headers: bearer(as.accessToken) }),
    ...(payload && { payload }),
  });
}

// The status, then the problem body, so a failing test prints what the API said
async function refused(response: ReturnType<typeof send>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

async function tenantOf(as: SignedIn): Promise<string> {
  return meResponseSchema.parse((await send('GET', '/auth/me', undefined, as)).json()).tenant.id;
}

async function workspacePlan(as = owner) {
  const res = await send('GET', '/billing/plan', undefined, as);
  expect(res.statusCode, res.body).toBe(200);
  return workspacePlanSchema.parse(res.json());
}

async function usage() {
  const res = await send('GET', '/billing/usage');
  expect(res.statusCode, res.body).toBe(200);
  return billingUsageSchema.parse(res.json());
}

function newBranch(code: string, as = owner) {
  return send('POST', '/branches', { code, name: `${code} depot`, phone: '', address: '' }, as);
}

async function branchMade(code: string): Promise<Branch> {
  const res = await newBranch(code);
  expect(res.statusCode, res.body).toBe(201);
  return branchSchema.parse(res.json());
}

function supplierForm(name: string) {
  return {
    code: '',
    name,
    groupId: '',
    contactPerson: '',
    phone: '',
    email: '',
    documentLanguage: 'en',
    bin: '',
    paymentTermsDays: 30,
    address: '',
    bankAccounts: [],
    notes: '',
  };
}

// The subscription row as the database has it
async function subscriptionRow(of: string) {
  const [row] = await sql<
    {
      period_kind: string;
      plan_code: string | null;
      release_number: number | null;
      entitlements: unknown;
      period_started_at: Date;
      access_ends_at: Date | null;
      grace_ends_at: Date | null;
      chosen_plan_code: string | null;
      updated_by: string | null;
      version: number;
    }[]
  >`SELECT * FROM tenant_subscriptions WHERE tenant_id = ${of}`;
  if (!row) throw new Error(`no subscription for ${of}`);
  return row;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  // From the website's "Start free trial" under Growth
  owner = await signUp(app, {
    companyName: 'Rahman Garments Ltd.',
    workspaceSlug: 'rahman-garments',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Gazipur-knit-2026',
    plan: 'growth',
  });
  // A link someone edited by hand: the sign-up still goes through, with no plan kept
  nasrin = await signUp(app, {
    companyName: 'Nasrin Traders',
    workspaceSlug: 'nasrin-traders',
    fullName: 'Nasrin Akter',
    email: 'nasrin@rahmangarments.com',
    password: 'Tongi-store-2026',
    plan: '../admin',
  });
  await joinWithoutRoles(pg.superuserUrl, {
    email: 'nasrin@rahmangarments.com',
    workspace: 'rahman-garments',
  });
  viewer = await logIn(app, {
    workspace: 'rahman-garments',
    email: 'nasrin@rahmangarments.com',
    password: 'Tongi-store-2026',
    keepSignedIn: false,
  });
  tenantId = await tenantOf(owner);
  nasrinTenantId = await tenantOf(nasrin);
  plan = await makeTestPlan(sql);
}, 120_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('a new workspace', () => {
  it('starts a trial of TRIAL_DAYS, then GRACE_DAYS, and keeps the plan the website named', async () => {
    // The trigger's days (migration 0095) are written in SQL; these are the contracts' numbers.
    // The two must never drift apart
    const [days] = await sql<{ access: number; grace: number }[]>`
      SELECT extract(epoch FROM access_ends_at - period_started_at)::int / 86400 AS access,
             extract(epoch FROM grace_ends_at - period_started_at)::int / 86400 AS grace
      FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`;
    expect(days).toEqual({ access: TRIAL_DAYS, grace: TRIAL_DAYS + GRACE_DAYS });
    expect(await subscriptionRow(tenantId)).toMatchObject({
      period_kind: 'trial',
      chosen_plan_code: 'growth',
      entitlements: [],
    });
    // Not a plan code: dropped, never refused
    expect((await subscriptionRow(nasrinTenantId)).chosen_plan_code).toBeNull();
  });

  it('answers every member with everything on and no limit, and no plan yet', async () => {
    // A member with no role reads it too: every member's app draws its banners from it
    const answer = await workspacePlan(viewer);
    const row = await subscriptionRow(tenantId);
    expect(answer).toMatchObject({
      status: 'trialing',
      periodKind: 'trial',
      plan: null,
      chosenPlanCode: 'growth',
      accessEndsAt: row.access_ends_at?.toISOString(),
      graceEndsAt: row.grace_ends_at?.toISOString(),
      entitlements: {
        features: [...PLAN_FLAG_KEYS],
        limits: Object.fromEntries(PLAN_LIMIT_KEYS.map((key) => [key, null])),
      },
    });
    // The server's own clock, for the app to work the status out again later
    expect(Math.abs(Date.parse(answer.serverTime) - Date.now())).toBeLessThan(60_000);
  });

  it('counts the usage only for whoever may pay', async () => {
    const [month] = await sql<{ label: string }[]>`
      SELECT to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM') AS label`;
    expect(await usage()).toEqual({
      items: [
        // Farhana and Nasrin
        { key: 'limit.users', used: 2, limit: null },
        // The head office every workspace starts with
        { key: 'limit.branches', used: 1, limit: null },
        { key: 'limit.pos_registers', used: 0, limit: null },
        { key: 'limit.invoices_per_month', used: 0, limit: null },
      ],
      invoiceMonth: month?.label,
    });
    expect((await refused(send('GET', '/billing/usage', undefined, viewer), 403)).code).toBe(
      'permission_missing',
    );
  });
});

describe('the plan guard', () => {
  const noPurchase = () =>
    entitlementsOf({
      flags: PLAN_FLAG_KEYS.filter((key) => key !== 'feature.purchase'),
      limits: Object.fromEntries(PLAN_LIMIT_KEYS.map((key) => [key, null])),
    });

  it('closes a route that starts work when the plan lacks its flag, and names the flag', async () => {
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: noPurchase(),
    });
    const problem = await refused(send('POST', '/suppliers', supplierForm('Padma Yarn')), 403);
    expect(problem).toMatchObject({
      code: 'plan_feature_missing',
      params: { feature: 'feature.purchase' },
    });
    // Reading stays open: the suppliers made before are still the workspace's
    expect((await send('GET', '/suppliers')).statusCode).toBe(200);
    // A write no flag closes goes on
    expect((await send('PATCH', '/me/preferences', { theme: 'dark' })).statusCode).toBe(200);
  });

  it('answers a person without the permission first, before the plan', async () => {
    const problem = await refused(
      send('POST', '/suppliers', supplierForm('Padma Yarn'), viewer),
      403,
    );
    expect(problem.code).toBe('permission_missing');
  });

  it('opens the route the moment a plan with the flag is in place', async () => {
    // The guard keeps the plan in Redis; setPlan clears it after its write, as 24b's payment will
    await workspacePlan();
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith(),
    });
    expect((await send('POST', '/suppliers', supplierForm('Padma Yarn'))).statusCode).toBe(201);
  });

  it('keeps every right in the grace days, and says the plan is past due', async () => {
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith(),
      endsInDays: -2,
    });
    expect((await workspacePlan()).status).toBe('past_due');
    expect((await send('POST', '/suppliers', supplierForm('Meghna Dye'))).statusCode).toBe(201);
  });

  it('refuses every write but a few while read only, and still reads', async () => {
    // Read only AND without the purchase flag: "read only" comes first, because paying opens both
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: noPurchase(),
      endsInDays: -10,
    });
    expect((await workspacePlan()).status).toBe('read_only');
    for (const write of [
      newBranch('GZP'),
      send('POST', '/suppliers', supplierForm('Jamuna Thread')),
    ]) {
      expect((await refused(write, 423)).code).toBe('workspace_read_only');
    }
    expect((await send('GET', '/branches')).statusCode).toBe(200);
    expect((await send('GET', '/billing/usage')).statusCode).toBe(200);
    // The writes READ_ONLY_ALLOWED_ROUTES keeps open: the person's own settings, the bell
    expect((await send('PATCH', '/me/preferences', { theme: 'light' })).statusCode).toBe(200);
    expect((await send('POST', '/notifications/read-all')).statusCode).toBeLessThan(300);
    // Still the permission first
    expect((await refused(newBranch('GZP', viewer), 403)).code).toBe('permission_missing');
  });

  it('leaves another workspace of the same person alone', async () => {
    expect((await newBranch('TNG', nasrin)).statusCode).toBe(201);
  });
});

describe('the limits', () => {
  it('counts the branches in use, and archiving one makes room', async () => {
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.branches': 2 }),
    });
    const gazipur = await branchMade('GZP');
    const problem = await refused(newBranch('CTG'), 403);
    expect(problem).toMatchObject({
      code: 'plan_limit_reached',
      params: { limit: 2, key: 'limit.branches' },
    });

    const archived = await send('POST', `/branches/${gazipur.id}/archive`, {
      version: gazipur.version,
    });
    expect(archived.statusCode, archived.body).toBe(200);
    await branchMade('CTG');
    // Back in use, it would be the third
    const back = send('POST', `/branches/${gazipur.id}/restore`, {
      version: branchSchema.parse(archived.json()).version,
    });
    expect((await refused(back, 403)).code).toBe('plan_limit_reached');
    expect((await usage()).items).toContainEqual({ key: 'limit.branches', used: 2, limit: 2 });
  });

  it('lets one of two branches made at the same moment through', async () => {
    // Room for one more
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.branches': 3 }),
    });
    // The gate: while the test holds this lock nobody can add a branch, but anyone can count them.
    // Both requests are sent and the gate opens only once both wait. Without the limit's advisory
    // lock both would wait at the insert, each having counted 2 of 3, and both would pass. With it
    // the second waits at the advisory lock, and counts again after the first one's commit
    const gate = await sql.begin(async (tx) => {
      await tx`LOCK TABLE branches IN SHARE MODE`;
      const sent = Promise.all([newBranch('SYL'), newBranch('KHL')]);
      await eventually(async () => {
        expect(await lockWaitsOfApi(tx)).toBe(2);
      });
      // Wrapped: a promise returned alone would be awaited before the gate opens
      return { sent };
    });
    const answers = await gate.sent;
    expect(answers.map((res) => res.statusCode).sort()).toEqual([201, 403]);
    expect((await usage()).items).toContainEqual({ key: 'limit.branches', used: 3, limit: 3 });
  });

  it('counts an open invitation as a seat', async () => {
    // Any role: an invitation needs one, and the plan does not care which
    const roles = roleListSchema.parse((await send('GET', '/roles')).json()).items;
    const roleIds = roles.slice(-1).map((role) => role.id);
    // Farhana and Nasrin, and room for one more
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.users': 3 }),
    });
    const tanvir = await send('POST', '/invitations', {
      email: 'tanvir@rahmangarments.com',
      roleIds,
    });
    expect(tanvir.statusCode, tanvir.body).toBe(201);
    const problem = await refused(
      send('POST', '/invitations', { email: 'karim@rahmangarments.com', roleIds }),
      403,
    );
    expect(problem).toMatchObject({ params: { limit: 3, key: 'limit.users' } });
    expect((await usage()).items).toContainEqual({ key: 'limit.users', used: 3, limit: 3 });
  });

  it('refuses a join that a smaller plan has no seat for, and keeps no account', async () => {
    // The link Tanvir got. No worker runs here, so the test gives the invitation a token it knows
    const token = 'billing-test-invitation-token-0000000000001';
    await sql`
      UPDATE invitations SET token_hash = ${hashInvitationToken(token)}
      WHERE email = 'tanvir@rahmangarments.com'`;
    const accept = () =>
      send(
        'POST',
        '/invitations/accept',
        { account: 'new', token, fullName: 'Tanvir Hossain', password: 'Konabari-cut-2026' },
        null,
      );
    const tanvirAccounts = async () =>
      (await sql`SELECT 1 FROM users WHERE email = 'tanvir@rahmangarments.com'`).length;

    // Sent under a 3-user plan, opened under a 2-user one: the members alone are 2 already
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.users': 2 }),
    });
    expect((await refused(accept(), 403)).code).toBe('plan_limit_reached');
    expect(await tanvirAccounts()).toBe(0);

    // A public route, which no guard of the plan sees: the join checks read only itself
    await setPlan(app, sql, tenantId, readOnlyState(plan));
    expect((await refused(accept(), 423)).code).toBe('workspace_read_only');
    expect(await tanvirAccounts()).toBe(0);

    // Counted by the members, not the open invitations: his own seat is the third
    await setPlan(app, sql, tenantId, {
      kind: 'paid',
      plan,
      entitlements: everythingWith({ 'limit.users': 3 }),
    });
    const joined = await accept();
    expect(joined.statusCode, joined.body).toBe(200);
    expect((await usage()).items).toContainEqual({ key: 'limit.users', used: 3, limit: 3 });
  });
});

describe('the trial-to-Free sweep', () => {
  let sweep: FreePlanSweep;
  // A Catalog Manager's token, to publish the Free plan through the console's own routes
  let catalog: string;

  function staffSend(method: 'POST', url: string, payload: object) {
    return app.inject({ method, url, headers: bearer(catalog), payload });
  }

  beforeAll(async () => {
    // The worker's job, made with the API's own PlatformDb and cache: the same classes the worker
    // provides (worker.module.ts), without starting a worker
    sweep = new FreePlanSweep(app.get(PlatformDb), app.get(EntitlementService));
    const [user] = await sql<{ id: string }[]>`
      SELECT id FROM users WHERE email = 'farhana@rahmangarments.com'`;
    if (!user) throw new Error('no Farhana');
    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${user.id}, 'catalog_manager')`;
    catalog = (
      await app.get<Auth>(AUTH).signStaffToken({
        userId: user.id,
        sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d92',
      })
    ).token;
  });

  it('moves nobody while the newest release has no Free plan', async () => {
    // Rahman's trial ended yesterday; the newest release (makeTestPlan's) sells nothing
    await setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: -1 });
    expect(await sweep.run()).toBe(0);
    expect((await subscriptionRow(tenantId)).period_kind).toBe('trial');
  });

  it('moves an ended trial to the Free plan of the newest release, from the day it ended', async () => {
    // A paid plan first in the release's order, then the Free one: the sweep must pick by price
    const form = (code: string, month: string, entitlements: object[]) => ({
      type: 'plan',
      code,
      name: { en: code === 'free' ? 'Free' : 'Growth', bn: '' },
      audience: { en: 'A shop', bn: '' },
      bullets: [],
      badge: null,
      highlight: false,
      showOnWebsite: true,
      contactSales: false,
      prices: { month, year: '' },
      entitlements,
    });
    for (const product of [
      form('growth', '2500', [{ key: 'feature.pos', limit: null }]),
      form('free', '0', [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 3 },
      ]),
    ]) {
      const made = await staffSend('POST', '/admin/plans', product);
      expect(made.statusCode, made.body).toBe(201);
    }
    const published = await staffSend('POST', '/admin/plan-releases', {
      note: '',
      basedOn: plan.releaseNumber,
    });
    expect(published.statusCode, published.body).toBe(201);

    // The guard's copy says "past due" now (the trial ended yesterday)
    expect((await workspacePlan()).status).toBe('past_due');
    const before = await subscriptionRow(tenantId);
    const nasrinBefore = await subscriptionRow(nasrinTenantId);

    expect(await sweep.run()).toBe(1);
    const after = await subscriptionRow(tenantId);
    expect(after).toMatchObject({
      period_kind: 'free',
      plan_code: 'free',
      release_number: plan.releaseNumber + 1,
      entitlements: [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 3 },
      ],
      access_ends_at: null,
      grace_ends_at: null,
      updated_by: null,
      version: before.version + 1,
      // The day the website asked about stays
      chosen_plan_code: 'growth',
    });
    // The free period began when the trial ended, not when the sweep ran
    expect(after.period_started_at).toEqual(before.access_ends_at);
    // A trial still running stays as it was
    expect(await subscriptionRow(nasrinTenantId)).toEqual(nasrinBefore);

    // The cached copy was cleared after the commit: the next request reads the Free plan
    expect(await workspacePlan()).toMatchObject({
      status: 'active',
      periodKind: 'free',
      plan: { code: 'free', name: { en: 'Free' } },
      accessEndsAt: null,
      entitlements: {
        features: ['feature.pos'],
        limits: {
          'limit.users': 3,
          'limit.branches': 0,
          'limit.pos_registers': 0,
          'limit.invoices_per_month': 0,
        },
      },
    });
    // And it does what the Free plan says: no purchase, and no new branch (0)
    expect((await refused(send('POST', '/suppliers', supplierForm('Karnaphuli')), 403)).code).toBe(
      'plan_feature_missing',
    );
    expect((await refused(newBranch('RNG'), 403)).code).toBe('plan_limit_reached');
  });

  it('moves nobody twice, and nobody from a release it cannot read', async () => {
    expect(await sweep.run()).toBe(0);
    // Nasrin's trial ends too, but the newest release was written by code that reads it otherwise
    await setPlan(app, sql, nasrinTenantId, { kind: 'trial', endsInDays: -1 });
    await sql`
      INSERT INTO plan_releases (id, number, snapshot)
      VALUES (gen_random_uuid(), ${plan.releaseNumber + 2},
              '{"format": 1, "products": [{"code": 42}]}')`;
    expect(await sweep.run()).toBe(0);
    expect((await subscriptionRow(nasrinTenantId)).period_kind).toBe('trial');
  });
});
```

The tests run in order, and each sets the plan it needs. There is no worker: the sweep is built from the API's own
classes, and the invitation's token is written by the test.

**A new workspace.** The trial's length is checked against the contracts' `TRIAL_DAYS` and `GRACE_DAYS`. The trigger
in part 2 writes `14 days` and `21 days` in SQL, and nothing else ties those numbers to the contracts, so this test
is what fails if someone changes one and not the other. The sign-up with `plan: 'growth'` keeps the code; the one with
`'../admin'` still signs up and keeps nothing (decision 23's `.catch(undefined)`).

**The plan route** is read by a member with no role, because every member's app draws its banners from it. In the
trial it says every flag is on and every limit is `null`. **The usage route** is checked whole, so a fifth limit
added later without a counter fails here, and a member without `core.billing.manage` gets `permission_missing`.

**The guard.** Each refusal checks the problem's `code` and `params`, not only the status: 24c's app shows a
different screen for `plan_feature_missing` and for `workspace_read_only`. The tests also check the order part 3
chose: a person without the permission hears `permission_missing` first; a workspace that is both read only and
missing the flag hears `workspace_read_only` (paying opens both). Reads and the writes in
`READ_ONLY_ALLOWED_ROUTES` (the person's own settings, the bell) still run while read only. In the grace days
everything still works and the status is `past_due`. Nasrin's own workspace is not touched by Rahman's being read
only.

**The branch limit.** Archiving one makes room; restoring it when there is no room is refused, like making a new one.

**Two branches at the same moment.** This test needs a gate. Two requests sent with `Promise.all` usually run one
after the other on a fast database, and the test passed with the advisory lock removed, which means it proved
nothing. The gate is the one the shop's order tests use: the test holds `LOCK TABLE branches IN SHARE MODE`, which
lets anyone count branches but nobody add one. Both requests are sent, and the gate opens only once both wait
(`lockWaitsOfApi` counts them). Without the advisory lock, both have counted 2 of 3 and both wait at their insert, so
both pass: `[201, 201]`. With it, the second waits at the advisory lock instead, and counts again after the first one
commits: `[201, 403]`.

**The user limit.** An open invitation takes a seat: with Farhana, Nasrin and Tanvir's invitation, a 3-user plan is
full, and a fourth invitation is refused. Then the plan becomes smaller (2 users) before Tanvir opens his link. His
join is refused, and the account the join made for him is deleted again (no user row is left). While read only it is
refused with 423, because the join is a public route that no guard of the plan sees: the service checks it itself.
Back on 3 users, he joins: his join counts the members only, so his own invitation is not counted twice.

**The sweep.** First with no Free plan in the newest release: nobody moves. Then the test publishes a release through
the console's own routes, with a ৳2,500 Growth plan before a ৳0 Free plan, so the sweep must choose by price and not
by position. Before the sweep the test reads the plan route once, so the guard's cache holds "past due"; after it, the
route says "active" on the Free plan, which proves the cache was cleared after the commit. The row's
`period_started_at` equals the old `access_ends_at`, and Nasrin's running trial is unchanged. The Free plan's 0
branches and missing purchase flag then refuse a branch and a supplier. Last, a release whose snapshot the code
cannot read moves nobody.

### Who may read and write the table

```ts
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 24a: the database's side of decision 4. A workspace's subscription says what it paid for,
// so a workspace must never read another's, and the ERP's own role must never change one: a bug in
// any route could otherwise move its own access_ends_at a year on. Only omnivo_platform writes it,
// and only the plan's columns. These tests connect as omnivo_app, the API's login, and switch role
// the way PlatformDb does, so a migration that forgets a REVOKE or grants a column too many fails
// here. rls-coverage.tenant-leak.int.spec.ts checks that row-level security is on at all.

const A = '0192f0c4-7b6e-7c1a-9d2e-00000000aa01';
const B = '0192f0c4-7b6e-7c1a-9d2e-00000000bb01';
const PRODUCT = '0192f0c4-7b6e-7c1a-9d2e-00000000cc01';
const ADDON = '0192f0c4-7b6e-7c1a-9d2e-00000000cc02';
const PRICE = '0192f0c4-7b6e-7c1a-9d2e-00000000dd01';
const ADDON_PRICE = '0192f0c4-7b6e-7c1a-9d2e-00000000dd02';

const DENIED = '42501'; // insufficient_privilege
const CHECK = '23514'; // check_violation (the plan guard raises it too)
const FOREIGN_KEY = '23503';

let pg: TestPostgres;
let superuser: postgres.Sql;
let app: postgres.Sql;

// What a statement failed with (SQLSTATE and constraint), or null when it ran. Each statement has
// its own transaction: after an error Postgres refuses the rest of the same one
async function failureOf(
  run: (sql: postgres.TransactionSql) => Promise<unknown>,
  { role, tenant }: { role?: 'omnivo_platform'; tenant?: string } = {},
): Promise<{ code: string; constraint: string | undefined } | null> {
  try {
    await app.begin(async (tx) => {
      if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
      if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
      await run(tx);
    });
    return null;
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      return { code: error.code, constraint: error.constraint_name };
    }
    throw error;
  }
}

// The rows a role sees, inside one transaction like the API's
async function visible({
  role,
  tenant,
}: { role?: 'omnivo_platform'; tenant?: string } = {}): Promise<string[]> {
  return app.begin(async (tx) => {
    if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
    if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
    const rows = await tx<{ tenant_id: string }[]>`
      SELECT tenant_id FROM tenant_subscriptions ORDER BY tenant_id`;
    return rows.map((row) => row.tenant_id);
  });
}

beforeAll(async () => {
  pg = await startPostgres();
  superuser = postgres(pg.superuserUrl, { max: 1, onnotice: () => undefined });
  app = postgres(pg.appUrl, { max: 1, onnotice: () => undefined });
  // Two workspaces, made the way the old API or the seed would: the trigger gives each its trial
  await superuser`
    INSERT INTO tenants (id, name, slug) VALUES
      (${A}, 'Rahman Garments Ltd.', 'rahman-garments'),
      (${B}, 'Karim Pharma', 'karim-pharma')`;
  // A plan and an add-on with their prices, and a release, for the rules below
  await superuser`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order) VALUES
      (${PRODUCT}, 'growth', 'plan', 'Growth', 'Growing firms', 1),
      (${ADDON}, 'extra_users', 'addon', 'Extra users', 'More people', 2)`;
  await superuser`
    INSERT INTO plan_prices (id, product_id, interval, amount) VALUES
      (${PRICE}, ${PRODUCT}, 'month', 2500),
      (${ADDON_PRICE}, ${ADDON}, 'month', 500)`;
  await superuser`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, '{"format": 1, "products": []}')`;
}, 120_000);

afterAll(async () => {
  await app.end();
  await superuser.end();
  await pg.container.stop();
});

describe('tenant_subscriptions', () => {
  it('gives every workspace a row, whatever code made it', async () => {
    expect(await visible({ role: 'omnivo_platform' })).toEqual([A, B]);
  });

  it("shows omnivo_app its own workspace's row, and none without a workspace", async () => {
    expect(await visible({ tenant: A })).toEqual([A]);
    // Filtering by B from inside A finds nothing
    const crossed = await app.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${A}, true)`;
      return tx`SELECT 1 FROM tenant_subscriptions WHERE tenant_id = ${B}`;
    });
    expect(crossed).toHaveLength(0);
    expect(await visible()).toEqual([]);
  });

  it('lets omnivo_app read only, even its own row', async () => {
    const own = { tenant: A };
    const writes = [
      (tx: postgres.TransactionSql) =>
        tx`UPDATE tenant_subscriptions SET access_ends_at = now() + interval '1 year'`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM tenant_subscriptions`,
      (tx: postgres.TransactionSql) => tx`
        INSERT INTO tenant_subscriptions (tenant_id, period_kind, access_ends_at, grace_ends_at)
        VALUES (${A}, 'trial', now(), now())`,
    ];
    for (const write of writes) expect((await failureOf(write, own))?.code).toBe(DENIED);
  });

  it('lets omnivo_platform read every row and change the plan columns, nothing more', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE tenant_subscriptions
          SET access_ends_at = access_ends_at + interval '7 days',
              grace_ends_at = grace_ends_at + interval '7 days', version = version + 1
          WHERE tenant_id = ${A}`,
        platform,
      ),
    ).toBeNull();
    // Not whose row it is, not the plan the website named, never a new row or a deletion
    for (const write of [
      (tx: postgres.TransactionSql) => tx`UPDATE tenant_subscriptions SET tenant_id = tenant_id`,
      (tx: postgres.TransactionSql) =>
        tx`UPDATE tenant_subscriptions SET chosen_plan_code = 'growth'`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM tenant_subscriptions`,
      (tx: postgres.TransactionSql) => tx`
        INSERT INTO tenant_subscriptions (tenant_id, period_kind, access_ends_at, grace_ends_at)
        VALUES (${A}, 'trial', now(), now())`,
      // Its policies are on this table only: still nothing of a workspace's books
      (tx: postgres.TransactionSql) => tx`SELECT 1 FROM tenant_settings LIMIT 1`,
    ]) {
      expect((await failureOf(write, platform))?.code).toBe(DENIED);
    }
  });

  it('refuses a row that breaks its rules, each by its own name', async () => {
    // Each case: the SET list, and the constraint that must refuse it. Run as omnivo_platform, the
    // only role that writes these columns
    const cases: [set: string, code: string, constraint: string][] = [
      [
        `entitlements = '[{"key":"feature.pos","limit":null}]'`,
        CHECK,
        'tenant_subscriptions_period_check',
      ],
      [
        `period_kind = 'free', access_ends_at = NULL, grace_ends_at = NULL`,
        CHECK,
        'tenant_subscriptions_period_check',
      ],
      [`grace_ends_at = NULL`, CHECK, 'tenant_subscriptions_dates_check'],
      [
        `grace_ends_at = access_ends_at - interval '1 day'`,
        CHECK,
        'tenant_subscriptions_dates_check',
      ],
      [
        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}'`,
        CHECK,
        'tenant_subscriptions_plan_copy_check',
      ],
      [
        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
        CHECK,
        'tenant_subscriptions_period_check',
      ],
      [
        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${ADDON_PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
        FOREIGN_KEY,
        'tenant_subscriptions_plan_price_fk',
      ],
      [
        `period_kind = 'paid', plan_product_id = '${ADDON}', plan_price_id = '${ADDON_PRICE}', plan_code = 'extra_users', plan_name_en = 'Extra users', release_number = 1`,
        CHECK,
        'tenant_subscriptions_plan_kind',
      ],
      [
        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'starter', plan_name_en = 'Growth', release_number = 1`,
        CHECK,
        'tenant_subscriptions_plan_kind',
      ],
      [
        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 9`,
        FOREIGN_KEY,
        'tenant_subscriptions_release_fk',
      ],
    ];
    for (const [set, code, constraint] of cases) {
      // The SET lists are this file's own constants, never a value from outside the test
      const failure = await failureOf(
        (tx) => tx.unsafe(`UPDATE tenant_subscriptions SET ${set} WHERE tenant_id = '${B}'`),
        { role: 'omnivo_platform' },
      );
      expect(failure, set).toEqual({ code, constraint });
    }
    // A right paid period passes
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE tenant_subscriptions
          SET period_kind = 'paid', plan_product_id = ${PRODUCT}, plan_price_id = ${PRICE},
              plan_code = 'growth', plan_name_en = 'Growth', release_number = 1,
              entitlements = '[{"key":"limit.users","limit":5}]'
          WHERE tenant_id = ${B}`,
        { role: 'omnivo_platform' },
      ),
    ).toBeNull();
  });
});
```

This is part 2's check script as a test. It connects as `omnivo_app`, the API's own login, and switches role the
way `PlatformDb` does, so a migration that forgets a `REVOKE` or grants a column too many fails here.
`rls-coverage.tenant-leak.int.spec.ts` already checks that row-level security is on for every table with a
`tenant_id`, this one included; this file checks what the policies and grants let each role do.

- Two workspaces inserted as the superuser both get a row: the trigger runs whatever code makes the workspace.
- `omnivo_app` sees its own workspace's row, nothing of another's (even when it filters by the other's id), and no
  row without a workspace. It may not update, delete or insert, even its own row.
- `omnivo_platform` sees every row and may change the plan's columns, but not `tenant_id` or `chosen_plan_code`, never
  inserts or deletes, and still cannot read `tenant_settings`: its policies are on this table only.
- Every rule refuses with its own constraint name (`failureOf` returns the SQLSTATE and the constraint). The `SET`
  lists are this file's own constants, which is why `tx.unsafe` is safe here.

### The limits and checks in their own modules

Each test below is the last `describe` of its file, because it changes the workspace's plan, and each puts the trial
back at the end (in `afterAll` or `finally`), so a test added after it later starts from the usual state.

```diff
@@ -5,6 +5,7 @@ import {
   accountListSchema,
   accountSchema,
   auditPageSchema,
+  billingUsageSchema,
   type Customer,
   customerCreditSchema,
   DEFAULT_SETTINGS,
@@ -58,6 +59,7 @@ import {
   testConfig,
   testWorkerConfig,
 } from '../testing/app.js';
+import { everythingWith, makeTestPlan, setPlan } from '../testing/billing.js';
 import {
   startPostgres,
   startRedis,
@@ -1644,6 +1646,128 @@ describe('what invoices and receipts hold on to', () => {
   });
 });
 
+describe("the plan's invoices a month", () => {
+  // Step 24a: the superuser, to put the workspace on a plan (no route does before 24b) and to move
+  // an invoice's posted_at across the month's first instant
+  let superuser: postgres.Sql;
+  let labour: Product;
+
+  // How many invoices the usage route counts this month
+  async function postedThisMonth(): Promise<number> {
+    const res = await send('GET', '/billing/usage');
+    expect(res.statusCode, res.body).toBe(200);
+    const item = billingUsageSchema
+      .parse(res.json())
+      .items.find((row) => row.key === 'limit.invoices_per_month');
+    return item?.used ?? -1;
+  }
+
+  // The same count, worked out here another way: the 1st of this month at 00:00 in the zone, built
+  // from its parts (make_timestamptz), not with date_trunc as plan-limits.ts does
+  async function countedBySql(zone: string): Promise<number> {
+    const [row] = await superuser<{ n: number }[]>`
+      SELECT count(*)::int AS n FROM invoices
+      WHERE tenant_id = ${tenantId}
+        AND posted_at >= make_timestamptz(
+          extract(year FROM now() AT TIME ZONE ${zone})::int,
+          extract(month FROM now() AT TIME ZONE ${zone})::int, 1, 0, 0, 0, ${zone})`;
+    return row?.n ?? -1;
+  }
+
+  // A posted invoice never changes (a trigger refuses it, even for the superuser), so the test
+  // turns the triggers off for this one transaction: replica mode runs no ordinary trigger
+  async function movePosted(change: (tx: postgres.TransactionSql) => Promise<unknown>) {
+    await superuser.begin(async (tx) => {
+      await tx`SET LOCAL session_replication_role = replica`;
+      await change(tx);
+    });
+  }
+
+  async function setZone(zone: string): Promise<void> {
+    await superuser`UPDATE tenant_settings SET timezone = ${zone} WHERE tenant_id = ${tenantId}`;
+  }
+
+  beforeAll(async () => {
+    superuser = postgres(pg.superuserUrl, { max: 1, onnotice: () => undefined });
+    labour = await addProduct('Labour charge', { type: 'service' });
+  });
+
+  afterAll(async () => {
+    // Back on a trial, in Dhaka, for the tests after these
+    await setPlan(app, superuser, tenantId, { kind: 'trial', endsInDays: 14 });
+    await setZone(DEFAULT_SETTINGS.timezone);
+    await superuser.end();
+  });
+
+  it("refuses a post over the month's limit, and never counts a draft", async () => {
+    const plan = await makeTestPlan(superuser);
+    // Every invoice posted so far in this file was posted today, so this month
+    const before = await postedThisMonth();
+    expect(before).toBe(await countedBySql(DEFAULT_SETTINGS.timezone));
+    await setPlan(app, superuser, tenantId, {
+      kind: 'paid',
+      plan,
+      entitlements: everythingWith({ 'limit.invoices_per_month': before + 1 }),
+    });
+    const form = (post: boolean) =>
+      invoiceForm([invoiceLine(labour, '1', '500')], { date: '2026-10-07', post });
+
+    const last = await invoiced(form(true));
+    expect(last.status).toBe('posted');
+    const over = await send('POST', '/invoices', form(true));
+    expect(over.statusCode, over.body).toBe(403);
+    expect(problemOf(over)).toMatchObject({
+      code: 'plan_limit_reached',
+      params: { limit: before + 1, key: 'limit.invoices_per_month' },
+    });
+    // Nothing was saved by the refused "Save and post"
+    expect(await postedThisMonth()).toBe(before + 1);
+
+    // A draft is not an invoice yet: saved, but its post is refused
+    const draft = await invoiced(form(false));
+    const post = await send('POST', `/invoices/${draft.id}/post`, { version: draft.version });
+    expect(problemOf(post).code).toBe('plan_limit_reached');
+    expect((await invoiceNow(draft.id)).status).toBe('draft');
+
+    // The invoice posted a second before this month began in Dhaka is last month's
+    await movePosted(
+      (tx) => tx`
+        UPDATE invoices SET posted_at = make_timestamptz(
+            extract(year FROM now() AT TIME ZONE 'Asia/Dhaka')::int,
+            extract(month FROM now() AT TIME ZONE 'Asia/Dhaka')::int, 1, 0, 0, 0, 'Asia/Dhaka')
+          - interval '1 second'
+        WHERE id = ${last.id}`,
+    );
+    expect(await postedThisMonth()).toBe(before);
+    const posted = await send('POST', `/invoices/${draft.id}/post`, { version: draft.version });
+    expect(posted.statusCode, posted.body).toBe(200);
+  });
+
+  it("counts the month in the workspace's own time zone", async () => {
+    // Kiritimati is UTC+14, Dhaka UTC+6: its month begins 8 hours before Dhaka's. An invoice posted
+    // an hour after Kiritimati's month began is this month there, and last month in Dhaka
+    await movePosted(
+      (tx) => tx`
+        UPDATE invoices SET posted_at = make_timestamptz(
+            extract(year FROM now() AT TIME ZONE 'Pacific/Kiritimati')::int,
+            extract(month FROM now() AT TIME ZONE 'Pacific/Kiritimati')::int, 1, 0, 0, 0,
+            'Pacific/Kiritimati') + interval '1 hour'
+        WHERE id = (SELECT id FROM invoices WHERE tenant_id = ${tenantId}
+                    AND posted_at IS NOT NULL ORDER BY posted_at DESC LIMIT 1)`,
+    );
+    for (const zone of ['Pacific/Kiritimati', DEFAULT_SETTINGS.timezone]) {
+      await setZone(zone);
+      expect(await postedThisMonth(), zone).toBe(await countedBySql(zone));
+    }
+    // And the month the usage route names is that zone's
+    await setZone('Pacific/Kiritimati');
+    const res = await send('GET', '/billing/usage');
+    const [month] = await superuser<{ label: string }[]>`
+      SELECT to_char(now() AT TIME ZONE 'Pacific/Kiritimati', 'YYYY-MM') AS label`;
+    expect(billingUsageSchema.parse(res.json()).invoiceMonth).toBe(month?.label);
+  });
+});
+
 describe('the period lock', () => {
   it('refuses an invoice or a receipt on a day the books are closed', async () => {
     expect(
```

**Invoices a month.** The limit is set to what is posted now plus one, so the test does not depend on how many
invoices the tests before it posted. "Save and post" over the limit is refused and saves nothing; a draft is saved,
and its post is refused. Then the last invoice is moved to one second before this month began in Dhaka, and the same
draft posts.

A posted invoice never changes: a trigger refuses it, even for the superuser. The test turns triggers off for that one
transaction with `SET LOCAL session_replication_role = replica`, which only a superuser may do.

**The time zone.** Kiritimati is UTC+14, Dhaka UTC+6, so Kiritimati's month begins 8 hours before Dhaka's. An invoice
posted an hour after Kiritimati's month began is this month there and last month in Dhaka. The test does not write
the expected number by hand: `countedBySql()` counts again, building the month's first instant from its parts with
`make_timestamptz`, a different way from part 3's `date_trunc`. The two must agree in both zones, and the usage
route's month label must be Kiritimati's.

```diff
@@ -3,6 +3,7 @@ import type { INestApplicationContext } from '@nestjs/common';
 import type { NestFastifyApplication } from '@nestjs/platform-fastify';
 import {
   type Account,
+  billingUsageSchema,
   accountListSchema,
   accountSchema,
   auditPageSchema,
@@ -61,7 +62,16 @@ import {
   type TestPostgres,
   type TestRedis,
 } from '../testing/containers.js';
+import {
+  entitlementsOf,
+  everythingWith,
+  makeTestPlan,
+  readOnlyState,
+  setPlan,
+  type TestPlan,
+} from '../testing/billing.js';
 import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
+import { tenantIdOf } from '../testing/storefront.js';
 import { joinWithoutRoles } from '../testing/workspace.js';
 
 // Agora Mini Mart: a shop in Dhanmondi (the main branch) with a back store, and a second shop in
@@ -1574,3 +1584,97 @@ describe('what a POS sale or a register points at', () => {
     expect(problemOf(account).code).toBe('account_in_use');
   });
 });
+
+// Step 24a: the plan's side of the registers. Last in the file: it changes the workspace's plan,
+// and puts the trial back at the end
+describe("the plan's registers", () => {
+  let plan: TestPlan;
+  let tenantId: string;
+  let extra: PosRegister;
+
+  async function registersInUse(): Promise<number> {
+    const res = await send('GET', '/billing/usage');
+    expect(res.statusCode, res.body).toBe(200);
+    const item = billingUsageSchema
+      .parse(res.json())
+      .items.find((row) => row.key === 'limit.pos_registers');
+    return item?.used ?? -1;
+  }
+
+  beforeAll(async () => {
+    plan = await makeTestPlan(sql);
+    tenantId = await tenantIdOf(sql, 'agora-mini-mart');
+  });
+
+  afterAll(async () => {
+    await setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: 14 });
+  });
+
+  it('counts the registers not archived, and archiving one makes room', async () => {
+    const used = await registersInUse();
+    expect(used).toBe((await listRegisters()).length);
+    await setPlan(app, sql, tenantId, {
+      kind: 'paid',
+      plan,
+      entitlements: everythingWith({ 'limit.pos_registers': used + 1 }),
+    });
+    extra = await created(posRegisterSchema, '/pos/registers', registerForm('POS8', main));
+    const over = await send('POST', '/pos/registers', registerForm('POS9', main));
+    expect(over.statusCode, over.body).toBe(403);
+    expect(problemOf(over)).toMatchObject({
+      code: 'plan_limit_reached',
+      params: { limit: used + 1, key: 'limit.pos_registers' },
+    });
+
+    const archived = await send('POST', `/pos/registers/${extra.id}/archive`, {
+      version: extra.version,
+    });
+    expect(archived.statusCode, archived.body).toBe(200);
+    extra = posRegisterSchema.parse(archived.json());
+    expect(await registersInUse()).toBe(used);
+    // A smaller plan meanwhile: back in use, it would be one too many
+    await setPlan(app, sql, tenantId, {
+      kind: 'paid',
+      plan,
+      entitlements: everythingWith({ 'limit.pos_registers': used }),
+    });
+    const back = await send('POST', `/pos/registers/${extra.id}/restore`, {
+      version: extra.version,
+    });
+    expect(problemOf(back).code).toBe('plan_limit_reached');
+  });
+
+  it('closes making and restoring a register without the POS, and keeps the rest open', async () => {
+    await setPlan(app, sql, tenantId, {
+      kind: 'paid',
+      plan,
+      entitlements: entitlementsOf({
+        flags: ['feature.purchase', 'feature.approvals'],
+        limits: { 'limit.pos_registers': null },
+      }),
+    });
+    for (const res of [
+      await send('POST', '/pos/registers', registerForm('POS9', main)),
+      await send('POST', `/pos/registers/${extra.id}/restore`, { version: extra.version }),
+    ]) {
+      expect(res.statusCode, res.body).toBe(403);
+      expect(problemOf(res)).toMatchObject({
+        code: 'plan_feature_missing',
+        params: { feature: 'feature.pos' },
+      });
+    }
+    // The registers made before still read, and still change: a lost plan never strands them
+    expect((await listRegisters()).length).toBeGreaterThan(0);
+    const edited = await send(
+      'PUT',
+      `/pos/registers/${pos3.id}`,
+      editForm(await registerNow(pos3), { receiptFooter: 'Thank you for shopping at Agora' }),
+    );
+    expect(edited.statusCode, edited.body).toBe(200);
+  });
+  it('takes a sale from the counter while read only: the money is in the drawer', async () => {
+    await setPlan(app, sql, tenantId, readOnlyState(plan));
+    const [result] = await push([sale(pos1, [line(juice, '1', '25')], [paid('cash', '50')])]);
+    expect(result?.status).toBe('accepted');
+  });
+});
```

**POS registers.** The same as branches: archiving makes room, a restore over the limit is refused. Without
`feature.pos`, making and restoring a register are refused with `plan_feature_missing`, but the registers already
there can still be read and changed: a lost plan never strands them. And a sale pushed from the counter while the
workspace is read only is still taken (decision 18): the money is already in the drawer.

```diff
@@ -59,7 +59,9 @@ import {
   type TestPostgres,
   type TestRedis,
 } from '../testing/containers.js';
+import { entitlementsOf, makeTestPlan, setPlan } from '../testing/billing.js';
 import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
+import { tenantIdOf } from '../testing/storefront.js';
 import { joinWithoutRoles } from '../testing/workspace.js';
 
 // Step 17c: a knitwear factory books its suppliers' bills. The mill bills the fabric that came in
@@ -1487,3 +1489,43 @@ describe('a posted bill', () => {
     expect(row?.payable).toBe(row?.owed);
   });
 });
+
+// Step 24a: a plan without approvals. The bill levels set above stay saved, but no level applies,
+// so a submitted bill is approved and posted at once: without this it would wait for ever for a
+// round its workspace may no longer set up. Last in the file: it changes the plan, then puts the
+// trial back
+describe('a plan without approvals', () => {
+  it('posts a submitted bill at once, and keeps the levels for when the flag comes back', async () => {
+    const tenantId = await superuserSql(async (sql) => {
+      const id = await tenantIdOf(sql, 'rupsha-knit');
+      await setPlan(app, sql, id, {
+        kind: 'paid',
+        plan: await makeTestPlan(sql),
+        entitlements: entitlementsOf({ flags: ['feature.purchase'] }),
+      });
+      return id;
+    });
+    try {
+      // Over the Finance manager's ৳1,00,000: with the flag on, this would wait for a step
+      const bill = await billed(
+        billForm(landlord, [billLine(servicing, '1', '150000')], {
+          supplierBillNumber: 'SRV-24A',
+          submit: true,
+        }),
+      );
+      expect(bill.status).toBe('posted');
+      expect(bill.approval.rounds[0]).toMatchObject({ status: 'approved', steps: [] });
+      // Setting the levels is what the flag closes; reading them is not
+      const rule = await send('PUT', '/approval-rules/bill', {
+        levels: [{ minAmount: '50000', roleId: financeManager.id }],
+        version: 1,
+      });
+      expect(rule.statusCode, rule.body).toBe(403);
+      expect(problemOf(rule).code).toBe('plan_feature_missing');
+      const { items } = approvalRuleListSchema.parse((await send('GET', '/approval-rules')).json());
+      expect(items.find((item) => item.document === 'bill')?.levels).toHaveLength(1);
+    } finally {
+      await superuserSql((sql) => setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: 14 }));
+    }
+  });
+});
```

**Approvals off.** The bill levels set earlier in the file stay saved. With a plan that lacks `feature.approvals`, a
bill over the Finance manager's ৳1,00,000 is submitted and comes back posted, with a round that is approved and has
no steps (decision 33). Changing the levels is refused; reading them is not, and they are still there for when the
flag comes back.

```diff
@@ -45,7 +45,9 @@ import {
   type TestPostgres,
   type TestRedis,
 } from '../testing/containers.js';
+import { everythingWith, makeTestPlan, readOnlyState, setPlan } from '../testing/billing.js';
 import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
+import { tenantIdOf } from '../testing/storefront.js';
 import { joinWithoutRoles } from '../testing/workspace.js';
 import { SyncLogCleanup } from './sync-log-cleanup.js';
 
@@ -948,3 +950,32 @@ describe('the answers kept', () => {
     expect(refusal((await push([old]))[0])).toEqual({ code: 'sync_id_taken' });
   });
 });
+
+// Step 24a: a workspace whose plan and grace days ended. The device's work waits (decision 8):
+// its refusal is not kept, so Retry on the Sync page sends the same command again once the owner
+// has paid, with no new id. Last in the file: it changes the plan, then puts the trial back
+describe('a read-only workspace', () => {
+  it('keeps a customer made offline waiting, stores no answer, and takes it once paid', async () => {
+    const tenantId = await tenantIdOf(sql, 'meghna-distributors');
+    const plan = await makeTestPlan(sql);
+    // Taken while the workspace was open
+    const before = newCustomer('Kushtia Drug House');
+    accepted((await push([before]))[0]);
+    await setPlan(app, sql, tenantId, readOnlyState(plan));
+    try {
+      const command = newCustomer('Padma Medicine Corner');
+      const [refused, kept] = await push([command, before]);
+      expect(refusal(refused)).toEqual({ code: 'workspace_read_only' });
+      expect(await answerRow(command.id)).toBeNull();
+      expect((await send('GET', `/customers/${command.customerId}`)).statusCode).toBe(404);
+      // A command taken before the workspace closed still gets its true answer
+      accepted(kept);
+
+      await setPlan(app, sql, tenantId, { kind: 'paid', plan, entitlements: everythingWith() });
+      accepted((await push([command]))[0]);
+      expect(await answerRow(command.id)).toMatchObject({ status: 'accepted' });
+    } finally {
+      await setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: 14 });
+    }
+  });
+});
```

**The sync push while read only.** A new customer made offline is refused with `workspace_read_only`, and no answer
is kept (`answerRow` is `null`), so the customer does not exist either. A command taken before the workspace closed,
sent again in the same push, still gets its stored answer, `accepted`. Once the owner pays, the same command (same
id) is taken. This is the Sync page's Retry working with no new id (decision 35).

```diff
@@ -42,6 +42,7 @@ import {
   type TestPostgres,
   type TestRedis,
 } from '../../testing/containers.js';
+import { entitlementsOf, makeTestPlan, readOnlyState, setPlan } from '../../testing/billing.js';
 import { bearer, type SignedIn, signUp } from '../../testing/http.js';
 import { lastMailTo } from '../../testing/mailpit.js';
 import {
@@ -862,3 +863,43 @@ describe('the sweep', () => {
     expect((await onlyOrderOf(done)).status).toBe('confirmed');
   });
 });
+
+// Step 24a (decision 8): a read-only workspace, or a plan without the online shop, takes no new
+// order. Everything already under way goes on: the shop still shows its products, and an order
+// placed before still gets its code, its parcel and its money. Last in the file: it changes the
+// plan, then puts the trial back
+describe('a shop whose plan takes no orders', () => {
+  it('refuses a new order, and still confirms one placed before', async () => {
+    const plan = await makeTestPlan(sql);
+    const phone = phoneOf(901);
+    const token = await placeTwo(shopper(901), phone);
+    try {
+      for (const state of [
+        readOnlyState(plan),
+        {
+          kind: 'paid' as const,
+          plan,
+          entitlements: entitlementsOf({ flags: ['feature.purchase', 'feature.pos'] }),
+        },
+      ]) {
+        await setPlan(app, sql, shop.tenantId, state);
+        const res = await shopPost(
+          app,
+          '/orders',
+          shopper(902),
+          orderRequest(shop.listingId, 2, phoneOf(902), TWO_NEEM),
+        );
+        expect(res.statusCode, res.body).toBe(422);
+        expect(problemOf(res).code).toBe('shop_not_taking_orders');
+      }
+      // Nothing was written for the refused ones
+      expect(await ordersOf(phoneOf(902))).toEqual([]);
+
+      const { code } = await codeFor(mail.apiUrl, phone);
+      const confirmed = await shopPost(app, '/orders/verify', shopper(901), { token, code });
+      expect(confirmed.statusCode, confirmed.body).toBe(200);
+    } finally {
+      await setPlan(app, sql, shop.tenantId, { kind: 'trial', endsInDays: 14 });
+    }
+  });
+});
```

**The shop's checkout.** Read only, and a plan without the online shop, each answer a new order `422
shop_not_taking_orders`, and nothing is written for it. An order placed before the change still gets its phone code
confirmed: only starting new work is refused.

```diff
@@ -1,6 +1,7 @@
 import type { INestApplicationContext } from '@nestjs/common';
 import type { NestFastifyApplication } from '@nestjs/platform-fastify';
 import {
+  billingUsageSchema,
   customerSchema,
   invoiceSchema,
   memberPageSchema,
@@ -40,6 +41,7 @@ import {
   type TestPostgres,
   type TestRedis,
 } from '../../testing/containers.js';
+import { everythingWith, makeTestPlan, setPlan } from '../../testing/billing.js';
 import { bearer, logIn, type SignedIn, signUp } from '../../testing/http.js';
 import { lastMailTo } from '../../testing/mailpit.js';
 import {
@@ -1026,3 +1028,32 @@ describe('the list', () => {
     expect(await found('Nobody by this name')).toEqual([]);
   });
 });
+
+// Step 24a: the plan's invoices a month never stop a parcel at the shopper's door. Delivered posts
+// the invoice whatever the count (the goods are gone), and the invoice still counts. Last in the
+// file: it changes the plan, then puts the trial back
+describe("the plan's invoice limit", () => {
+  it('never refuses the invoice of a delivered order, and counts it', async () => {
+    const order = await confirmedWithSalesOrder(890);
+    await setPlan(app, sql, shop.tenantId, {
+      kind: 'paid',
+      plan: await makeTestPlan(sql),
+      entitlements: everythingWith({ 'limit.invoices_per_month': 0 }),
+    });
+    try {
+      const packed = await move(order.id, 'pack', {
+        version: order.version,
+        lines: [whole(1, '2')],
+      });
+      const shipped = await move(order.id, 'ship', { version: packed.version });
+      const delivered = await move(order.id, 'deliver', { version: shipped.version });
+      expect(delivered.invoice?.number).toBeTruthy();
+      const usage = billingUsageSchema.parse((await send('GET', '/billing/usage')).json());
+      const invoices = usage.items.find((item) => item.key === 'limit.invoices_per_month');
+      expect(invoices?.limit).toBe(0);
+      expect(invoices?.used).toBeGreaterThanOrEqual(1);
+    } finally {
+      await setPlan(app, sql, shop.tenantId, { kind: 'trial', endsInDays: 14 });
+    }
+  });
+});
```

**The shop's Delivered never waits for the plan.** With an invoice limit of 0, an order is packed, shipped and
delivered, and Delivered posts its invoice anyway: the goods are at the shopper's door. The usage route then counts
it.

```diff
@@ -44,6 +44,13 @@ import {
   type TestRedis,
   type TestStorage,
 } from '../testing/containers.js';
+import {
+  entitlementsOf,
+  makeTestPlan,
+  type PlanState,
+  readOnlyState,
+  setPlan,
+} from '../testing/billing.js';
 import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
 import { lastMailTo } from '../testing/mailpit.js';
 import { joinWithoutRoles } from '../testing/workspace.js';
@@ -906,3 +913,71 @@ describe('Running the schedules', { timeout: 40_000 }, () => {
     expect(await exportsOf(owner)).toHaveLength(files);
   });
 });
+
+// Step 24a: a plan without scheduled reports, or a read-only workspace. The sweep hands nothing
+// over, but moves the next run on, so a workspace that pays again gets its next email on time and
+// not a pile of the ones it missed. The schedule itself is not touched: it was not paused by a
+// person, and it sends again by itself once the flag is back. Last in the file: it changes the
+// plan, then puts the trial back
+describe('a plan without scheduled reports', () => {
+  it('hands nothing over, moves the next run on and keeps the last one', async () => {
+    const sweep = worker.get(ReportScheduleSweep);
+    const early = await schedule(trialBalance({ frequency: 'daily', hour: 7 }, [owner.userId]));
+    const handedOver = () =>
+      superuserSql(async (sql) => {
+        const [row] = await sql<{ n: number }[]>`
+          SELECT count(*)::int AS n FROM outbox_events
+          WHERE type = 'report.schedule_due' AND payload ->> 'scheduleId' = ${early.id}`;
+        return row?.n ?? -1;
+      });
+    // Read from the table, not the list route: "gives up on filters it cannot read" above left a
+    // schedule whose filters the list cannot show
+    const row = () =>
+      superuserSql(async (sql) => {
+        const [found] = await sql<
+          { status: string; next_run_at: Date | null; last_run_at: Date | null }[]
+        >`SELECT status, next_run_at, last_run_at FROM report_schedules WHERE id = ${early.id}`;
+        if (!found) throw new Error('the schedule is gone');
+        return found;
+      });
+    const plan = await superuserSql((sql) => makeTestPlan(sql));
+    // Each state, and how it refuses a new schedule: the flag closes starting one, read only closes
+    // every write. The schedules already there stay either way
+    const states: [state: PlanState, status: number, code: string][] = [
+      [
+        { kind: 'paid', plan, entitlements: entitlementsOf({ flags: ['feature.purchase'] }) },
+        403,
+        'plan_feature_missing',
+      ],
+      [readOnlyState(plan), 423, 'workspace_read_only'],
+    ];
+    try {
+      for (const [state, status, code] of states) {
+        await superuserSql((sql) => setPlan(app, sql, tenantId, state));
+        const before = await row();
+        if (before.next_run_at === null) throw new Error('no next run');
+        // A minute after it was due. Nothing else of this workspace is due by then: the earliest
+        // other schedule runs at 08:00
+        const now = new Date(before.next_run_at.getTime() + 60_000);
+        expect(await sweep.run(now)).toBe(0);
+        expect(await row()).toEqual({
+          status: 'active',
+          next_run_at: nextReportScheduleRun(early.when, TIME_ZONE, now),
+          last_run_at: null,
+        });
+        expect(await handedOver()).toBe(0);
+
+        const refused = await send(
+          'POST',
+          '/report-schedules',
+          trialBalance({ frequency: 'daily', hour: 6 }, [owner.userId]),
+        );
+        expect(refused.statusCode, refused.body).toBe(status);
+        expect(problemOf(refused).code).toBe(code);
+      }
+    } finally {
+      await superuserSql((sql) => setPlan(app, sql, tenantId, { kind: 'trial', endsInDays: 14 }));
+      expect((await send('DELETE', `/report-schedules/${early.id}`)).statusCode).toBe(204);
+    }
+  });
+});
```

**Scheduled reports.** For a plan without the flag and for read only, the sweep a minute after the schedule was due
hands nothing over (no `report.schedule_due` in the outbox), moves `next_run_at` to the next day's 07:00, keeps
`last_run_at` empty, and leaves the schedule active. A new schedule is refused with the right answer for each state:
403 `plan_feature_missing` without the flag, 423 `workspace_read_only` while read only.

The schedule is read from the table, not from `GET /report-schedules`. An earlier test in this file ("gives up on
filters it cannot read") stores a branch filter that is not an id, and from then on the list route answers 500 for
that workspace: `filterNames()` sends the text to a `uuid` column. That is a step 21c bug, outside this guide; it is
written down in this guide's open points.

### Check part 4

```bash
pnpm --filter @omnivo/api typecheck
pnpm exec eslint apps/api/src/billing apps/api/src/testing apps/api/src/sales apps/api/src/pos \
  apps/api/src/purchase apps/api/src/sync apps/api/src/storefront apps/api/src/reports
pnpm --filter @omnivo/api test
cd apps/api
npx vitest run src/billing src/sales/invoices.int.spec.ts src/pos/pos.int.spec.ts \
  src/purchase/bills.int.spec.ts src/sync/sync-push.int.spec.ts src/storefront/orders \
  src/reports/report-schedules.int.spec.ts --maxWorkers=3
```

While writing this part: `billing.int.spec.ts` 16 tests, `billing.tenant-leak.int.spec.ts` 5, and the changed
files all pass (invoices 28, POS 34, bills 20, sync push 32, shop orders 23, storefront orders 19, report schedules
20). The API's unit tests still pass (307).

Three checks broke the code on purpose, ran the tests and put the code back:

- **The advisory lock removed** from `assertWithinLimit`: "two branches at the same moment" fails with
  `[201, 201]`. (Before the gate was added, it passed; that is why the gate is there.)
- **The cache not cleared** after the sweep: the sweep test fails, because the plan route still says "past due".
- **The read-only check removed** from the sync push: the customer made offline is accepted, and the test fails.

## Part 5: Run it and check it

Every check ran once on the whole repo, in the order CI runs them, after part 4. All of them pass. Two needed a second look:

- **Integration:** one file, `src/inventory/stock.int.spec.ts`, did not start: Docker took more than 10 seconds to
  bind the Valkey container's port (`Timed out ... waiting for container ports to be bound`), so its 26 tests were
  skipped. Run alone, the file passes (26 of 26). That makes 1,026 tests in 59 files, all passing.
- **Playwright (app):** 508 passed and 5 failed on the first run, after 1.2 hours on a busy machine. All 5 were
  timeouts: a click or a fill that waited 30 seconds (`stock.e2e.ts:34` and `:55`,
  `storefront-orders.e2e.ts:304`), the device's first pull that took more than 25 seconds
  (`storefront-coupons.e2e.ts:53`), and a toast not seen in 5 seconds (`storefront-cod.e2e.ts:262`). None of them
  touches a plan. Run again, by file and line, all 5 pass on the computer and on the phone (10 of 10). The Admin
  console's suite had 2 flaky tests on the phone (`sign-in.e2e.ts:97`, `team.e2e.ts:18`) that passed on their retry;
  24a does not change the console.

Three things were put right before the guide was written, and the code above already has them:

- the bundle check found the plan schemas in the app's first load: `planCodeSchema` now has its own file (part 1,
  "The plan at sign-up");
- `billing.ts` and `gating.ts` named the decisions by an older numbering (one less than the list at the top of this
  guide);
- in `invitations.service.ts` two comment paragraphs of `join()` ran together.

### The API description

`pnpm test:openapi` passed. The file was generated again in parts 1 and 3 (`pnpm --filter @omnivo/contracts
gen:openapi`): part 1 added the `billing` routes, the `x-plan-feature` and `x-runs-when-read-only` marks and the
three error codes, and part 3 added `shop_not_taking_orders`.

### The bundle

`pnpm test:bundle-size` passed: the first load is 256.7 KB gzipped of its 260 KB budget (23c: 256.4 KB), and the
files the service worker keeps are 1,686 KB of 2,048 KB. The 0.3 KB is the four new error texts and their codes,
which the first load carries for every screen. The first run measured 258.0 KB: the sign-up form imported its plan
code from `plans.ts` and brought every plan schema with it. Part 1's `plan-code.ts` fixed that, and the check was run
again on the new build. 24a changes nothing in `apps/app` or `apps/admin`: the plan's screens are 24c. The only change a browser
gets is the shop's checkout, which knows one more refusal (part 3), and the app's and the console's word files, which
have the four new error texts.

### Try it

24a has no screen, so it is tried with `curl` and `psql`. Two new migrations, 0094 and 0095. The migration gives
every workspace already in your database 30 days of everything (decision 13).

```bash
pnpm install
pnpm db:migrate        # 0094 and 0095
pnpm dev
```

Take a member's token from the app's requests in the browser's developer tools (the `Authorization` header), and
the workspace's id from `pnpm db:psql` (`SELECT id, slug FROM tenants;`).

- [ ] `curl -s -H "Authorization: Bearer $TOKEN" http://localhost:3000/billing/plan` answers `"status":"trialing"`,
      `"plan":null`, every feature key, every limit `null`, and `accessEndsAt` 30 days from the migration.
- [ ] Sign up a new workspace from `http://localhost:5173/sign-up?plan=growth`. In `pnpm db:psql`,
      `SELECT period_kind, chosen_plan_code, access_ends_at FROM tenant_subscriptions ORDER BY created_at DESC
      LIMIT 1;` shows `trial`, `growth` and a date 14 days away. With `?plan=nonsense` the code is empty and the
      sign-up still works.
- [ ] `curl -s -H "Authorization: Bearer $TOKEN" http://localhost:3000/billing/usage` as the Owner shows the users,
      branches, registers and this month's invoices, with `invoiceMonth` like `2026-12`. A member whose role has no
      `core.billing.manage` gets `403`.
- [ ] Put the first workspace past its grace days, as the superuser, and clear its cached plan:

      ```sql
      UPDATE tenant_subscriptions
         SET access_ends_at = now() - interval '8 days', grace_ends_at = now() - interval '1 day'
       WHERE tenant_id = '<id>';
      ```

      ```bash
      docker compose -f infra/docker/docker-compose.yml exec cache valkey-cli DEL t:<id>:plan
      ```

      Now `GET /billing/plan` says `"status":"read_only"`, a new customer from the app is refused with `423` and
      `workspace_read_only`, and the lists, reports and exports still open. (Without the `DEL`, the API notices
      within 5 minutes, when its cached copy ends.)
- [ ] Put it back: the same `UPDATE` with `now() + interval '30 days'` and `now() + interval '37 days'`, then the same
      `DEL`. A new customer is saved again.
- [ ] `cd apps/api && npx vitest run src/billing --maxWorkers=2`: the 16 plan tests and the 5 grant tests pass.

## What comes next

- **24a.6 (on request):** the docs: `docs/build-plan.bn.md` step ২৪ (24a done; section ৯'s line for steps ২২–২৪
  stays open until 24d), `docs/system-design.bn.md` §13 (the subscription table and its roles, the guard, the
  limits under a lock, the trial trigger, read only), and `CLAUDE.md`: the "Platform routes and plans" section
  ("nothing is gated by them until step 24" is no longer true; where the gating lists live; that only
  `omnivo_platform` writes `tenant_subscriptions`).
- **On the servers:** nothing to set. The migration gives every workspace on the demo and on production 30 days of
  everything from the deploy, so nobody is locked out by 24a. With no way to pay yet (24b), those 30 days are the
  time 24b to 24d have before the first workspace's grace days start. If 24b is late, a longer trial is one `UPDATE`
  as the migrator, until 24d's console can do it.
- **Points left for a decision:**
  - **A step 21c bug, found in part 4, not fixed here:** `GET /report-schedules` answers 500 for the whole workspace
    once a schedule's stored branch filter is not a uuid. `filterNames()` in
    `apps/api/src/reports/report-schedules.service.ts` sends the text to a `uuid` column. The schedule form never
    stores such a filter, but an old or hand-made row can. The fix is to check the id's shape before the query, or
    to read the name with `id::text = $1`.
  - **For 24c:** a draft's approval card still lists the levels its amount reaches while `feature.approvals` is off,
    because reads never check the plan. Submitting it approves it at once (part 3), so the card should say so, or
    hide the levels.
  - **For 24c:** the POS's sales, shifts and returns are never refused for the plan (part 1). The app must stop a
    device from starting a shift when the flag is off.
  - **Before the first paid plan:** the Free plan is the first `plan` of the newest release with a ৳0 month price.
    If the team publishes no such plan, an ended trial goes to its grace days and then read only, as decision 7
    says.
- **24b:** paying: Omnivo's own SSLCommerz page (on the fake gateway and the sandbox until the team has an account),
  the gateway's notice handled once, the receipt without VAT (no BIN yet), changing the plan, add-ons, and the
  platform's coupons at checkout.
