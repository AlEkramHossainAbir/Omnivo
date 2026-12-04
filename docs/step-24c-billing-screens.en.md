# Step 24c: Billing, part 3 — the app's screens

> The implementation guide for "Phase 8 → Step 24", the third part, of [build-plan.bn.md](build-plan.bn.md).
> Step 24 has four parts:
>
> - **24a:** each workspace's subscription and what it gives, the trial and read only
>   ([step-24a-entitlements.en.md](step-24a-entitlements.en.md)).
> - **24b:** paying: Omnivo's own SSLCommerz page, the gateway's notice handled once, the receipt, changing the plan,
>   add-ons, and the platform's coupons at checkout ([step-24b-payments.en.md](step-24b-payments.en.md)).
> - **24c (this guide):** the app's screens: Plan and billing, choosing a plan and paying, the test payment page,
>   the plan banner, the locked pages, the limits, and the plan in the device's copy.
> - **24d:** the Admin console's Workspaces, Payments and Coupons pages, a bank transfer typed by Finance, a longer
>   trial or grace, and the reminder emails.

> Every file in this guide was placed in a separate copy of the repo (on top of commit `ea1c5f5`, "sslcommerz added",
> which is 24b) and checked on 2026-12-03: `pnpm dedupe --check`, `pnpm build`, `pnpm format`, the three ESLint runs,
> `pnpm typecheck`, `pnpm test` (1,959, of them 788 in `packages/contracts`, 321 in `apps/api`, 304 in `apps/app`, 274
> in `apps/shop`, 126 in `packages/sync`, 44 in `packages/auth`, 30 in `apps/admin`, 29 in `apps/website`, 22 in
> `packages/ui` and 21 in `packages/i18n`), `pnpm test:integration` on Testcontainers (1,063 in 61 files),
> `pnpm test:tenant-leak` (220 in 31 files), `pnpm boundaries`, `pnpm test:openapi`, `pnpm test:bundle-size` (first
> load 259.9 KB gz of 265), the app's Playwright suite on a computer and on a phone (529 passed and 3 skipped on
> purpose on the first run; the 12 that failed on a busy machine are not billing tests and passed when run again,
> part 6), the PWA tests (4), the shop's Playwright suite (50 passed, 2 skipped), the Admin console's (44, two of them
> on Playwright's own retry) and the website's (30 passed, 2 skipped). "Try it" (part 6) ran in a browser on the real
> API, the worker and the app's production build, on throwaway containers with the fake gateway: read only, the
> banner, a failed and a paid payment through the test payment page, the receipt and its email, a period that starts
> and a locked link, offline, and the phone width. A payment on the real SSLCommerz sandbox is still to do. Not run: a
> real deploy.

## Goal

🧾 **A workspace sees its plan and pays for it in the app.** After 24b a workspace can pay, but only with `curl`.
After 24c the owner opens Setup → Plan and billing, sees the plan, what it gives and how much of each limit is used,
picks a plan, its add-ons and a coupon, sees the price before paying, and pays on SSLCommerz's page (in development,
on the app's own test payment page). Every member sees a banner when the trial or the paid days are about to end,
when they have ended, and when the workspace is read only. A feature the plan does not have stays in the menu with
a lock, and its pages say so; the limits show early ("4 of 5 users"). The device keeps the plan in its sealed copy,
so all of this works offline too.

## Decisions

Step 24's decisions 1–14 are in [step-24a-entitlements.en.md](step-24a-entitlements.en.md#decisions), and 24b's
B1–B12 in [step-24b-payments.en.md](step-24b-payments.en.md#decisions). These were agreed for 24c before the code was
written (2026-12-02):

- **C1.** Two pages, both for `core.billing.manage` only, in Setup → Workspace. `/billing` (Plan and billing): the
  current plan, the usage and the payments. `/billing/plans`: the plan cards, Month / Year, the add-ons, the coupon,
  and a price card with "Pay ৳x". A dialog is too small for the add-ons and the coupon.
- **C2.** Without `core.billing.manage` the two pages are not in the menu. Everyone sees the banner; without the
  permission it says "Ask a workspace owner to choose a plan", with no link.
- **C3.** The plans come from `GET /public/v1/plans` (the release the website shows): bullets, badge, highlight and
  the chosen interval's price. A `contactSales` plan has "Talk to us" in place of Pay. A ৳0 plan is not bought; its
  card says the workspace moves there by itself when a plan ends. The page starts on `chosenPlanCode`, else the
  current plan, else the highlighted one.
- **C4.** Each change asks `POST /billing/quote` 300 ms after the last one. The price card shows the lines, the
  coupon (its problem under the coupon box), the credit, the total, and when the days start. Pay calls `checkout` and
  opens its `url`; with no `url` and a paid payment, a toast and back to `/billing`. `409 billing_quote_changed`
  asks again and says the price changed; `503 billing_payments_off` shows "Paying is not open yet" and no Pay.
- **C5.** Back from the gateway, `/billing?payment=<id>` shows a notice for the payment: paid (with the receipt's
  number), started (asks `check` once, then looks every 4 seconds for a minute, then "Check again"), or failed,
  cancelled, expired or not opened, with "Try again" (the plans page with the same plan, interval and add-ons). The
  address keeps `?payment`, so a reload shows the same notice.
- **C6.** `/billing/test-payment?tranId&amount` is the fake gateway's page (B10): no shell, no sign-in, `noindex`; a
  card that says it is a test page, the amount and the transaction, and three buttons (Pay, Fail, Cancel) in one real
  form that posts to the API's return path with a `val_id` from `fakeValId()`. It is in every build, like the shop's:
  on production the API asks SSLCommerz, so a fake `val_id` pays nothing.
- **C7.** The plan banner, a new App UI component: one full-width line over every page, only when there is
  something to do. The trial or the paid days end within 7 days and nothing is paid after them (`brand-soft`; `warn`
  from 3 days); the days ended (past due, `warn`); read only (`crit`). It can't be closed. A free plan, or more than
  7 days left, has none. The 24d reminder emails go 7, 3 and 1 days before, so the banner starts with the first.
- **C8.** `GET /billing/plan` also says which paid period waits to start (`nextPeriod`, from 24b's
  `next_payment_id`). Without it, someone who paid ahead would still see "pay now". This is 24c's only API change.
- **C9.** A menu link knows its plan flag (`feature` in `nav.ts`). With the flag off the link stays, with a 14px
  `SquareLock02` icon on the right and "not in your plan" in its accessible name. The page still reads and finishes
  what was started (the API keeps those open); its "New …" buttons are hidden and a neutral document notice says the
  feature is not in the plan, with "See plans". A page that only sets the feature up shows a locked empty state.
- **C10.** Pages that count their own rows say the limit early: Team ("4 of 5 users"), Branches and POS registers.
  At the limit the button is disabled and the line is `warn`. Invoices a month are only the API's refusal and the
  usage card.
- **C11.** Read only: the banner and the API's `423` text, no global disabling. A form in device mode, with the kept
  plan read only, shows a `warn` notice and no save button, like the 7-day rule.
- **C12.** The device keeps the plan's answer in its sealed copy (`keepPlan`, like the Overview's), with the gap
  between the device's clock and the server's. Offline, the status is worked out again with `subscriptionStatus()`.
  With nothing kept, everything is open: a device is never locked out because it has no copy. The plan is asked
  again after 5 minutes (the API's cache) and after a payment.
- **C13.** With `feature.pos` off, `/pos` shows a locked empty state in the "Open a shift" card's place. A shift
  already open goes on (sell, return, close): the API never refuses them. Read only never stops the POS.
- **C14.** With `feature.approvals` off, a draft's approval card lists no levels and says that submitting approves it
  at once (a bill or a supplier payment: posts it).
- **C15.** The sign-up page reads `?plan=growth` and sends it as `plan`, so the plans page starts on it (C3).
- **C16.** The payments are a table, with no page of their own: date, plan and interval, kind, total, status and the
  receipt ("Preparing the receipt…" while the worker draws it, looked at every 5 seconds for a minute). Status pills:
  Waiting for the payment (`brand`, `Clock01`), Paid (`good`, `CheckmarkCircle02`), Failed (`CreditCardNotAccept`),
  Cancelled (`CancelCircle`), Expired (`Hourglass`), Page did not open (`Unlink04`), the last four neutral. A paid
  payment whose days have not started has a second `brand` pill, "Starts 30 Dec".

My own decisions while writing the code continue 24b's numbers, from 70, and are named where they apply.

<!-- PART 24c.1 -->

## Part 1: The contracts and the API

The screens need two more facts from `GET /billing/plan` (C8), and one pure rule that decides the banner (C7). Both
go into the contracts first. Before them comes a move that the app's first page load needs.

### The rules that need no schema, in a file of their own

The app's shell (the menu, the banner) is in the first page load, and its budget is 260 KB gz; after 24b it was at
257.2 KB. The shell needs three billing rules on every page: `hasFeature()` for the menu's locks, `planNotice()` for
the banner, and `subscriptionStatus()` for the copy the device keeps. They live in `billing.ts`, next to the
schemas. A schema is a top-level `z.object(...)` call, and the bundler can never prove such a call has no side
effect, so it keeps every one of them once anything in the file is imported. 24a.5 found the same with `plans.ts`:
one schema import grew the first load by 1.6 KB. So the rules move to a new file that imports zod nowhere.

```ts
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
```

The file's imports are `import type` only. A type import is erased when the code is compiled, so it costs the bundle
nothing, and the circle it makes with `billing.ts` (which imports the status lists back) exists only for the type
checker. `WorkspaceEntitlements` stays inferred from its schema in `billing.ts` (CLAUDE.md rule 2: types come from
the source of truth), and this file only borrows the type.

The days, the period kinds, the statuses, `subscriptionStatus()`, `hasFeature()`, `limitOf()` and `withinLimit()`
are moved as they were, word for word. Nothing that calls them changes: the package's index exports both files, so
`import { subscriptionStatus } from '@omnivo/contracts'` still works in the API and the worker.

**`planNotice()`** is new (C7). It answers what the banner says, or `null` for no banner:

- It calls `subscriptionStatus()` first, so the banner and the API's guard change at the same instant. The API
  refuses writes from `graceEndsAt` on (`at < end` is the rule), and the banner says "read only" from that same
  millisecond.
- `read_only` falls back to the access end, then to `''`, only for the type checker: a plan that is read only always
  has both dates (a database check keeps them together, 24a part 2).
- `past_due` checks both dates for the same reason, and only then returns them as strings the type knows are there.
- `nextPeriod !== null` means days are paid after these (C8). The payment moved the end dates at once (24b decision
  52), so `accessEndsAt` is already the end of the waiting period; asking to pay would be wrong. The input type is
  `{ startsAt: string } | null`, not `unknown`: with `unknown`, a missing field (`undefined`) would pass the
  `!== null` test and hide every banner.
- The free check is there for the type: after it, `periodKind` is `'trial' | 'paid'`, the only two the banner names.
  A free plan has no end date anyway, so the line before already returned.
- `daysLeft` is rounded up. The days end at an instant (the trial's end is the moment the workspace was made, 14 days
  later), so the last 5 hours read "1 day left" and never "0 days left". Rounding down would also make the banner
  start a day late. The count is not in the workspace's time zone on purpose: it is "how long until", and the date
  the banner shows next to it is formatted in the workspace's zone by the app.
- `PLAN_NOTICE_DAYS` (7) and `PLAN_NOTICE_SOON_DAYS` (3) match the 24d reminder emails (7, 3 and 1 days before), so
  the banner appears with the first email and turns `warn` with the second.

```diff
@@ -1,12 +1,12 @@
 import { z } from 'zod';
 
+import { SUBSCRIPTION_PERIOD_KINDS, SUBSCRIPTION_STATUSES } from './billing-status.js';
 import { defineRoute } from './http.js';
 import {
   localizedTextSchema,
   PLAN_FEATURE_KEYS,
+  PLAN_INTERVALS,
   type PlanEntitlement,
-  type PlanFlagKey,
-  type PlanLimitKey,
   type PlanProductType,
 } from './plans.js';
 
@@ -17,58 +17,9 @@ import {
 // a feature from a workspace that paid for it. The status is never stored: it is worked out from
 // the subscription's dates every time it is read (decision 6), so a worker that runs late or not at
 // all can never leave a workspace open too long or closed too early.
-
-// ---------------------------------------------------------------------------------------------
-// The days (system-design §13.1, §13.2)
-
-// A new workspace tries everything for 14 days, with no card (decision 7)
-export const TRIAL_DAYS = 14;
-// After the paid days (or the trial) end, the workspace keeps working for 7 more days with a
-// warning; then it is read only. Nothing is ever deleted for not paying
-export const GRACE_DAYS = 7;
-
-// ---------------------------------------------------------------------------------------------
-// The period a workspace is in
 //
-// - trial: the first 14 days. No plan; everything is on (TRIAL_ENTITLEMENTS)
-// - paid: days paid for (step 24b). Ends on access_ends_at
-// - free: a plan with a ৳0 price. Never ends, so it has no grace either
-export const SUBSCRIPTION_PERIOD_KINDS = ['trial', 'paid', 'free'] as const;
-export type SubscriptionPeriodKind = (typeof SUBSCRIPTION_PERIOD_KINDS)[number];
-
-// What the workspace may do now, worked out from the dates:
-// - trialing / active: everything its entitlements give
-// - past_due: the same, with a warning, until the grace ends
-// - read_only: it can read, export and pay; every other write is refused (workspace_read_only)
-export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'read_only'] as const;
-export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
-
-// A Date from the database, or an ISO string from the wire (the app works the status out on the
-// device too, from the copy it keeps)
-type Instant = Date | string;
-
-function msOf(value: Instant): number {
-  return typeof value === 'string' ? Date.parse(value) : value.getTime();
-}
-
-export interface SubscriptionDates {
-  periodKind: SubscriptionPeriodKind;
-  // null = never ends (a free plan)
-  accessEndsAt: Instant | null;
-  // null exactly when accessEndsAt is null (a database check keeps them together)
-  graceEndsAt: Instant | null;
-}
-
-// The one place the status comes from: the API's guard, the answer to the app, the worker's
-// emails and (step 24c) the app's offline copy all call this, so they can never disagree
-export function subscriptionStatus(dates: SubscriptionDates, now: Instant): SubscriptionStatus {
-  const at = msOf(now);
-  if (dates.accessEndsAt === null || at < msOf(dates.accessEndsAt)) {
-    return dates.periodKind === 'trial' ? 'trialing' : 'active';
-  }
-  if (dates.graceEndsAt !== null && at < msOf(dates.graceEndsAt)) return 'past_due';
-  return 'read_only';
-}
+// Step 24c: the days, the status and the rules that need no schema are in billing-status.ts, so
+// the app's first page load can use them without this file's schemas.
 
 // ---------------------------------------------------------------------------------------------
 // What a workspace may do (decision 3)
@@ -84,8 +35,8 @@ export const TRIAL_ENTITLEMENTS: readonly PlanEntitlement[] = PLAN_FEATURE_KEYS.
 }));
 
 // On the wire the keys are plain strings, like me.permissions: a newer server's new key must not
-// break an older app's parse (an installed app updates late). hasFeature() and limitOf() take
-// only the keys this code knows, so every caller is still typed
+// break an older app's parse (an installed app updates late). hasFeature() and limitOf()
+// (billing-status.ts) take only the keys this code knows, so every caller is still typed
 export const workspaceEntitlementsSchema = z.object({
   // The flags that are on
   features: z.array(z.string()),
@@ -94,23 +45,6 @@ export const workspaceEntitlementsSchema = z.object({
 });
 export type WorkspaceEntitlements = z.infer<typeof workspaceEntitlementsSchema>;
 
-export function hasFeature(entitlements: WorkspaceEntitlements, key: PlanFlagKey): boolean {
-  return entitlements.features.includes(key);
-}
-
-// A limit the answer does not name is 0: the plan does not include it. Never "no limit": a key
-// left out by a mistake must close a door, not open it
-export function limitOf(entitlements: WorkspaceEntitlements, key: PlanLimitKey): number | null {
-  const value = entitlements.limits[key];
-  return value === undefined ? 0 : value;
-}
-
-// May `adding` more be made when `used` already exist? null = no limit. Used by the API inside the
-// transaction that makes the row, and by the app only to show the "5 of 5 users" line early
-export function withinLimit(limit: number | null, used: number, adding = 1): boolean {
-  return limit === null || used + adding <= limit;
-}
-
 // One bought thing: the plan (always one), or an add-on or module with how many of it
 export interface EntitlementSource {
   type: PlanProductType;
@@ -169,12 +103,26 @@ export const workspacePlanSchema = z.object({
   periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
   // The plan bought; null in the trial
   plan: z.object({ code: z.string(), name: localizedTextSchema }).nullable(),
+  // Step 24c: by the month or by the year; null in the trial and on a free plan, which have no
+  // paid period. The Plan and billing page starts its Month / Year choice here
+  interval: z.enum(PLAN_INTERVALS).nullable(),
   accessEndsAt: z.iso.datetime().nullable(),
   graceEndsAt: z.iso.datetime().nullable(),
   // The plan the website's button named at sign-up (?plan=growth), or null. It only chooses which
   // plan the Plan and billing page shows first; it gives nothing (decision 7)
   chosenPlanCode: z.string().nullable(),
   entitlements: workspaceEntitlementsSchema,
+  // Step 24c (decision C8): a paid period waiting to start when these days end (24b's
+  // next_payment_id). Every member's app reads it, because the banner must not ask anyone to pay
+  // for days that are paid already. Only what the banner and the page say: the plan, the interval
+  // and when it starts
+  nextPeriod: z
+    .object({
+      plan: z.object({ code: z.string(), name: localizedTextSchema }),
+      interval: z.enum(PLAN_INTERVALS),
+      startsAt: z.iso.datetime(),
+    })
+    .nullable(),
   // The server's clock when it answered, so the app can work the status out again later from the
   // dates without trusting the device's clock alone
   serverTime: z.iso.datetime(),
```

`billing.ts` loses the moved code and imports the two status lists back for its schemas. The answer gets two fields:

- `interval`: the paid period's Month or Year. The plans page starts its Month / Year control here (C3), and the
  Plan and billing card says "Growth · monthly". It is `null` in the trial and on a free plan, which have no paid
  period, exactly as the subscription's own column is (24b's check).
- `nextPeriod`: the payment waiting to start (C8). Only its plan, interval and start: everyone in the workspace reads
  this answer (it has no permission), and the amount paid is for `core.billing.manage` only, on the payments list.

Both are required, not optional. An optional field would let an old API's answer parse as "nothing waits", and the
app would ask someone to pay twice.

```diff
@@ -6,6 +6,7 @@ export * from './attachments.js';
 export * from './audit.js';
 export * from './auth.js';
 export * from './billing.js';
+export * from './billing-status.js';
 export * from './billing-payments.js';
 export * from './bills.js';
 export * from './branches.js';
```

```diff
@@ -1,7 +1,7 @@
 import { z } from 'zod';
 
 import { signedUrlSchema } from './attachments.js';
-import type { SubscriptionPeriodKind, SubscriptionStatus } from './billing.js';
+import type { SubscriptionPeriodKind, SubscriptionStatus } from './billing-status.js';
 import { type ErrorCode, errorCode } from './errors.js';
 import { defineRoute, redirectSchema } from './http.js';
 import {
```

`billing-payments.ts` only took two types from `billing.ts`; it now takes them from where they live.

### Reading the waiting payment

```diff
@@ -1,6 +1,7 @@
 import {
   combineEntitlements,
   type PlanFlagKey,
+  type PlanInterval,
   type PlanLimitKey,
   type SubscriptionPeriodKind,
   subscriptionStatus,
@@ -9,8 +10,8 @@ import {
   type WorkspaceEntitlements,
   type WorkspacePlan,
 } from '@omnivo/contracts';
-import { tenantSubscriptionItems, tenantSubscriptions } from '@omnivo/db';
-import { asc, eq } from 'drizzle-orm';
+import { subscriptionPayments, tenantSubscriptionItems, tenantSubscriptions } from '@omnivo/db';
+import { and, asc, eq } from 'drizzle-orm';
 
 import { AppError } from '../common/http/app-error.js';
 import { getTenantId } from '../common/tenant/tenant-context.js';
@@ -24,6 +25,13 @@ import type { Transaction } from '../common/tenant/with-tenant.js';
 export interface TenantPlan {
   periodKind: SubscriptionPeriodKind;
   plan: { code: string; name: { en: string; bn: string | null } } | null;
+  // Step 24c: the paid period's interval, and the paid period waiting after it (decision C8)
+  interval: PlanInterval | null;
+  nextPeriod: {
+    plan: { code: string; name: { en: string; bn: string | null } };
+    interval: PlanInterval;
+    startsAt: string;
+  } | null;
   // ISO strings, not Dates: the same value goes into Redis as JSON and comes back unchanged
   accessEndsAt: string | null;
   graceEndsAt: string | null;
@@ -33,6 +41,12 @@ export interface TenantPlan {
 
 type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;
 export type SubscriptionItemRow = typeof tenantSubscriptionItems.$inferSelect;
+// Step 24c: what the app is told of the waiting payment (24b's next_payment_id): its plan, as the
+// payment copied it, its interval and when it starts
+export type NextPaymentRow = Pick<
+  typeof subscriptionPayments.$inferSelect,
+  'planCode' | 'planNameEn' | 'planNameBn' | 'interval' | 'startsAt'
+>;
 
 // The row → what the API works with. A trial keeps no rows of its own (decision 27): it always
 // has everything, TRIAL_ENTITLEMENTS from the code, so a key added later is in every running trial
@@ -42,6 +56,7 @@ export type SubscriptionItemRow = typeof tenantSubscriptionItems.$inferSelect;
 export function tenantPlanOf(
   row: SubscriptionRow,
   items: readonly SubscriptionItemRow[],
+  next: NextPaymentRow | null,
 ): TenantPlan {
   const entitlements =
     row.periodKind === 'trial'
@@ -60,6 +75,15 @@ export function tenantPlanOf(
       row.planCode === null || row.planNameEn === null
         ? null
         : { code: row.planCode, name: { en: row.planNameEn, bn: row.planNameBn } },
+    interval: row.interval,
+    nextPeriod:
+      next === null
+        ? null
+        : {
+            plan: { code: next.planCode, name: { en: next.planNameEn, bn: next.planNameBn } },
+            interval: next.interval,
+            startsAt: next.startsAt.toISOString(),
+          },
     accessEndsAt: row.accessEndsAt?.toISOString() ?? null,
     graceEndsAt: row.graceEndsAt?.toISOString() ?? null,
     chosenPlanCode: row.chosenPlanCode,
@@ -85,7 +109,29 @@ export async function readWorkspacePlan(tx: Transaction): Promise<TenantPlan> {
     .from(tenantSubscriptionItems)
     .where(eq(tenantSubscriptionItems.tenantId, tenantId))
     .orderBy(asc(tenantSubscriptionItems.code));
-  return tenantPlanOf(row, items);
+  // Step 24c: the waiting payment, when there is one. omnivo_app reads the payments (0096); the
+  // tenant filter is there with the id, as everywhere. A pointer with no row is impossible (a
+  // foreign key on both columns), so none is simply "nothing waits"
+  let next: NextPaymentRow | null = null;
+  if (row.nextPaymentId !== null) {
+    const [payment] = await tx
+      .select({
+        planCode: subscriptionPayments.planCode,
+        planNameEn: subscriptionPayments.planNameEn,
+        planNameBn: subscriptionPayments.planNameBn,
+        interval: subscriptionPayments.interval,
+        startsAt: subscriptionPayments.startsAt,
+      })
+      .from(subscriptionPayments)
+      .where(
+        and(
+          eq(subscriptionPayments.tenantId, tenantId),
+          eq(subscriptionPayments.id, row.nextPaymentId),
+        ),
+      );
+    next = payment ?? null;
+  }
+  return tenantPlanOf(row, items, next);
 }
 
 export function statusOf(plan: TenantPlan, now: Date = new Date()): SubscriptionStatus {
@@ -98,10 +144,12 @@ export function workspacePlanAnswer(plan: TenantPlan, now: Date = new Date()): W
     status: statusOf(plan, now),
     periodKind: plan.periodKind,
     plan: plan.plan,
+    interval: plan.interval,
     accessEndsAt: plan.accessEndsAt,
     graceEndsAt: plan.graceEndsAt,
     chosenPlanCode: plan.chosenPlanCode,
     entitlements: plan.entitlements,
+    nextPeriod: plan.nextPeriod,
     serverTime: now.toISOString(),
   };
 }
```

- `NextPaymentRow` is a `Pick` of the Drizzle row, so a renamed column is a type error here and not a silent
  `undefined`.
- `readWorkspacePlan()` reads the payment only when the pointer is set: almost every workspace has none, and then
  the answer costs no extra query. The query filters by the tenant as well as by the id, like every query in the API,
  even though RLS would hide another workspace's row anyway; the tenant column is the first of the index.
- `omnivo_app` may read `subscription_payments` (24b part 2, migration 0096), so this needs no new grant and no
  switch to `omnivo_platform`.
- A pointer with no row can't happen (a foreign key on `(tenant_id, next_payment_id)`), so a missing row is read as
  "nothing waits" instead of a 500 on every page.
- `tenantPlanOf()` takes the waiting payment as a third argument, with no default: a default of `null` would let a
  new caller forget it and quietly answer "nothing waits".

```diff
@@ -241,7 +241,8 @@ export async function priceChoice(
   const items = await itemsOf(tx, tenantId);
   const current: BillingCurrent = {
     periodKind: subscription.periodKind,
-    status: statusOf(tenantPlanOf(subscription, items), now),
+    // Only the status is read here, and it never depends on the waiting period (24c: null)
+    status: statusOf(tenantPlanOf(subscription, items, null), now),
     planCode: subscription.planCode,
     interval: subscription.interval,
     planRank: subscription.planRank,
```

The quote builds a `TenantPlan` only to read its status, which never depends on the waiting period, so it passes
`null` and says why.

```diff
@@ -2,6 +2,7 @@ import { Inject, Injectable, Logger } from '@nestjs/common';
 import {
   SUBSCRIPTION_PERIOD_KINDS,
   localizedTextSchema,
+  PLAN_INTERVALS,
   workspaceEntitlementsSchema,
 } from '@omnivo/contracts';
 import type { Redis } from 'ioredis';
@@ -20,10 +21,20 @@ import { readWorkspacePlan, type TenantPlan } from './workspace-plan.js';
 const CACHE_TTL_SECONDS = 300;
 
 // What Redis gives back is data from outside this process: parsed, never cast. A shape that no
-// longer parses (an older deploy wrote it) is read again from the database
+// longer parses (an older deploy wrote it) is read again from the database. Step 24c's two fields
+// are required, so a key 24b's API wrote is such a key: the first read after the deploy goes to
+// the database instead of answering without the waiting period
 const cachedPlanSchema = z.object({
   periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
   plan: z.object({ code: z.string(), name: localizedTextSchema }).nullable(),
+  interval: z.enum(PLAN_INTERVALS).nullable(),
+  nextPeriod: z
+    .object({
+      plan: z.object({ code: z.string(), name: localizedTextSchema }),
+      interval: z.enum(PLAN_INTERVALS),
+      startsAt: z.iso.datetime(),
+    })
+    .nullable(),
   accessEndsAt: z.iso.datetime().nullable(),
   graceEndsAt: z.iso.datetime().nullable(),
   chosenPlanCode: z.string().nullable(),
```

The Redis copy carries the two new fields. They are required in `cachedPlanSchema` on purpose: a key that 24b's API
wrote (before the deploy) has neither, fails the parse, and is read again from the database (decision 70). With
optional fields the first answers after the deploy would say "nothing waits" for up to 5 minutes. Nothing else
changes: every code path that changes `next_payment_id` already clears the key after its commit (24b: a paid
payment that waits answers `planChanged`, and the sweep that starts it clears it too).

### Tests

```ts
import { describe, expect, it } from 'vitest';

import { planNotice, type PlanNoticeInput } from './billing-status.js';

// The trial of a workspace made on 1 Dec 2026 at 10:00 UTC
const ends = '2026-12-15T10:00:00.000Z';
const grace = '2026-12-22T10:00:00.000Z';
const trial: PlanNoticeInput = {
  periodKind: 'trial',
  accessEndsAt: ends,
  graceEndsAt: grace,
  nextPeriod: null,
};

describe('planNotice', () => {
  it('says nothing while more than 7 days are left', () => {
    expect(planNotice(trial, '2026-12-01T10:00:00.000Z')).toBeNull();
    expect(planNotice(trial, '2026-12-08T09:59:59.000Z')).toBeNull();
  });

  it('counts the days left rounded up, and turns soon at 3', () => {
    expect(planNotice(trial, '2026-12-08T10:00:00.000Z')).toEqual({
      kind: 'ending',
      periodKind: 'trial',
      endsAt: ends,
      daysLeft: 7,
      soon: false,
    });
    expect(planNotice(trial, '2026-12-11T10:00:00.000Z')).toMatchObject({
      daysLeft: 4,
      soon: false,
    });
    // 3 days and 1 hour left reads 4; exactly 3 reads 3
    expect(planNotice(trial, '2026-12-12T09:00:00.000Z')).toMatchObject({ daysLeft: 4 });
    expect(planNotice(trial, '2026-12-12T10:00:00.000Z')).toMatchObject({
      daysLeft: 3,
      soon: true,
    });
    // The last hours are "1 day left", never 0
    expect(planNotice(trial, '2026-12-15T09:59:00.000Z')).toMatchObject({
      daysLeft: 1,
      soon: true,
    });
  });

  it('tells the grace days apart from read only, at the same instants as the status', () => {
    expect(planNotice(trial, ends)).toEqual({ kind: 'past_due', endedAt: ends, readOnlyAt: grace });
    expect(planNotice(trial, grace)).toEqual({ kind: 'read_only', since: grace });
  });

  it('says nothing about days whose next period is paid already', () => {
    const paid: PlanNoticeInput = {
      periodKind: 'paid',
      accessEndsAt: ends,
      graceEndsAt: grace,
      nextPeriod: { startsAt: ends },
    };
    expect(planNotice(paid, '2026-12-14T10:00:00.000Z')).toBeNull();
    // Paid days with nothing after them are the same as a trial's
    expect(planNotice({ ...paid, nextPeriod: null }, '2026-12-14T10:00:00.000Z')).toMatchObject({
      kind: 'ending',
      periodKind: 'paid',
      daysLeft: 1,
    });
  });

  it('never speaks on a free plan', () => {
    const free: PlanNoticeInput = {
      periodKind: 'free',
      accessEndsAt: null,
      graceEndsAt: null,
      nextPeriod: null,
    };
    expect(planNotice(free, '2099-01-01T00:00:00.000Z')).toBeNull();
  });
});
```

The times are chosen around the edges: 7 days and one second before the end (no banner), exactly 7 days (the
banner), 3 days and one hour (still 4, not soon), exactly 3 (soon), one minute before the end ("1 day left"), the end
itself (past due) and the grace's end (read only). A rule that rounds down, or counts from the device's day, fails
one of them.

```diff
@@ -1,14 +1,8 @@
 import { describe, expect, it } from 'vitest';
 
 import { signUpInputSchema } from './auth.js';
-import {
-  combineEntitlements,
-  hasFeature,
-  limitOf,
-  subscriptionStatus,
-  TRIAL_ENTITLEMENTS,
-  withinLimit,
-} from './billing.js';
+import { combineEntitlements, TRIAL_ENTITLEMENTS } from './billing.js';
+import { hasFeature, limitOf, subscriptionStatus, withinLimit } from './billing-status.js';
 import { PLAN_FEATURE_KEYS, PLAN_FEATURE_KIND, PLAN_FLAG_KEYS, PLAN_LIMIT_KEYS } from './plans.js';
 
 const ends = '2026-12-15T00:00:00.000Z';
```

```diff
@@ -216,6 +216,9 @@ describe('a new workspace', () => {
       status: 'trialing',
       periodKind: 'trial',
       plan: null,
+      // Step 24c: no paid period, so no interval, and nothing waits
+      interval: null,
+      nextPeriod: null,
       chosenPlanCode: 'growth',
       accessEndsAt: row.access_ends_at?.toISOString(),
       graceEndsAt: row.grace_ends_at?.toISOString(),
```

```diff
@@ -20,12 +20,14 @@ import {
   sumMoney,
   workspacePlanSchema,
 } from '@omnivo/contracts';
+import type { Redis } from 'ioredis';
 import postgres from 'postgres';
 import { afterAll, beforeAll, describe, expect, it } from 'vitest';
+import { z } from 'zod';
 
 import type { WithTenant } from '../common/tenant/with-tenant.js';
 import type { Config } from '../config.js';
-import { PAYMENT_GATEWAY, WITH_TENANT } from '../infra/tokens.js';
+import { PAYMENT_GATEWAY, REDIS, WITH_TENANT } from '../infra/tokens.js';
 import type { GatewayAccount, PaymentGateway } from '../payments/gateway.js';
 import { PlatformDb } from '../platform/platform-db.js';
 import { createTestApp, testConfig } from '../testing/app.js';
@@ -40,7 +42,7 @@ import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
 import { joinWithoutRoles } from '../testing/workspace.js';
 import { fiscalYearOf } from './billing-settle.js';
 import { BillingSweep } from './billing-sweep.js';
-import { EntitlementService } from './entitlement.service.js';
+import { EntitlementService, planCacheKey } from './entitlement.service.js';
 
 // Step 24b: paying for the plan, against a real database, on the fake gateway (B12): the quote and
 // the checkout, SSLCommerz's return and notice, what a paid payment does to the subscription
@@ -620,6 +622,30 @@ describe('paying during the trial (B1, B3)', () => {
     ]);
   });
 
+  it('tells every member of the paid period that waits, even from a 24b cache key (24c, C8)', async () => {
+    const waiting = {
+      plan: { code: 'growth' },
+      interval: 'month',
+      startsAt: trialEnds.toISOString(),
+    };
+    // The trial has no interval of its own; the month is the waiting payment's
+    expect(await planOf(rahman)).toMatchObject({ interval: null, nextPeriod: waiting });
+
+    // A key written by 24b's API has neither field. It must be read again from the database, never
+    // answered without the waiting period (the banner would ask Rahman to pay twice)
+    const cache = app.get<Redis>(REDIS);
+    const key = planCacheKey(await tenantOf(rahman));
+    const raw = await cache.get(key);
+    expect(raw).not.toBeNull();
+    const older = z.record(z.string(), z.unknown()).parse(JSON.parse(raw ?? '{}'));
+    delete older.interval;
+    delete older.nextPeriod;
+    await cache.set(key, JSON.stringify(older));
+    expect(await planOf(rahman)).toMatchObject({ nextPeriod: waiting });
+    // And the key is written again in the new shape
+    expect(JSON.parse((await cache.get(key)) ?? '{}')).toMatchObject({ nextPeriod: waiting });
+  });
+
   it('refuses a second paid period while one waits (B3)', async () => {
     for (const choice of [growth, { planCode: 'starter', interval: 'year' } as const]) {
       const problem = await refused(send(rahman, 'POST', '/billing/quote', choice), 409);
@@ -649,10 +675,13 @@ describe('paying during the trial (B1, B3)', () => {
         { key: 'limit.users', limit: 5 },
       ],
     });
-    // The cached plan was cleared after the commit: the guard reads Growth at once
+    // The cached plan was cleared after the commit: the guard reads Growth at once. Nothing waits
+    // any more: the month is the plan's own now (24c)
     expect(await planOf(rahman)).toMatchObject({
       periodKind: 'paid',
       plan: { code: 'growth' },
+      interval: 'month',
+      nextPeriod: null,
       entitlements: { features: ['feature.pos'], limits: { 'limit.users': 5 } },
     });
     // Started once: the next run finds nothing of Rahman's to start
```

The new test runs in the middle of "paying during the trial", where Rahman has paid a month that waits for the
trial's end. It checks the answer, then writes the cache key back without the two fields (what 24b's API wrote) and
checks that the answer still has the waiting period, and that the key is written again in the new shape. The sweep's
test now also checks that once the month starts, `interval` is the plan's own and nothing waits.

```diff
@@ -168622,6 +168622,20 @@
                         }
                       ]
                     },
+                    "interval": {
+                      "anyOf": [
+                        {
+                          "type": "string",
+                          "enum": [
+                            "month",
+                            "year"
+                          ]
+                        },
+                        {
+                          "type": "null"
+                        }
+                      ]
+                    },
                     "accessEndsAt": {
                       "anyOf": [
                         {
@@ -168685,6 +168699,65 @@
                         "limits"
                       ]
                     },
+                    "nextPeriod": {
+                      "anyOf": [
+                        {
+                          "type": "object",
+                          "properties": {
+                            "plan": {
+                              "type": "object",
+                              "properties": {
+                                "code": {
+                                  "type": "string"
+                                },
+                                "name": {
+                                  "type": "object",
+                                  "properties": {
+                                    "en": {
+                                      "type": "string"
+                                    },
+                                    "bn": {
+                                      "type": [
+                                        "string",
+                                        "null"
+                                      ]
+                                    }
+                                  },
+                                  "required": [
+                                    "en",
+                                    "bn"
+                                  ]
+                                }
+                              },
+                              "required": [
+                                "code",
+                                "name"
+                              ]
+                            },
+                            "interval": {
+                              "type": "string",
+                              "enum": [
+                                "month",
+                                "year"
+                              ]
+                            },
+                            "startsAt": {
+                              "type": "string",
+                              "format": "date-time",
+                              "pattern": "^(?:(?:\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\d|30)|(?:02)-(?:0[1-9]|1\\d|2[0-8])))T(?:(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(?:\\.\\d+)?(?:Z))$"
+                            }
+                          },
+                          "required": [
+                            "plan",
+                            "interval",
+                            "startsAt"
+                          ]
+                        },
+                        {
+                          "type": "null"
+                        }
+                      ]
+                    },
                     "serverTime": {
                       "type": "string",
                       "format": "date-time",
@@ -168695,10 +168768,12 @@
                     "status",
                     "periodKind",
                     "plan",
+                    "interval",
                     "accessEndsAt",
                     "graceEndsAt",
                     "chosenPlanCode",
                     "entitlements",
+                    "nextPeriod",
                     "serverTime"
                   ]
                 }
```

The OpenAPI file is made from the contracts (`pnpm gen:openapi`); CI checks it is up to date.

### Checks for this part

- `pnpm --filter @omnivo/contracts build`, then `pnpm typecheck`: every package, because the index now exports one
  more file.
- `cd packages/contracts && npx vitest run src/billing`: 41 tests.
- `cd apps/api && npx vitest run src/billing/billing.int.spec.ts src/billing/billing-payments.int.spec.ts
  src/billing/billing.tenant-leak.int.spec.ts src/billing/billing-payments.tenant-leak.int.spec.ts --maxWorkers=2`:
  60 tests on Testcontainers.
- `pnpm --filter @omnivo/contracts test:openapi`.
- Break it on purpose: make `readWorkspacePlan()` keep `next` at `null`. The new test fails ("tells every member of
  the paid period that waits"). Put the line back.

<!-- PART 24c.2 -->

## Part 2: The plan in the device's copy

Offline the app can't ask `GET /billing/plan`, but the menu's locks, the banner and the device-mode forms (C11) still
need the plan. So the device keeps the last answer in its sealed copy, the same way the Overview keeps its numbers
(step 21a). This part adds the table and three functions to `packages/sync`; 24c.4 calls them from the app.

### The table

```diff
@@ -21,6 +21,7 @@ import type {
   TenderAmount,
   Unit,
   Warehouse,
+  WorkspacePlan,
 } from '@omnivo/contracts';
 import { Dexie, type Table } from 'dexie';
 
@@ -289,6 +290,24 @@ export interface DashboardRow {
   box: Box<KeptDashboard>;
 }
 
+// Step 24c (decision C12): the workspace's plan as GET /billing/plan last answered it (plan.ts), one
+// row under the key 'plan'. Offline the app still knows which menu items are locked and which
+// banner to show. The answer's own serverTime is in the box; receivedAt is the device's clock when
+// the answer arrived, so the two clocks can be compared later (planNow).
+export interface KeptPlan {
+  plan: WorkspacePlan;
+  // Date.now() on this device when the answer arrived, in milliseconds
+  receivedAt: number;
+}
+
+export interface PlanRow {
+  key: 'plan';
+  // The answer's serverTime, clear: a date may stay clear (the sealed-copy rule), and it lets two
+  // tabs that keep an answer at once keep the newer one without opening the box (keepPlan)
+  serverTime: string;
+  box: Box<KeptPlan>;
+}
+
 // The tables, by entity. The names are the ones the app reads (db.products, db.customers).
 export const TABLE_OF = {
   settings: 'settings',
@@ -373,6 +392,8 @@ export class SyncDatabase extends Dexie {
   posSales!: Table<PosSaleRow, string>;
   // Step 21a: the Overview's last answer (DashboardRow)
   dashboard!: Table<DashboardRow, string>;
+  // Step 24c: the workspace's plan, as last answered (PlanRow)
+  plan!: Table<PlanRow, string>;
   // Cost floor: each variant's average cost, keyed by the variant's id. Nothing clear but the key:
   // the cart reads its variants' rows by key (floorsOf), so no index is needed.
   priceFloors!: Table<SealedRow<SyncPriceFloor>, string>;
@@ -473,6 +494,12 @@ export class SyncDatabase extends Dexie {
     this.version(8).stores({
       priceFloors: 'key, gen',
     });
+    // Step 24c: the workspace's plan. No upgrade and no new SYNC_PROTOCOL, like version 7: it is not
+    // a synced table (the pull never writes or sweeps it), and the app fills it the next time it
+    // asks GET /billing/plan online. Until then nothing is kept, and nothing is locked (C12).
+    this.version(9).stores({
+      plan: 'key',
+    });
   }
 
   // Every synced table, to sweep or clear them all. Not `this.tables`, which has `meta` too.
```

`KeptPlan` is what goes into the box: the whole answer, plus `receivedAt`, the device's clock (`Date.now()`) at the
moment the answer arrived. The answer already has `serverTime` (24a), so the two together say how far the device's
clock was from the server's at one moment. That gap is what `planNow()` uses below.

`PlanRow` keeps the key and `serverTime` clear, and everything else sealed. The sealed-copy rule allows dates to stay
clear, and this one has a job: two tabs can keep an answer at the same moment, and `keepPlan()` must keep the newer
one without opening the other box first (see below). The plan's name, its dates and its limits stay in the box: what a
business pays for, and until when, is its own.

Why a new table and not one more key in the Overview's `dashboard` table: the label each box is sealed under is the
table's name and the key (`copy.seal(table, key, …)`), and a table named "dashboard" that holds the plan would mislead
the next reader. A new table costs one Dexie version and nothing else (decision 72).

Version 9 has no `upgrade()` and does not change `SYNC_PROTOCOL`, like version 7 (the Overview): the pull never
writes or sweeps this table, so the server has nothing to send again. A device that opens version 9 just has an empty
`plan` table until the app next asks online. Until then nothing is kept, and C12 says that means nothing is locked: a
device is never locked out because it has no copy.

Signing out, a revoked device, a branch change and a copy made again after the server's key changed all delete the
whole database (`deleteLocalDatabase()` in `apps/app/src/lib/local-session.ts`), so the plan goes with it. Each of
them happens online, and the app keeps the plan again with its next answer. A pull never touches the table: the full
pull's sweep and the push's writes take only the synced tables (`syncTables()`), which this one is not.

### Keeping and reading it

```ts
import type { WorkspacePlan } from '@omnivo/contracts';

import type { LocalCopy } from './copy.js';
import type { KeptPlan } from './database.js';

// Step 24c (decision C12): the workspace's plan, kept on the device so the app still knows offline
// which menu items are locked, what the banner says and whether the workspace is read only. One
// row: the newest answer of GET /billing/plan. Sealed like every row (the sealed-copy rule): what a
// business pays for and until when is its own. Type imports only, like dashboard.ts: the app's
// shell reads it on every page, and must load no Dexie and no schema for it.

const KEY = 'plan';

// receivedAt: the device's clock when the answer arrived. A parameter so the specs can set it; the
// app leaves it out.
export async function keepPlan(
  copy: LocalCopy,
  plan: WorkspacePlan,
  receivedAt: number = Date.now(),
): Promise<void> {
  const kept: KeptPlan = { plan, receivedAt };
  // Sealed before the transaction: Web Crypto is not IndexedDB, and an IndexedDB transaction that
  // waits for anything else commits on its own (Dexie then fails the next read in it)
  const box = await copy.seal('plan', KEY, kept);
  const { db } = copy;
  await db.transaction('rw', db.plan, async () => {
    // Two tabs ask at once (each has its own query cache), and the answers can arrive in either
    // order. The one the server made later wins: an answer from before a payment must never
    // replace the one after it, or the device would show the read-only banner the payment ended
    const row = await db.plan.get(KEY);
    if (row && Date.parse(row.serverTime) > Date.parse(plan.serverTime)) return;
    await db.plan.put({ key: KEY, serverTime: plan.serverTime, box });
  });
}

// null = nothing kept yet (a device that was never online since step 24c), or a row that does not
// open. A row that does not open was changed on the disk (crypto.ts): the next answer online
// replaces it, and until then the app acts as if nothing was kept, so nothing is locked (C12).
export async function keptPlan(copy: LocalCopy): Promise<KeptPlan | null> {
  const row = await copy.db.plan.get(KEY);
  if (!row) return null;
  try {
    return await copy.open('plan', KEY, row.box);
  } catch {
    return null;
  }
}

// The server's time now, as well as the device can tell it: the device's clock, moved by how far
// it was from the server's when the answer arrived. A device whose clock is a day slow then still
// turns read only on the right day offline, and one whose clock is a day fast does not turn read
// only a day early. The answer's trip over the network makes it a few seconds late at most, which
// no banner counts in.
//
// Never earlier than the answer's own serverTime: a clock set back after the answer (by hand, to
// win more days offline) can't bring back a status the server had already left. The API refuses
// the work anyway once the device pushes it; this keeps the screens honest until then.
export function planNow(kept: KeptPlan, deviceNow: number = Date.now()): Date {
  const serverTime = Date.parse(kept.plan.serverTime);
  return new Date(Math.max(deviceNow + (serverTime - kept.receivedAt), serverTime));
}
```

The file has type imports only, like `dashboard.ts`. The shell calls `keptPlan()` on every page, and the shell is in
the first page load. A runtime import of Dexie or of a zod schema here would pull them into that load. `copy.db.plan`
and `db.transaction()` are methods of the database object the caller passes in, so they need no import.

`keepPlan()` seals the box **before** it opens the transaction. Sealing uses Web Crypto, and an IndexedDB transaction
that waits for anything that is not IndexedDB commits by itself; the next read in it then fails. Every sealed write in
the package does it in this order (`sealLegacy()` in `sealed.ts` is the longer example).

Inside the transaction it reads the row that is there and keeps it when the server made it later. Each tab has its
own query cache, so two tabs ask at once after a payment, and the answers can arrive in either order. If the answer
from before the payment won, the device would go on showing the read-only banner that the payment had just ended,
until the next ask 5 minutes later, or forever while offline (decision 73). An equal `serverTime` replaces the row:
it is the same answer.

`keptPlan()` is `keptDashboard()` with another table: `null` when nothing is kept, and `null` when the box does not
open. A box that does not open was changed on the disk (AES-GCM checks every byte). Throwing would break the shell on
every page; treating it as "nothing kept" opens everything until the next answer online writes a good row.

`planNow()` answers "what time is it on the server now?" without asking it. It moves the device's clock by the gap
it had from the server's when the answer arrived:

```ts
// the gap, in milliseconds: positive when the device's clock is slow
const gap = serverTime - receivedAt;
// the server's time now, as well as the device can tell it
const now = deviceNow + gap;
```

So a device whose clock is a day slow still turns read only on the right day while offline, and one whose clock is a
day fast does not turn read only a day early. The planNotice() comment in part 1 already said the banner must never
use the device's clock alone; this is where that corrected time comes from. The network trip makes the result a few
seconds late at most, which no rule here counts in (they count days).

What it can't see is a clock changed after the answer. Moved forward, the banner just comes early; the next answer
online puts it right. Moved back, it could bring back days the server had already ended. So the result is never
earlier than the answer's own `serverTime`: whatever the clock says, the device never goes back to a status the
server had already left (decision 74). This only keeps the screens honest. The real stop is the API, which refuses the
work with `423 workspace_read_only` when the device pushes it (except the POS, which is never refused, 24a).

The app then works the status and the banner out with part 1's rules, which take the time as a parameter:

```ts
// in the app (24c.4): the kept answer, offline
const kept = await keptPlan(copy);
if (kept !== null) {
  const now = planNow(kept);
  const status = subscriptionStatus(kept.plan, now);
  const notice = planNotice(kept.plan, now);
}
```

### The exports

```diff
@@ -1,12 +1,12 @@
 // Two kinds of module. The pages of the app import the reads (queries, records, state, problems),
 // the outbox's saves (outbox, overlay, prices; step 18b), the key's code (crypto, keys; step 19b),
 // the POS's register and sale (pos; step 20a), its shift and carts (shift, carts; step 20b), its
-// returns (returns; step 20c), the Overview's kept answer (dashboard; step 21a) and the types: none
-// of them loads Dexie at run time, so a page that searches customers or a form that saves offline
-// stays small. The code that opens the database and syncs (database,
-// copy, apply, push, engine, live, device) brings Dexie, and the app loads it once, lazily, after
-// sign-in. `sideEffects: false` in package.json lets the bundler leave out the modules a chunk
-// does not use.
+// returns (returns; step 20c), the Overview's kept answer (dashboard; step 21a), the workspace's
+// kept plan (plan; step 24c) and the types: none of them loads Dexie at run time, so a page that
+// searches customers or a form that saves offline stays small. The code that opens the database
+// and syncs (database, copy, apply, push, engine, live, device) brings Dexie, and the app loads it
+// once, lazily, after sign-in. `sideEffects: false` in package.json lets the bundler leave out the
+// modules a chunk does not use.
 export { applyPage, type SealedChanges, sealChanges, writeSealed } from './apply.js';
 export {
   dropCart,
@@ -34,12 +34,14 @@ export {
   type DeviceShift,
   type HeldCart,
   type KeptDashboard,
+  type KeptPlan,
   type MirroredTable,
   type NoticeRow,
   type OutboxBody,
   type OutboxEntry,
   type OutboxRow,
   type OutboxStatus,
+  type PlanRow,
   type PosSaleRow,
   type PriceListItemRow,
   type ProductRow,
@@ -112,6 +114,7 @@ export {
   stockOf,
   waitingAtCounter,
 } from './pos.js';
+export { keepPlan, keptPlan, planNow } from './plan.js';
 export { lookUpPrices, productsOfVariants } from './prices.js';
 export {
   dropOldSales,
```

The two types and the three functions go out through the index, with the other modules the pages import. The comment
at the top lists which modules load no Dexie at run time; `plan` joins that list.

### Tests

```ts
import 'fake-indexeddb/auto';

import { subscriptionStatus, type WorkspacePlan } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { keepPlan, keptPlan, planNow } from './plan.js';
import { newCopy } from './test-fixtures.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// A trial that ends on 10 Dec 2026 at 18:00 UTC (midnight in Dhaka), with its 7 grace days after
const ENDS = '2026-12-10T18:00:00.000Z';
const GRACE = '2026-12-17T18:00:00.000Z';

function answer(serverTime: string, fields: Partial<WorkspacePlan> = {}): WorkspacePlan {
  return {
    status: 'trialing',
    periodKind: 'trial',
    plan: null,
    interval: null,
    accessEndsAt: ENDS,
    graceEndsAt: GRACE,
    chosenPlanCode: 'growth',
    entitlements: { features: [], limits: {} },
    nextPeriod: null,
    serverTime,
    ...fields,
  };
}

const PAID: Partial<WorkspacePlan> = {
  status: 'active',
  periodKind: 'paid',
  plan: { code: 'growth', name: { en: 'Growth', bn: 'গ্রোথ' } },
  interval: 'month',
  accessEndsAt: '2027-01-10T18:00:00.000Z',
  graceEndsAt: '2027-01-17T18:00:00.000Z',
};

describe('the kept plan (step 24c)', () => {
  it('has nothing before the app ever asked online', async () => {
    expect(await keptPlan(await newCopy())).toBeNull();
  });

  it('keeps the newest answer, sealed, with the time it arrived', async () => {
    const copy = await newCopy();
    const arrived = Date.parse('2026-12-02T10:00:03.000Z');
    await keepPlan(copy, answer('2026-12-02T09:00:00.000Z'), arrived - HOUR);
    await keepPlan(copy, answer('2026-12-02T10:00:00.000Z', PAID), arrived);

    expect(await keptPlan(copy)).toEqual({
      plan: answer('2026-12-02T10:00:00.000Z', PAID),
      receivedAt: arrived,
    });
    // One row; the key and the answer's time are clear, the plan is in the box
    const rows = await copy.db.plan.toArray();
    expect(rows.map((row) => Object.keys(row).sort())).toEqual([['box', 'key', 'serverTime']]);
    const clear = new TextDecoder().decode(rows[0]?.box);
    expect(clear).not.toContain('growth');
    expect(clear).not.toContain('2027-01-10');
  });

  it('keeps the newer answer when an older one arrives after it', async () => {
    // Two tabs asked at once: the answer after the payment arrived first
    const copy = await newCopy();
    await keepPlan(copy, answer('2026-12-02T10:00:05.000Z', PAID), 2);
    await keepPlan(copy, answer('2026-12-02T10:00:01.000Z'), 3);

    expect((await keptPlan(copy))?.plan.periodKind).toBe('paid');
  });

  it('treats a row changed on the disk as nothing kept', async () => {
    const copy = await newCopy();
    await keepPlan(copy, answer('2026-12-02T10:00:00.000Z'));
    const row = await copy.db.plan.get('plan');
    if (!row) throw new Error('No row');
    // One byte of the sealed body changed: AES-GCM's check fails, so the box does not open
    const changed = row.box.slice();
    changed[changed.length - 1] = (changed[changed.length - 1] ?? 0) ^ 1;
    await copy.db.plan.put({ ...row, box: changed });

    expect(await keptPlan(copy)).toBeNull();
  });
});

describe('planNow (step 24c)', () => {
  const serverTime = '2026-12-09T18:00:00.000Z';
  const server = Date.parse(serverTime);

  it('moves the device clock by how far it was from the server', () => {
    // The device's clock is a day slow: it said 8 Dec when the server said 9 Dec
    const kept = { plan: answer(serverTime), receivedAt: server - DAY };
    // A day and a half later: the device says 10 Dec, 06:00, the server's time is 11 Dec, 06:00
    const device = server - DAY + 36 * HOUR;
    const now = planNow(kept, device);

    expect(now.toISOString()).toBe('2026-12-11T06:00:00.000Z');
    // So the trial has ended offline, as it has on the server, though the device's own clock is
    // still inside it
    expect(subscriptionStatus(kept.plan, now)).toBe('past_due');
    expect(subscriptionStatus(kept.plan, new Date(device))).toBe('trialing');
  });

  it('does not end the days early on a device whose clock is fast', () => {
    const kept = { plan: answer(serverTime), receivedAt: server + DAY };
    // The device says 11 Dec; the server's time is 10 Dec, 17:00, an hour before the trial ends
    const now = planNow(kept, server + DAY + 23 * HOUR);

    expect(subscriptionStatus(kept.plan, now)).toBe('trialing');
  });

  it('never goes back before the answer, when the clock is set back after it', () => {
    const kept = { plan: answer('2026-12-18T00:00:00.000Z'), receivedAt: server + 8 * DAY };
    // The clock set back nine days, to win the grace days back
    const now = planNow(kept, server - DAY);

    expect(now.toISOString()).toBe('2026-12-18T00:00:00.000Z');
    expect(subscriptionStatus(kept.plan, now)).toBe('read_only');
  });
});
```

The tests use `fake-indexeddb` and a real sealed copy (`newCopy()`), like the Overview's.

- "keeps the newest answer, sealed" checks the row's clear fields by their names (`box`, `key`, `serverTime`, nothing
  more) and that the plan's code and its end date are not readable in the box's bytes. A field added to `PlanRow`
  later fails it, so nobody leaves a name or an amount clear by accident.
- "keeps the newer answer when an older one arrives after it" is the two-tab race, in the order that matters: the
  answer after the payment first, the older one second.
- "treats a row changed on the disk as nothing kept" flips one bit of the box.
- The three `planNow` tests each set the device's clock wrong in one way (a day slow, a day fast, set back after the
  answer) and check the status with the real `subscriptionStatus()`, at times chosen around the trial's end. The
  first one also checks that the device's own clock would have said `trialing`: without the correction, that test
  shows the bug it guards against.

### Checks for this part

- `pnpm --filter @omnivo/sync typecheck`, `pnpm exec eslint packages/sync/src` and
  `pnpm exec prettier --check packages/sync/src`.
- `cd packages/sync && npx vitest run`: 126 tests (7 new). The database's own tests still pass with version 9.
- `pnpm --filter @omnivo/sync build`, then `pnpm --filter @omnivo/app typecheck`: the app compiles against the new
  exports (nothing calls them yet).
- Break it on purpose: remove the `serverTime` check in `keepPlan()`; "keeps the newer answer…" fails. Then return
  `deviceNow + (serverTime - kept.receivedAt)` without `Math.max`; "never goes back before the answer…" fails. Put
  both back.

<!-- PART 24c.3 -->

## Part 3: The banner, the lock and the words

The screens of part 4 need three things from the shared packages: a new App UI component for the plan banner (C7), a
place for it in the app shell, a lock on a menu link (C9), and every word the billing screens say, in English and in
Bangla. Nothing here calls the API or reads the plan yet: that is part 4. This part only adds pieces that nothing
uses, so it cannot break a screen.

### The plan banner

```tsx
import { Alert02Icon, Clock01Icon, HourglassIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn.js';

// Step 24c (decision C7): one full-width line over every page, only when someone has something to
// do about the plan. brand while the days run out, warn when they are nearly gone or have ended,
// crit once the workspace is read only. Icon plus words, never colour alone. It has no close
// button: it goes away when the plan is paid, not when it is waved off.
export type PlanBannerTone = 'brand' | 'warn' | 'crit';

const TONES = {
  brand: 'border-brand-line bg-brand-soft text-brand',
  warn: 'border-warn/30 bg-warn-bg text-warn',
  crit: 'border-crit/30 bg-crit-bg text-crit',
} satisfies Record<PlanBannerTone, string>;

const ICONS = {
  brand: Clock01Icon,
  warn: HourglassIcon,
  crit: Alert02Icon,
} satisfies Record<PlanBannerTone, IconSvgElement>;

export function PlanBanner({
  tone,
  label,
  icon,
  action,
  children,
}: {
  tone: PlanBannerTone;
  // The region's name for a screen reader ("Plan"), so the line can be found as a landmark
  label: string;
  icon?: IconSvgElement | undefined;
  // A text link ("Choose a plan"). It takes the banner's own colour, not brand: a brand link on
  // the warn or crit fill would be a second accent
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    // px-4 / px-8: the page's own gutters, so the words start where the page title starts.
    // print:hidden: a printed invoice never carries the workspace's plan
    <section
      aria-label={label}
      className={cn(
        'flex flex-wrap items-start gap-x-2 gap-y-1 border-b px-4 py-2.5 text-body-sm min-[860px]:px-8 print:hidden',
        TONES[tone],
      )}
    >
      <HugeiconsIcon
        icon={icon ?? ICONS[tone]}
        size={17}
        strokeWidth={1.5}
        className="mt-px shrink-0"
      />
      {/* basis-60: on a phone the link wraps under the words instead of squeezing them */}
      <p className="min-w-0 flex-1 basis-60">{children}</p>
      {action && (
        <span className="shrink-0 font-medium [&_a]:underline-offset-[3px] [&_a:hover]:underline">
          {action}
        </span>
      )}
    </section>
  );
}
```

- **Three tones, not five.** The banner has only `brand`, `warn` and `crit`. `good` would mean "nothing to do", and
  then there is no banner at all (C7). Neutral would be a line nobody acts on. `satisfies Record<PlanBannerTone, …>`
  makes a fourth tone a type error until it has its colours and its icon.
- **The icon comes with the tone** (`Clock01` while the days run, `Hourglass` when they are nearly gone or gone,
  `Alert02` when read only), so a caller can't show a colour with no picture. `icon` may still replace it.
- **It is a `<section>` with `aria-label`**, a landmark called "Plan". A screen reader can jump to it from anywhere,
  and it is announced as what it is. It is not `role="alert"` or `role="status"`: those read the words out each time
  the page changes, and the banner is on every page.
- **No close button.** The banner says something that is still true after a click (the plan ends on 30 Dec). It goes
  when the plan is paid. C7 agreed this.
- **The action takes the banner's colour.** The design system has one accent. A `brand` link on the `warn` or `crit`
  fill would be a second accent and would fail contrast on `crit-bg`. So the action slot sets only weight 500 and the
  3px underline on hover, and the link inherits the tone's text colour. `[&_a]` styles whatever link the app passes
  (a TanStack `Link` renders an `<a>`), so the app needs no class of its own.
- **`px-4` / `px-8`** are the page's gutters (16px on a phone, 32px from 860px). The words then start exactly where
  the page title below them starts.
- **`basis-60` on the words**, as in `DocumentNotice`: on a phone the link wraps under the sentence instead of
  squeezing it into a narrow column.
- **`print:hidden`**: a printed invoice must never say "your trial ends in 3 days".

### The banner's place in the shell

```diff
@@ -19,6 +20,8 @@ interface AppShellProps {
   nav: ReactNode;
   // শুধু ডেস্কটপে, সাইডবারের তলায়
   sidebarFooter?: ReactNode;
+  // Step 24c: the plan banner (<PlanBanner>), across the top of the content column on every page
+  banner?: ReactNode;
   children: ReactNode;
 }
 
@@ -33,6 +36,7 @@ export function AppShell({
   sidebarHeader,
   nav,
   sidebarFooter,
+  banner,
   children,
 }: AppShellProps) {
   return (
@@ -73,10 +77,17 @@ export function AppShell({
           </div>
         )}
       </aside>
-      {/* min-w-0: grid-এর ভেতরে চওড়া টেবিল কলামটাকে ঠেলে বড় করতে না পারে — পেজ আড়াআড়ি scroll হয় না */}
-      <main className="min-w-0 px-4 py-6 min-[860px]:px-8 min-[860px]:py-8 print:p-0">
-        {children}
-      </main>
+      {/* min-w-0: grid-এর ভেতরে চওড়া টেবিল কলামটাকে ঠেলে বড় করতে না পারে — পেজ আড়াআড়ি scroll হয় না.
+          Step 24c: the column holds the banner and the page. The banner is outside <main>, so it
+          is not part of any page's content, and it spans the column edge to edge (main's padding
+          would inset it). On a phone the column comes after the top bar, so the banner sits
+          between the menu rows and the page title */}
+      <div className="min-w-0">
+        {banner}
+        <main className="min-w-0 px-4 py-6 min-[860px]:px-8 min-[860px]:py-8 print:p-0">
+          {children}
+        </main>
+      </div>
     </div>
   );
 }
```

The shell gets a `banner` slot. The content column used to be `<main>` itself; now it is a `<div>` that holds the
banner and then `<main>` (decision 76):

- **Outside `<main>`.** The banner is not part of the page. A test or a screen reader that looks at `main` finds the
  page alone, and the page's own first heading stays the first thing in `main`.
- **Edge to edge.** `<main>` has the page's padding; inside it, the banner would be a box with gaps around it. Above
  `<main>` it runs from the menu's border to the screen's edge, like a bar.
- **`min-w-0` on both.** The wrapper is now the grid's item, so it needs `min-w-0` for the same reason `<main>` had
  it (a wide table must not push the column wider than the screen). `<main>` keeps it for its own flex children.
- **On a phone** the grid is off and the column comes after the top bar, so the banner sits between the menu's rows
  and the page title. That is still "over the page", and the top bar stays one block.
- The rail and the menu do not move: they are their own sticky columns, and the banner is only in the third one.

### The lock on a menu link

```diff
@@ -1,3 +1,4 @@
+import { SquareLock02Icon } from '@hugeicons/core-free-icons';
 import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
 import type { ComponentProps, ReactNode } from 'react';
 
@@ -131,6 +142,10 @@ interface NavItemProps extends ComponentProps<'a'> {
   count?: number | undefined;
   // CLAUDE.md: কাজ বাকি থাকলে সংখ্যা crit রঙে
   countTone?: 'neutral' | 'crit';
+  // Step 24c (decision C9): the plan does not have this link's feature. The link stays (its pages
+  // still read and finish what was started) with a 14px lock on the right, and these words after
+  // its name for a screen reader ("not in your plan"), so the lock is never a picture alone
+  lockLabel?: string | undefined;
 }
 
 // সাধারণ <a> — app-এ TanStack Router-এর createLink(NavItem) দিয়ে টাইপ-চেকড লিংক বানায়।
@@ -139,6 +154,7 @@ export function NavItem({
   icon,
   count,
   countTone = 'neutral',
+  lockLabel,
   className,
   children,
   ...props
@@ -158,14 +174,33 @@ export function NavItem({
         className="shrink-0 text-ink-3 group-aria-[current=page]:text-brand"
       />
       <span className="truncate">{children}</span>
-      {count !== undefined && (
-        <span
-          className={cn(
-            'ml-auto pl-2 text-caption tabular-nums',
-            countTone === 'crit' ? 'text-crit' : 'text-ink-3',
+      {/* One box on the right for the count and the lock: two ml-auto boxes would share the free
+          space and leave the lock in the middle of the row */}
+      {(count !== undefined || lockLabel !== undefined) && (
+        <span className="ml-auto flex shrink-0 items-center gap-2 pl-2">
+          {count !== undefined && (
+            <span
+              className={cn(
+                'text-caption tabular-nums',
+                countTone === 'crit' ? 'text-crit' : 'text-ink-3',
+              )}
+            >
+              {count}
+            </span>
+          )}
+          {lockLabel !== undefined && (
+            <>
+              <HugeiconsIcon
+                icon={SquareLock02Icon}
+                size={14}
+                strokeWidth={1.5}
+                aria-hidden="true"
+                className="text-ink-3 group-aria-[current=page]:text-brand"
+              />
+              {/* The comma makes a screen reader pause: "Purchase orders, not in your plan" */}
+              <span className="sr-only">, {lockLabel}</span>
+            </>
           )}
-        >
-          {count}
         </span>
       )}
     </a>
```

`NavItem` gets `lockLabel` (C9); the first hunk is the icon's import. When it is set, a 14px `SquareLock02` icon sits on the right of the link, and the
words go after the name for a screen reader only:

- **One box on the right** for the count and the lock. Before, the count had `ml-auto` itself. With two boxes that
  both had `ml-auto`, the free space would be split between them, and the lock would float in the middle of the row.
  Now one `ml-auto` box holds both, the count first and the lock last.
- **The lock is `aria-hidden`; the words are `sr-only`.** The icon alone would be a picture with no meaning for a
  screen reader. The link is read as "Purchase orders, not in your plan": the comma inside the `sr-only` span makes the
  reader pause, so the two parts don't run together. Part 5's tests find the link by that whole name.
- **It is a string, not a boolean.** The ui package has no words of its own (the app owns `t()`), so the app passes
  `t('shell.notInPlan')`. A boolean would need a fixed English text inside the ui package.
- **The lock turns `brand` on the active link**, like the link's icon: a locked page can still be open (C9: it reads
  and finishes what was started), and a grey icon on the `brand-soft` row would look disabled.
- The rail's items get no lock. A module is a group of links; only some of them may be locked (Buy keeps Goods
  receipts, Bills and Supplier payments when Purchase is off).

```diff
@@ -60,6 +60,7 @@ export { Logo } from './components/logo.js';
 export { MoneyInput } from './components/money-input.js';
 export { PageHeader, SectionHeader } from './components/page-header.js';
 export { Pill, type PillTone } from './components/pill.js';
+export { PlanBanner, type PlanBannerTone } from './components/plan-banner.js';
 export { Popover, PopoverContent, PopoverTrigger } from './components/popover.js';
 export { PrintBlock, PrintSheet, type PrintMeta } from './components/print-sheet.js';
 export { SegmentedControl } from './components/segmented-control.js';
```

The component and its tone type go out of the package's index, in the alphabetical order of the file.

### The words

```diff
@@ -68,6 +68,8 @@ export const en = {
     // it with, so its item opens the PIN dialog instead
     lockNow: 'Lock now',
     setPinToLock: 'Set a PIN to lock',
+    // Step 24c (decision C9): said after a locked menu link's name, "Purchase orders, not in your plan"
+    notInPlan: 'not in your plan',
   },
   nav: {
     // The eight modules of the rail. Short words: they sit under a 20px icon in 72px
@@ -116,6 +118,8 @@ export const en = {
     devices: 'Devices',
     auditLog: 'Audit log',
     team: 'Team',
+    // Step 24c (decision C1): core.billing.manage only
+    billing: 'Plan and billing',
     roles: 'Roles',
     approvalRules: 'Approval levels',
     accounting: 'Accounting',
@@ -818,6 +822,9 @@ export const en = {
       "This device last synced more than {{days}} days ago, so it can't save new work offline. Changes already waiting are sent once the connection is back.",
     blockedFormNotice:
       "This device last synced more than {{days}} days ago, so it can't save new work offline. Connect to the internet to save this.",
+    // Step 24c (decision C11): the plan the device keeps says read only, so device mode saves nothing
+    readOnlyFormNotice:
+      "This workspace is read only, so this device can't save new work. A workspace owner can pay on Plan and billing to open it again.",
     // Step 19a: the app opened offline with the person it remembered (decision 2). The Sync page
     // says so under its "Last synced" line
     openedOffline:
@@ -6987,6 +6994,9 @@ export const en = {
     ownerSubmitted: 'An Owner submitted it, so it was approved at once.',
     // A bill and a payment: the last approval posts them (decision 7)
     noLevelsPosted: 'No level applied, so it was posted when it was submitted.',
+    // Step 24c (decision C14): the plan has no approvals, so a draft lists no levels
+    planOff: 'Your plan has no approvals, so submitting approves it at once.',
+    planOffPosted: 'Your plan has no approvals, so submitting posts it at once.',
     ownerSubmittedPosted: 'An Owner submitted it, so it was posted at once.',
     notSubmitted:
       'Not submitted yet. Every level its amount reaches approves it, one after another.',
@@ -8300,6 +8310,260 @@ export const en = {
     },
     loadFailed: "Couldn't load the audit log. Refresh the page to try again.",
   },
+  // Step 24c: the app's billing screens. Setup → Workspace → Plan and billing (/billing) and the
+  // plans page (/billing/plans), both for core.billing.manage (decision C1); the banner over every
+  // page (C7), the locked links and pages (C9), the limit lines (C10) and the test payment page (C6)
+  billing: {
+    title: 'Plan and billing',
+    description: 'Your plan, what it gives, how much of it is used, and what you paid',
+    // By the flag's or the limit's short name: the keys themselves have dots ('feature.pos'),
+    // which i18next reads as levels. lib/plan.ts maps each key to its name here
+    features: {
+      purchase: 'Purchase: requisitions, orders and bills',
+      pos: 'Point of sale',
+      approvals: 'Approvals',
+      storefront: 'Online shop',
+      scheduledReports: 'Reports by email on a schedule',
+    },
+    limits: {
+      users: 'Users',
+      branches: 'Branches',
+      posRegisters: 'POS registers',
+      invoicesPerMonth: 'Invoices a month',
+    },
+    intervals: { month: 'By the month', year: 'By the year' },
+    // The status pill: worked out from the dates on every read, never stored (24a decision 6)
+    statuses: {
+      trialing: 'Trial',
+      active: 'Active',
+      past_due: 'Payment due',
+      read_only: 'Read only',
+    },
+    // The "Your plan" card on /billing
+    current: {
+      title: 'Your plan',
+      // The trial has no plan: it gives everything (TRIAL_ENTITLEMENTS)
+      trial: 'Free trial',
+      trialBody: 'Everything is on while the trial runs.',
+      trialEnds: 'The trial ends on {{date}}.',
+      // A trial with a plan already paid: the paid days start when the trial ends (24b B1)
+      paidUntil: 'Paid until {{date}}.',
+      free: 'The Free plan never ends.',
+      ended: 'Ended on {{date}}. It becomes read only on {{readOnlyDate}}.',
+      readOnly: 'Read only since {{date}}. Pay to open it again.',
+      // nextPeriod (decision C8): a paid period waits to start
+      next: 'Then {{plan}}, {{interval}}, from {{date}}. Already paid.',
+      choosePlan: 'Choose a plan',
+      changePlan: 'Change plan',
+      renew: 'Pay for the next period',
+      gives: 'What it has',
+      notIncluded: 'Not in your plan',
+      loadFailed: "Couldn't load your plan. Try again.",
+    },
+    usage: {
+      title: 'Usage',
+      subtitle: 'What your plan allows, and how much of it is used now',
+      // Users are members plus open invitations (24a decision 12)
+      usersHint: 'Members and open invitations',
+      // invoiceMonth from GET /billing/usage, as "December 2026"
+      invoicesHint: 'Posted in {{month}}',
+      // used = how many, limit = the plan's number; both formatted
+      ofLimit: '{{used}} of {{limit}}',
+      noLimit: '{{used}} · no limit',
+      full: 'Full',
+      over: 'Over the limit',
+      overHint: 'Nothing is removed. New ones wait until there is room, or a bigger plan.',
+      loadFailed: "Couldn't load the usage. Try again.",
+    },
+    // The plans page (/billing/plans): the cards come from GET /public/v1/plans (decision C3)
+    plans: {
+      title: 'Choose a plan',
+      description: 'Pay by the month or by the year. You see the whole price before you pay.',
+      back: 'Plan and billing',
+      intervalLabel: 'Pay',
+      perMonth: '{{amount}} a month',
+      perYear: '{{amount}} a year',
+      // The yearly price as a month, to compare with the monthly one
+      yearAsMonth: '{{amount}} a month, paid yearly',
+      currentPlan: 'Your plan',
+      choose: 'Choose {{name}}',
+      chosen: 'Chosen',
+      noYearPrice: 'Only by the month',
+      noMonthPrice: 'Only by the year',
+      // A plan the team sets up with each company (contactSales)
+      talkToUs: 'Talk to us',
+      talkToUsHint: 'This plan is set up with each company. Call or write to the Omnivo team.',
+      // A ৳0 plan is never bought (decision C3)
+      freeHint:
+        'Your workspace moves here by itself when its plan or trial ends and nothing is paid.',
+      emptyTitle: 'No plans on sale yet',
+      emptyBody: 'The Omnivo team has not published its plans. Check again later.',
+      loadFailed: "Couldn't load the plans. Try again.",
+      addons: {
+        title: 'Add-ons',
+        subtitle: 'More of a limit, on top of the plan. They end with the plan’s days.',
+        price: '{{amount}} each a month',
+        priceYear: '{{amount}} each a year',
+        quantity: 'How many: {{name}}',
+        add: 'Add',
+        remove: 'Remove {{name}}',
+        freePlan: 'Add-ons come with a paid plan.',
+      },
+      coupon: {
+        label: 'Coupon',
+        placeholder: 'LAUNCH50',
+        apply: 'Apply',
+        remove: 'Remove the coupon',
+        applied: '{{code}} takes {{amount}} off',
+      },
+      // The price card (POST /billing/quote, 300 ms after the last change: decision C4)
+      quote: {
+        title: 'What you pay',
+        working: 'Working out the price…',
+        failed: "Couldn't work out the price. Try again.",
+        // By the quote's kind (SUBSCRIPTION_CHANGE_KINDS)
+        starts: {
+          start: 'Starts now.',
+          // A first payment in the trial starts when the trial ends (24b B1)
+          startAfterTrial: 'Starts when the trial ends, on {{date}}.',
+          renew: 'Starts when your paid days end, on {{date}}.',
+          upgrade: 'Starts now. The unused days of your plan come off the price.',
+          downgrade: 'Starts when your paid days end, on {{date}}. You keep your plan until then.',
+          addons: 'Starts now and ends with your plan on {{date}}: you pay for the days left only.',
+        },
+        period: '{{start}} – {{end}}',
+        line: '{{name}} × {{quantity}}',
+        prorated: 'For the days left',
+        subtotal: 'Subtotal',
+        coupon: 'Coupon {{code}}',
+        credit: 'Unused days of your plan',
+        total: 'Total',
+        // A total between ৳0.01 and ৳9.99 is charged ৳10 (24b B7)
+        minimumCharge: 'The smallest amount a payment can be is {{amount}}.',
+        pay: 'Pay {{amount}}',
+        // A total of ৳0: the coupon or the credit covers it, so no gateway (24b)
+        payNothing: 'Change the plan',
+        paying: 'Opening the payment page…',
+        gatewayHint: 'You pay on SSLCommerz’s page: card, mobile banking or internet banking.',
+        // 503 billing_payments_off: the page still shows the prices, with no Pay
+        paymentsOffTitle: 'Paying is not open yet',
+        changedTitle: 'The price changed',
+        donePaid: 'Your plan is changed. {{plan}} starts {{date}}.',
+      },
+    },
+    // The payments table on /billing (decision C16)
+    payments: {
+      title: 'Payments',
+      subtitle: 'Each try to pay, newest first. A paid one has its receipt.',
+      columns: {
+        date: 'Date',
+        plan: 'Plan',
+        kind: 'What it did',
+        total: 'Total',
+        status: 'Status',
+        receipt: 'Receipt',
+      },
+      planInterval: '{{plan}} · {{interval}}',
+      kinds: {
+        start: 'New plan',
+        renew: 'Next period',
+        upgrade: 'Bigger plan',
+        downgrade: 'Smaller plan',
+        addons: 'Add-ons',
+      },
+      statuses: {
+        started: 'Waiting for the payment',
+        not_opened: 'Page did not open',
+        paid: 'Paid',
+        failed: 'Failed',
+        cancelled: 'Cancelled',
+        expired: 'Expired',
+      },
+      // A paid payment whose days have not started yet
+      startsOn: 'Starts {{date}}',
+      // A total of ৳0 or a bank transfer: SSLCommerz never saw it
+      methods: {
+        none: 'Nothing to pay',
+        bank_transfer: 'Bank transfer',
+      },
+      // The worker draws the receipt after the payment (24b); the table looks again every 5 seconds
+      preparing: 'Preparing the receipt…',
+      download: 'Download {{number}}',
+      emptyTitle: 'No payments yet',
+      emptyBody: 'When you pay for a plan, the payment and its receipt show here.',
+      loadFailed: "Couldn't load the payments. Try again.",
+    },
+    // Back from the gateway: /billing?payment=<id> (decision C5)
+    returned: {
+      paid: 'Paid. Receipt {{number}} was emailed to you and every owner of the workspace.',
+      paidNoReceipt: 'Paid. The receipt is being prepared and is emailed to you and every owner.',
+      checking: 'Checking the payment with SSLCommerz…',
+      stillWaiting:
+        'SSLCommerz has not told us about this payment yet. If money left your account, it shows here as soon as SSLCommerz does.',
+      checkAgain: 'Check again',
+      failed: 'The payment did not go through.',
+      cancelled: 'The payment was cancelled.',
+      expired: 'The payment was not finished in time.',
+      not_opened: 'The payment page did not open.',
+      tryAgain: 'Try again',
+      notFound: 'This payment is not in this workspace.',
+    },
+    // The fake gateway's page (/billing/test-payment, decision C6): no shell, no sign-in
+    testPayment: {
+      title: 'Test payment',
+      notice: 'This is Omnivo’s test page, not SSLCommerz. No money moves.',
+      amount: 'Amount',
+      transaction: 'Transaction',
+      pay: 'Pay {{amount}}',
+      fail: 'Fail the payment',
+      cancel: 'Cancel the payment',
+      invalid:
+        'This test payment link is not complete. Start the payment again on Plan and billing.',
+    },
+    // The banner over every page (planNotice, decision C7). count = whole days left, rounded up
+    banner: {
+      label: 'Plan',
+      trialEnding_one: 'Your free trial ends in {{formatted}} day, on {{date}}.',
+      trialEnding_other: 'Your free trial ends in {{formatted}} days, on {{date}}.',
+      paidEnding_one: 'Your plan ends in {{formatted}} day, on {{date}}.',
+      paidEnding_other: 'Your plan ends in {{formatted}} days, on {{date}}.',
+      pastDue:
+        'Your plan ended on {{date}}. Pay by {{readOnlyDate}} to keep working: after that the workspace is read only.',
+      readOnly:
+        'This workspace is read only since {{date}}. You can read and export, but nothing new can be saved.',
+      choosePlan: 'Choose a plan',
+      pay: 'Pay now',
+      // Without core.billing.manage there is no link (decision C2)
+      askOwner: 'Ask a workspace owner to choose a plan.',
+    },
+    // A feature the plan does not have (decision C9). feature = its name from billing.features
+    locked: {
+      notice:
+        '{{feature}} is not in your plan. What was started here can still be opened and finished.',
+      seePlans: 'See plans',
+      askOwner: 'Ask a workspace owner for a plan that has it.',
+      // A page that only sets the feature up: the locked empty state
+      title: '{{feature}} is not in your plan',
+      body: 'Choose a plan that has it to use this page.',
+      // The POS with no shift open (decision C13)
+      posTitle: 'The point of sale is not in your plan',
+      posBody:
+        'Choose a plan with the point of sale to open a shift. Sales already saved on this device still sync.',
+    },
+    // The early limit lines (decision C10). count = the plan's limit
+    limitLine: {
+      users_one: '{{used}} of {{formatted}} user',
+      users_other: '{{used}} of {{formatted}} users',
+      branches_one: '{{used}} of {{formatted}} branch',
+      branches_other: '{{used}} of {{formatted}} branches',
+      posRegisters_one: '{{used}} of {{formatted}} POS register',
+      posRegisters_other: '{{used}} of {{formatted}} POS registers',
+      // At the limit the button is disabled and the line says why
+      usersFull: 'Full. Remove someone or cancel an invitation to invite another.',
+      branchesFull: 'Full. Archive a branch to add another.',
+      posRegistersFull: 'Full. Archive a register to add another.',
+    },
+  },
   onboarding: {
     title: 'Set up {{company}}',
     stepsLabel: 'Setup steps',
```

One new top-level group, `billing`, holds every word of the billing screens. Four small keys go into the groups
whose screens show them:

- `nav.billing`: the menu link, "Plan and billing", next to Team in the Workspace group.
- `shell.notInPlan`: the lock's words. Lower case, because it follows the link's name and a comma.
- `approvals.planOff` and `approvals.planOffPosted` (C14): the approval card of a draft when the plan has no
  approvals. Two keys, like the existing `noLevels` and `noLevelsPosted`: a bill and a supplier payment are posted by
  their last approval, so for them "submitting approves it" would be wrong.
- `sync.readOnlyFormNotice` (C11): the form's notice in device mode when the kept plan is read only. It sits next to
  `blockedFormNotice`, the 7-day rule's notice, because the form shows one of the two in the same place.

Inside `billing`:

- **`features` and `limits` by short names** (`scheduledReports`, `posRegisters`). The plan's keys have dots
  (`feature.scheduled_reports`), and i18next reads a dot as a level. Part 4 maps each key to its name in one place,
  as the Admin console does. The names are the console's, so the owner and the Omnivo team call a feature the same.
- **`statuses`** follow `SUBSCRIPTION_STATUSES` and **`payments.statuses`** `SUBSCRIPTION_PAYMENT_STATUSES`, key for
  key, so part 4 can write `t(\`billing.payments.statuses.${payment.status}\`)` and a new status is a type error.
  Likewise `payments.kinds` and `plans.quote.starts` follow `SUBSCRIPTION_CHANGE_KINDS`, with one more key,
  `startAfterTrial`, for a first payment made during the trial (24b decision B1: it starts when the trial ends, not
  now).
- **`payments.methods`** has only `none` and `bank_transfer`. A payment through SSLCommerz needs no words: that is
  the normal case. The other two say why a paid row has no gateway behind it.
- **`banner`** counts whole days with `_one` / `_other` (`count` = `daysLeft`, `formatted` = the number in the page's
  digits), like every count in the app. `planNotice()` never says 0 days (it rounds up), so there is no `_zero`.
  The sentence names the date too: "in 3 days" alone changes meaning at midnight, the date does not.
- **`banner.askOwner` and `locked.askOwner`** are for members without `core.billing.manage` (C2). They have no link
  to follow, so the sentence says who can act.
- **`locked.notice`** says the page still opens and finishes what was started. Without that line a member would think
  their open purchase orders were gone.
- **`limitLine`** counts by the plan's limit (`count` = the limit): "4 of 5 users", but "1 of 1 user". The `…Full`
  lines say what frees a place, and each is different: a user's place is freed by removing someone or cancelling an
  invitation (24a: invitations count), a branch's or a register's by archiving one.
- **`testPayment.notice`** says plainly that no money moves. The page is in every build (C6), so someone may find it
  on production; there the API asks SSLCommerz, and a fake payment pays nothing.
- No error text is new. The API's billing errors (`billing_quote_changed`, `billing_payments_off`, the coupon
  problems, `plan_feature_missing`, `workspace_read_only`) got their words in 24a and 24b; the screens show them with
  `errors.*`. Only the titles above two of them are new (`paymentsOffTitle`, `changedTitle`).

```diff
@@ -55,6 +55,7 @@ export const bn: Messages = {
     installed: 'Omnivo ইনস্টল হয়েছে',
     lockNow: 'এখনই লক করুন',
     setPinToLock: 'লক করতে PIN সেট করুন',
+    notInPlan: 'আপনার plan-এ নেই',
   },
   nav: {
     modules: {
@@ -101,6 +102,7 @@ export const bn: Messages = {
     devices: 'ডিভাইস',
     auditLog: 'অডিট লগ',
     team: 'টিম',
+    billing: 'Plan and billing',
     roles: 'রোল',
     approvalRules: 'অনুমোদনের লেভেল',
     accounting: 'হিসাবরক্ষণ',
@@ -724,6 +726,8 @@ export const bn: Messages = {
       'এই ডিভাইস শেষ সিঙ্ক হয়েছে {{days}} দিনেরও আগে, তাই অফলাইনে নতুন কাজ সেভ করা যাবে না। যে পরিবর্তনগুলো অপেক্ষায় আছে, সংযোগ ফিরলে সেগুলো পাঠানো হবে।',
     blockedFormNotice:
       'এই ডিভাইস শেষ সিঙ্ক হয়েছে {{days}} দিনেরও আগে, তাই অফলাইনে নতুন কাজ সেভ করা যাবে না। এটা সেভ করতে ইন্টারনেটে যুক্ত হন।',
+    readOnlyFormNotice:
+      'এই workspace এখন শুধু পড়া যায়, তাই এই ডিভাইসে নতুন কাজ সেভ হবে না। Workspace-এর একজন মালিক Plan and billing থেকে টাকা দিলে আবার খুলবে।',
     openedOffline: 'Omnivo ইন্টারনেট সংযোগ ছাড়া খুলেছে। সংযোগ ফিরলে আপনার সাইন ইন যাচাই করা হবে।',
     copyRemade:
       'PIN ছাড়া এই ডিভাইসের ডেটা খোলা যায়নি, তাই Omnivo সার্ভার থেকে আবার কপি করেছে। যে পরিবর্তনগুলো সিঙ্ক হয়নি সেগুলো হারিয়ে গেছে।',
@@ -6386,6 +6390,8 @@ export const bn: Messages = {
     noLevels: 'কোনো লেভেল লাগেনি, তাই পাঠানোর সাথে সাথে অনুমোদিত।',
     ownerSubmitted: 'একজন Owner পাঠিয়েছেন, তাই সাথে সাথে অনুমোদিত।',
     noLevelsPosted: 'কোনো লেভেল লাগেনি, তাই পাঠানোর সাথে সাথে পোস্ট হয়েছে।',
+    planOff: 'আপনার plan-এ অনুমোদন নেই, তাই পাঠালেই সাথে সাথে অনুমোদিত হয়ে যায়।',
+    planOffPosted: 'আপনার plan-এ অনুমোদন নেই, তাই পাঠালেই সাথে সাথে পোস্ট হয়ে যায়।',
     ownerSubmittedPosted: 'একজন Owner পাঠিয়েছেন, তাই সাথে সাথে পোস্ট হয়েছে।',
     notSubmitted: 'এখনো পাঠানো হয়নি। এর টাকা যতগুলো লেভেলে পৌঁছায়, একটার পর একটা অনুমোদন করবে।',
     waitingForYou: 'ধাপ {{position}} আপনার অপেক্ষায়।',
@@ -7645,6 +7651,226 @@ export const bn: Messages = {
     },
     loadFailed: 'অডিট লগ আনা যায়নি। পেজটা রিফ্রেশ করে আবার চেষ্টা করুন।',
   },
+  billing: {
+    // The page keeps its English name, as errors.plan_feature_missing and workspace_read_only
+    // already call it (decision 75)
+    title: 'Plan and billing',
+    description: 'আপনার plan, এতে কী আছে, কতটা ব্যবহার হয়েছে, আর কী টাকা দিয়েছেন',
+    features: {
+      purchase: 'কেনাকাটা: রিকুইজিশন, অর্ডার আর বিল',
+      pos: 'POS (পয়েন্ট অফ সেল)',
+      approvals: 'অনুমোদন',
+      storefront: 'অনলাইন শপ',
+      scheduledReports: 'নির্দিষ্ট সময়ে ইমেইলে রিপোর্ট',
+    },
+    limits: {
+      users: 'ইউজার',
+      branches: 'ব্রাঞ্চ',
+      posRegisters: 'POS রেজিস্টার',
+      invoicesPerMonth: 'মাসে ইনভয়েস',
+    },
+    intervals: { month: 'মাসিক', year: 'বার্ষিক' },
+    statuses: {
+      trialing: 'ট্রায়াল',
+      active: 'চালু',
+      past_due: 'টাকা বাকি',
+      read_only: 'শুধু পড়া যায়',
+    },
+    current: {
+      title: 'আপনার plan',
+      trial: 'ফ্রি ট্রায়াল',
+      trialBody: 'ট্রায়াল চলার সময় সবকিছু চালু থাকে।',
+      trialEnds: 'ট্রায়াল শেষ হবে {{date}}।',
+      paidUntil: '{{date}} পর্যন্ত টাকা দেওয়া আছে।',
+      free: 'Free plan কখনো শেষ হয় না।',
+      ended: '{{date}} শেষ হয়েছে। {{readOnlyDate}} থেকে শুধু পড়া যাবে।',
+      readOnly: '{{date}} থেকে শুধু পড়া যায়। আবার খুলতে টাকা দিন।',
+      next: 'এরপর {{plan}}, {{interval}}, {{date}} থেকে। টাকা দেওয়া হয়ে গেছে।',
+      choosePlan: 'Plan বেছে নিন',
+      changePlan: 'Plan বদলান',
+      renew: 'পরের মেয়াদের টাকা দিন',
+      gives: 'এতে যা আছে',
+      notIncluded: 'আপনার plan-এ নেই',
+      loadFailed: 'আপনার plan লোড করা যায়নি। আবার চেষ্টা করুন।',
+    },
+    usage: {
+      title: 'ব্যবহার',
+      subtitle: 'আপনার plan কতটা দেয়, আর এখন কতটা ব্যবহার হচ্ছে',
+      usersHint: 'সদস্য আর খোলা আমন্ত্রণ',
+      invoicesHint: '{{month}}-এ পোস্ট হয়েছে',
+      ofLimit: '{{limit}}-এর মধ্যে {{used}}',
+      noLimit: '{{used}} · কোনো সীমা নেই',
+      full: 'ভরে গেছে',
+      over: 'সীমার বেশি',
+      overHint: 'কিছুই মুছে যায় না। জায়গা হলে বা বড় plan নিলে নতুনগুলো যোগ করা যাবে।',
+      loadFailed: 'ব্যবহার লোড করা যায়নি। আবার চেষ্টা করুন।',
+    },
+    plans: {
+      title: 'Plan বেছে নিন',
+      description: 'মাসে বা বছরে টাকা দিন। টাকা দেওয়ার আগে পুরো দাম দেখতে পাবেন।',
+      back: 'Plan and billing',
+      intervalLabel: 'টাকা দিন',
+      perMonth: 'মাসে {{amount}}',
+      perYear: 'বছরে {{amount}}',
+      yearAsMonth: 'মাসে {{amount}}, বছরে একবারে',
+      currentPlan: 'আপনার plan',
+      choose: '{{name}} বেছে নিন',
+      chosen: 'বেছে নেওয়া হয়েছে',
+      noYearPrice: 'শুধু মাসিক',
+      noMonthPrice: 'শুধু বার্ষিক',
+      talkToUs: 'যোগাযোগ করুন',
+      talkToUsHint:
+        'এই plan প্রতিটা কোম্পানির সাথে কথা বলে ঠিক করা হয়। Omnivo টিমকে ফোন বা ইমেইল করুন।',
+      freeHint:
+        'Plan বা ট্রায়াল শেষ হলে আর টাকা দেওয়া না থাকলে আপনার workspace নিজে থেকেই এখানে চলে আসে।',
+      emptyTitle: 'এখনো কোনো plan বিক্রি হচ্ছে না',
+      emptyBody: 'Omnivo টিম এখনো তাদের plan প্রকাশ করেনি। পরে আবার দেখুন।',
+      loadFailed: 'Plan লোড করা যায়নি। আবার চেষ্টা করুন।',
+      addons: {
+        title: 'অ্যাড-অন',
+        subtitle: 'Plan-এর উপরে কোনো সীমা বাড়ানো। Plan-এর মেয়াদের সাথেই শেষ হয়।',
+        price: 'প্রতিটা মাসে {{amount}}',
+        priceYear: 'প্রতিটা বছরে {{amount}}',
+        quantity: 'কয়টা: {{name}}',
+        add: 'যোগ করুন',
+        remove: '{{name}} সরান',
+        freePlan: 'অ্যাড-অন শুধু টাকার plan-এর সাথে নেওয়া যায়।',
+      },
+      coupon: {
+        label: 'কুপন',
+        placeholder: 'LAUNCH50',
+        apply: 'লাগান',
+        remove: 'কুপন সরান',
+        applied: '{{code}}-এ {{amount}} কম',
+      },
+      quote: {
+        title: 'আপনি যা দেবেন',
+        working: 'দাম হিসাব হচ্ছে…',
+        failed: 'দাম হিসাব করা যায়নি। আবার চেষ্টা করুন।',
+        starts: {
+          start: 'এখনই শুরু।',
+          startAfterTrial: 'ট্রায়াল শেষ হলে, {{date}} থেকে শুরু।',
+          renew: 'টাকা দেওয়া মেয়াদ শেষ হলে, {{date}} থেকে শুরু।',
+          upgrade: 'এখনই শুরু। আপনার plan-এর বাকি দিনগুলোর টাকা দাম থেকে বাদ যায়।',
+          downgrade: 'টাকা দেওয়া মেয়াদ শেষ হলে, {{date}} থেকে শুরু। ততদিন আপনার plan-ই থাকে।',
+          addons: 'এখনই শুরু, আর {{date}}-এ আপনার plan-এর সাথে শেষ: শুধু বাকি দিনগুলোর টাকা দেবেন।',
+        },
+        period: '{{start}} – {{end}}',
+        line: '{{name}} × {{quantity}}',
+        prorated: 'বাকি দিনগুলোর জন্য',
+        subtotal: 'সাবটোটাল',
+        coupon: 'কুপন {{code}}',
+        credit: 'আপনার plan-এর বাকি দিন',
+        total: 'মোট',
+        minimumCharge: 'একটা পেমেন্ট কমপক্ষে {{amount}} হয়।',
+        pay: '{{amount}} দিন',
+        payNothing: 'Plan বদলান',
+        paying: 'পেমেন্টের পেজ খুলছে…',
+        gatewayHint: 'টাকা দেবেন SSLCommerz-এর পেজে: কার্ড, মোবাইল ব্যাংকিং বা ইন্টারনেট ব্যাংকিং।',
+        paymentsOffTitle: 'টাকা দেওয়া এখনো চালু হয়নি',
+        changedTitle: 'দাম বদলে গেছে',
+        donePaid: 'আপনার plan বদলেছে। {{plan}} শুরু হবে {{date}}।',
+      },
+    },
+    payments: {
+      title: 'পেমেন্ট',
+      subtitle: 'টাকা দেওয়ার প্রতিটা চেষ্টা, নতুনগুলো আগে। যেটায় টাকা এসেছে তার রসিদ আছে।',
+      columns: {
+        date: 'তারিখ',
+        plan: 'Plan',
+        kind: 'কী হয়েছে',
+        total: 'মোট',
+        status: 'অবস্থা',
+        receipt: 'রসিদ',
+      },
+      planInterval: '{{plan}} · {{interval}}',
+      kinds: {
+        start: 'নতুন plan',
+        renew: 'পরের মেয়াদ',
+        upgrade: 'বড় plan',
+        downgrade: 'ছোট plan',
+        addons: 'অ্যাড-অন',
+      },
+      statuses: {
+        started: 'টাকার অপেক্ষায়',
+        not_opened: 'পেজ খোলেনি',
+        paid: 'টাকা এসেছে',
+        failed: 'হয়নি',
+        cancelled: 'বাতিল',
+        expired: 'মেয়াদ শেষ',
+      },
+      startsOn: '{{date}} থেকে শুরু',
+      methods: {
+        none: 'কিছু দিতে হয়নি',
+        bank_transfer: 'ব্যাংক ট্রান্সফার',
+      },
+      preparing: 'রসিদ তৈরি হচ্ছে…',
+      download: '{{number}} ডাউনলোড',
+      emptyTitle: 'এখনো কোনো পেমেন্ট নেই',
+      emptyBody: 'কোনো plan-এর টাকা দিলে পেমেন্ট আর তার রসিদ এখানে দেখা যাবে।',
+      loadFailed: 'পেমেন্ট লোড করা যায়নি। আবার চেষ্টা করুন।',
+    },
+    returned: {
+      paid: 'টাকা এসেছে। রসিদ {{number}} আপনাকে আর workspace-এর প্রত্যেক মালিককে ইমেইল করা হয়েছে।',
+      paidNoReceipt: 'টাকা এসেছে। রসিদ তৈরি হচ্ছে, আপনাকে আর প্রত্যেক মালিককে ইমেইল করা হবে।',
+      checking: 'SSLCommerz-এর কাছে পেমেন্টটা যাচাই হচ্ছে…',
+      stillWaiting:
+        'SSLCommerz এখনো এই পেমেন্টের খবর দেয়নি। আপনার অ্যাকাউন্ট থেকে টাকা কাটা হলে SSLCommerz জানানোর সাথে সাথে এখানে দেখা যাবে।',
+      checkAgain: 'আবার যাচাই করুন',
+      failed: 'পেমেন্ট হয়নি।',
+      cancelled: 'পেমেন্ট বাতিল করা হয়েছে।',
+      expired: 'পেমেন্ট সময়মতো শেষ হয়নি।',
+      not_opened: 'পেমেন্টের পেজ খোলেনি।',
+      tryAgain: 'আবার চেষ্টা করুন',
+      notFound: 'এই পেমেন্ট এই workspace-এর না।',
+    },
+    testPayment: {
+      title: 'টেস্ট পেমেন্ট',
+      notice: 'এটা Omnivo-র টেস্ট পেজ, SSLCommerz না। কোনো টাকা যায় না।',
+      amount: 'টাকা',
+      transaction: 'ট্রানজ্যাকশন',
+      pay: '{{amount}} দিন',
+      fail: 'পেমেন্ট ব্যর্থ করুন',
+      cancel: 'পেমেন্ট বাতিল করুন',
+      invalid:
+        'এই টেস্ট পেমেন্টের লিংক অসম্পূর্ণ। Plan and billing থেকে আবার টাকা দেওয়া শুরু করুন।',
+    },
+    banner: {
+      label: 'Plan',
+      trialEnding_one: 'আপনার ফ্রি ট্রায়াল {{formatted}} দিন পর, {{date}} শেষ হবে।',
+      trialEnding_other: 'আপনার ফ্রি ট্রায়াল {{formatted}} দিন পর, {{date}} শেষ হবে।',
+      paidEnding_one: 'আপনার plan {{formatted}} দিন পর, {{date}} শেষ হবে।',
+      paidEnding_other: 'আপনার plan {{formatted}} দিন পর, {{date}} শেষ হবে।',
+      pastDue:
+        'আপনার plan {{date}} শেষ হয়েছে। কাজ চালিয়ে যেতে {{readOnlyDate}}-এর আগে টাকা দিন: এরপর workspace শুধু পড়া যাবে।',
+      readOnly:
+        '{{date}} থেকে এই workspace শুধু পড়া যায়। পড়া আর export চলবে, কিন্তু নতুন কিছু সেভ হবে না।',
+      choosePlan: 'Plan বেছে নিন',
+      pay: 'এখনই টাকা দিন',
+      askOwner: 'Workspace-এর একজন মালিককে plan বেছে নিতে বলুন।',
+    },
+    locked: {
+      notice: '{{feature}} আপনার plan-এ নেই। এখানে যা শুরু হয়েছিল তা এখনো খোলা আর শেষ করা যায়।',
+      seePlans: 'Plan দেখুন',
+      askOwner: 'Workspace-এর একজন মালিককে এমন plan নিতে বলুন যাতে এটা আছে।',
+      title: '{{feature}} আপনার plan-এ নেই',
+      body: 'এই পেজ ব্যবহার করতে এমন একটা plan বেছে নিন যাতে এটা আছে।',
+      posTitle: 'POS আপনার plan-এ নেই',
+      posBody:
+        'শিফট খুলতে POS আছে এমন একটা plan বেছে নিন। এই ডিভাইসে সেভ হওয়া বিক্রিগুলো এখনো সিঙ্ক হবে।',
+    },
+    limitLine: {
+      users_one: '{{formatted}} জন ইউজারের মধ্যে {{used}}',
+      users_other: '{{formatted}} জন ইউজারের মধ্যে {{used}}',
+      branches_one: '{{formatted}}টা ব্রাঞ্চের মধ্যে {{used}}',
+      branches_other: '{{formatted}}টা ব্রাঞ্চের মধ্যে {{used}}',
+      posRegisters_one: '{{formatted}}টা POS রেজিস্টারের মধ্যে {{used}}',
+      posRegisters_other: '{{formatted}}টা POS রেজিস্টারের মধ্যে {{used}}',
+      usersFull: 'ভরে গেছে। আরেকজনকে আমন্ত্রণ জানাতে কাউকে সরান বা একটা আমন্ত্রণ বাতিল করুন।',
+      branchesFull: 'ভরে গেছে। আরেকটা যোগ করতে একটা ব্রাঞ্চ আর্কাইভ করুন।',
+      posRegistersFull: 'ভরে গেছে। আরেকটা যোগ করতে একটা রেজিস্টার আর্কাইভ করুন।',
+    },
+  },
   onboarding: {
     title: '{{company}} সেটআপ করুন',
     stepsLabel: 'সেটআপের ধাপ',
```

The same keys in Bangla. `plan`, `workspace`, `POS` and `SSLCommerz` stay in English, as CLAUDE.md asks for common
office terms. The page's title stays "Plan and billing" in Bangla too (decision 75): the Bangla error texts of 24a
already send the owner to "Plan and billing", and the menu must say the same words the errors point to. Bangla has
one plural form, but i18next still looks for `_one` and `_other`, so both are there with the same text. The type
check fails if a key is missing (`bn.ts` is typed by `en.ts`).

### The kitchen sink

```diff
@@ -6,6 +6,7 @@ import {
   Medicine02Icon,
   PauseCircleIcon,
   PlusSignIcon,
+  ShoppingCart01Icon,
   ScissorIcon,
   Settings01Icon,
   TShirtIcon,
@@ -29,10 +30,12 @@ import {
   FormField,
   IconButton,
   MoneyInput,
+  NavItem,
   PageHeader,
   parseIsoDate,
   Pill,
   type PillTone,
+  PlanBanner,
   SectionHeader,
   SegmentedControl,
   SelectableCardGroup,
@@ -471,6 +474,35 @@ export function KitchenSinkPage() {
         />
       </Card>
 
+      <Card>
+        <CardHeader
+          title="Plan banner and locked link"
+          subtitle="Step 24c: brand while the days run out, warn when nearly gone, crit when read only"
+        />
+        {/* overflow-hidden: the banner is edge to edge in the shell, so here it meets the card's
+            round corners */}
+        <div className="grid gap-px overflow-hidden">
+          <PlanBanner tone="brand" label="Plan" action={<a href="#plans">Choose a plan</a>}>
+            Your free trial ends in 6 days, on 30 Dec 2026.
+          </PlanBanner>
+          <PlanBanner tone="warn" label="Plan" action={<a href="#plans">Pay now</a>}>
+            Your plan ended on 30 Dec 2026. Pay by 6 Jan 2027 to keep working: after that the
+            workspace is read only.
+          </PlanBanner>
+          <PlanBanner tone="crit" label="Plan">
+            This workspace is read only since 6 Jan 2027. Ask a workspace owner to choose a plan.
+          </PlanBanner>
+        </div>
+        <div className="grid max-w-61 gap-px p-5">
+          <NavItem href="#purchase-orders" icon={ShoppingCart01Icon} lockLabel="not in your plan">
+            Purchase orders
+          </NavItem>
+          <NavItem href="#approvals" icon={Clock01Icon} count={3} countTone="crit">
+            Approvals
+          </NavItem>
+        </div>
+      </Card>
+
       <section className="grid gap-3">
         <SectionHeader
           title="Tree list"
```

The dev-only page shows the three tones and a locked link next to a link with a count, so the lock and the count can
be checked side by side in both themes and both languages. Its words stay English (it is dev only). `max-w-61` is
244px, the module menu's width, so the links look as they do in the menu.

### Checks for this part

- `pnpm --filter @omnivo/i18n typecheck` and `pnpm --filter @omnivo/ui typecheck`.
- `cd packages/i18n && npx vitest run`: 21 tests (the locale checks: every key in both languages, the same
  `{{placeholders}}`).
- `pnpm --filter @omnivo/ui --filter @omnivo/i18n build`, then `pnpm --filter @omnivo/app typecheck`.
- `pnpm exec eslint packages/ui/src packages/i18n/src apps/app/src/routes/kitchen-sink.tsx` and
  `pnpm exec prettier --check` on the same paths.
- `cd apps/app && npx vite build && pnpm test:bundle-size`: the first load is **259.5 of 260 KB**. All the English
  words load with the first page, and these 264 lines cost about 2.3 KB.
- Break it on purpose: delete `posRegistersFull` from `bn.ts`; `pnpm --filter @omnivo/i18n typecheck` fails with
  "Property 'posRegistersFull' is missing". Put it back.

<!-- PART 24c.4 -->

## Part 4: The app's screens

This part puts the pieces of parts 1–3 on the screen. The shell asks `GET /billing/plan`, keeps the answer in the
device's copy, shows the banner and the menu's locks. Two new pages show the plan and take the payment, and a third
stands in for SSLCommerz in development. Then each screen whose work the plan can close says so: the pages that
start purchases, shop setup and scheduled reports, the approval levels, the POS, the limits on Team, Branches and
POS registers, and the forms that save on the device.

Every rule below follows one principle from 24a: **the API is the real guard**. The app only says early what the
API would refuse, so a person is never surprised by an error after filling a form. When the app knows nothing
about the plan (no answer yet, nothing kept on the device), it locks nothing (C12).

### The plan's rules, without a query

```ts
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
```

This file holds every rule the screens use, as plain functions with no hook and no query (decision 78):

- **`FEATURE_WORDS` and `LIMIT_WORDS`** map a plan key to its short name in `billing.features` and
  `billing.limits` (part 3 explains why the words are under short names). `satisfies Record<PlanFlagKey, keyof
  Messages[…]>` makes two mistakes type errors: a new flag in `PLAN_FLAG_KEYS` with no entry here, and an entry
  whose short name has no words in `en.ts`.
- **`PlanView`** is what every screen decides with: the answer and `now`, the server's time as well as the device
  can tell it (`planNow()`, part 2). No screen reads the answer's own `status` field. An answer kept since
  yesterday says what was true yesterday; the dates and `now` say what is true now (decision 79).
- **`planViewOf()`** picks the fresher of two answers: the one this tab asked, and the one in the device's copy.
  They differ after a payment made in another tab: that tab keeps its newer answer in the copy, and this tab's
  answer in memory is still the old one. "Fresher" is the later `serverTime`, the same rule `keepPlan()` uses, so
  the two places can never disagree about which answer wins. `null` means nothing is known.
- **`featureOn()`** answers `true` when nothing is known. A device that was never online since step 24c, or whose
  copy was just made, must not lock its own menus (C12). The API still refuses what the plan does not have.
- **`limitIn()`** has three answers: `undefined` (nothing known: the page shows no limit line), `null` (no limit)
  and a number. `limitOf()` from part 1 already turns a limit the plan does not name into 0.
- **`bannerOf()`** turns `planNotice()` (part 1) into what the banner shows. It is a `switch` over the notice's
  `kind` with no `default`, so a fourth kind of notice in the contracts is a type error here (the function would
  return `undefined` for it). The tones follow C7: `brand` while the days run, `warn` from 3 days and once they
  ended, `crit` once read only. The link says "Choose a plan" in the trial (there is no plan yet) and "Pay now"
  otherwise.
- **`planDay()`** gives the day an instant falls on in the workspace's time zone. The trial ends at the minute the
  workspace was made, 14 days later; at 20:00 UTC that is already the next day in Dhaka. `format.date()` formats in
  the browser's own zone, so the function builds that day at the browser's local midnight, and the same day comes
  out wherever the browser is.
- **`moneyDecimals()`** shows paisa only when there are some, like the shop's prices: ৳1,500, but ৳733.87 for the
  days left of a month. It looks at the first two places only, because a payment is in paisa (the answer keeps
  four decimals).

### The answer, and the copy the device keeps

```ts
import { type PlanFlagKey, type PlanLimitKey, routes } from '@omnivo/contracts';
import { keepPlan, keptPlan } from '@omnivo/sync';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { call } from './api';
import { useLocalCopy, useLocalQuery } from './local-data';
import { featureOn, limitIn, type PlanView, planViewOf, statusIn } from './plan-rules';
import { useOnline } from './use-online';
import { useTenantId } from './workspace';

// Step 24c: the workspace's plan as every screen reads it: the menu's locks (C9), the banner
// (C7), the limit lines (C10), the POS (C13), the approval card (C14) and the device-mode forms
// (C11). One answer from GET /billing/plan, kept in the device's sealed copy (C12), and read here.

// ---------------------------------------------------------------------------------------------
// The answer

// The API keeps its own copy of the plan in Redis for 5 minutes (EntitlementService). Asking more
// often would only get the same answer; asking less often would let a page left open miss the day
// the trial ends. A payment refreshes it at once (the billing page invalidates ['billing', tenant]),
// so this is the slow path
export const PLAN_STALE_MS = 5 * 60 * 1000;

export function planQuery(tenantId: string) {
  return queryOptions({
    // Under ['billing', tenant], so a payment refreshes the plan, the usage and the payments with
    // one invalidate
    queryKey: ['billing', tenantId, 'plan'],
    queryFn: () => call(routes.billing.plan),
    staleTime: PLAN_STALE_MS,
    // Asked again while the tab is open, so the banner turns over without a reload. TanStack does
    // not poll a hidden tab
    refetchInterval: PLAN_STALE_MS,
  });
}

export function usePlanView(): PlanView | null {
  const tenantId = useTenantId();
  const online = useOnline();
  const copy = useLocalCopy();
  const live = useQuery({ ...planQuery(tenantId), enabled: online && tenantId !== '' });
  // undefined while the copy is read, null when it keeps nothing
  const kept = useLocalQuery(copy ? keptPlan : null);
  return planViewOf(
    // dataUpdatedAt: the device's clock when this answer arrived, the receivedAt keepPlan keeps
    live.data ? { plan: live.data, receivedAt: live.dataUpdatedAt } : null,
    kept ?? null,
  );
}

// Called once, by the AppFrame (around the shell and the POS screen): each new answer goes into the
// sealed copy, so the next offline opening still knows the plan. A write that fails (the storage
// is full) leaves the older copy; the Sync page's storage card says what is wrong.
export function useKeepPlan(): void {
  const tenantId = useTenantId();
  const online = useOnline();
  const copy = useLocalCopy();
  const live = useQuery({ ...planQuery(tenantId), enabled: online && tenantId !== '' });
  const { data, dataUpdatedAt } = live;
  useEffect(() => {
    if (!copy || !data) return;
    keepPlan(copy, data, dataUpdatedAt).catch(() => undefined);
  }, [copy, data, dataUpdatedAt]);
}

export function usePlanFeature(key: PlanFlagKey): boolean {
  return featureOn(usePlanView(), key);
}

export function usePlanLimit(key: PlanLimitKey): number | null | undefined {
  return limitIn(usePlanView(), key);
}

// C11: a form in device mode with the kept plan read only saves nothing, like the 7-day rule. The
// API would refuse the push anyway (423), and the change would wait on the device for nothing
export function usePlanReadOnly(): boolean {
  return statusIn(usePlanView()) === 'read_only';
}
```

- **`planQuery()`** keys the answer under `['billing', tenant, 'plan']`. The usage, the payments and one payment
  live under the same `['billing', tenant]` prefix, so after a payment one `invalidateQueries` refreshes all of
  them, the banner included.
- **`staleTime` and `refetchInterval` are 5 minutes**, the life of the API's own cached copy (24a). Asking more
  often would only get the same answer; asking less often would let a page left open miss the minute the trial
  ends. TanStack does not poll a hidden tab, so a tab in the background costs nothing.
- **`usePlanView()`** reads both places and lets `planViewOf()` choose. `live.dataUpdatedAt` is the device's
  clock when the answer arrived, which is exactly the `receivedAt` the copy keeps, so an answer in memory and a
  kept one are corrected the same way.
- **`useKeepPlan()`** writes each new answer into the sealed copy. It runs in one place only, the AppFrame (below):
  if every component that reads the plan also wrote it, one answer would be sealed and written many times.
  A failed write (the storage is full) is ignored: the older copy stays, and the Sync page's storage card already
  says what is wrong.
- **`usePlanReadOnly()`** is for the device-mode forms (C11).

```ts
import type { PlanFlagKey } from '@omnivo/contracts';
import { keptPlan } from '@omnivo/sync';

import { useLocalCopy, useLocalQuery } from './local-data';
import { featureOn, planViewOf } from './plan-rules';

// Step 24c (decision C13): the POS screen's plan check, from the device's sealed copy alone. The
// POS reads everything from the device and never loads TanStack Query; asking GET /billing/plan here
// would add the query code (about 7 KB) to every POS chunk. It needs no answer of its own: the
// AppFrame around it keeps each answer in the copy (useKeepPlan), so online the copy is as fresh
// as the shell's, and offline it is all there is anyway. Nothing kept = on (C12).
export function useDevicePlanFeature(key: PlanFlagKey): boolean {
  const copy = useLocalCopy();
  const kept = useLocalQuery(copy ? keptPlan : null);
  return featureOn(planViewOf(null, kept ?? null), key);
}
```

The POS screen reads everything from the device and has never loaded TanStack Query. The first version of this part
called `usePlanFeature()` on the POS, and the POS chunks grew by about 10 KB (the query library and `lib/queries.ts`,
which `lib/workspace.ts` brings): the return dialog went to 162.8 KB, over its 160 KB budget. The POS does not need
an answer of its own: the AppFrame around it keeps every answer in the copy, so the copy is as fresh as the shell's
online, and offline it is all there is. So `useDevicePlanFeature()` reads the copy alone (decision 78), and
`plan-rules.ts` is a file of its own so that this hook can use the rules without `plan.ts`'s imports. A re-export of
the rules from `plan.ts` would have undone that: importing anything through `plan.ts` loads `plan.ts`'s own imports.

```diff
@@ -2,6 +2,7 @@ import { Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
 import { lazy, Suspense, useEffect } from 'react';
 
 import { askForPin, lockNow, useDeviceState, useKeyStatus } from '../lib/local-data';
+import { useKeepPlan } from '../lib/plan';
 import { isLocked } from '../lib/remembered-session';
 import { useSession } from '../lib/session-store';
 import type { LockAction } from './app-shell';
@@ -32,6 +33,9 @@ export function AppFrame() {
   const openedOffline = useSession((state) => state.openedOffline);
   const device = useDeviceState();
   const keys = useKeyStatus();
+  // Step 24c (decision C12): each answer of GET /billing/plan goes into the device's sealed copy,
+  // here and not in the shell, so the POS screen (drawn without the shell) keeps it too
+  useKeepPlan();
 
   // refresh ব্যর্থ হলে (session শেষ, অন্য ট্যাবে লগআউট) api.ts store-এ signed-out বসায়
   // Step 19b: moved here from the AppShell, so a sign-out from the lock screen leaves too
```

The AppFrame is around both the shell and the POS screen (the POS is drawn without the shell), and it is drawn on
every signed-in page, so this is the one place that sees every answer.

### The banner and the locks in the shell

```diff
@@ -14,6 +14,7 @@ import {
   Coins01Icon,
   ComputerPhoneSyncIcon,
   CouponPercentIcon,
+  CreditCardIcon,
   DashboardSquare01Icon,
   DeliveryReturn01Icon,
   DeliveryTruck01Icon,
@@ -77,7 +78,7 @@ import {
   WorkHistoryIcon,
 } from '@hugeicons/core-free-icons';
 import type { IconSvgElement } from '@hugeicons/react';
-import type { PermissionKey } from '@omnivo/contracts';
+import type { PermissionKey, PlanFlagKey } from '@omnivo/contracts';
 import type { Messages } from '@omnivo/i18n';
 
 // Step 29: the navigation as data, in one place (CLAUDE.md → Module rail, Module menu). Before
@@ -123,6 +124,11 @@ interface NavLeaf {
   // Hidden in the menu is only a convenience — the API's PermissionGuard is the real guard. What
   // would answer 403 is not shown: a dead link is worse than no link
   readonly show?: (can: Can) => boolean;
+  // Step 24c (decision C9): the plan flag the page's work needs. With the flag off the link stays,
+  // with a lock: the page still reads and finishes what was started (the API keeps those routes
+  // open), and only its "New …" is closed. Never hidden: a member who used the feature yesterday
+  // must find its documents today
+  readonly feature?: PlanFlagKey;
 }
 
 interface NavSection {
@@ -184,6 +190,7 @@ export const NAV_MODULES = [
             icon: CashierIcon,
             bare: true,
             show: (can) => can('pos.sale.create'),
+            feature: 'feature.pos',
           },
           { to: '/pos/sales', labelKey: 'nav.posSales', icon: ReceiptDollarIcon },
           { to: '/pos/returns', labelKey: 'nav.posReturns', icon: ReturnRequestIcon },
@@ -239,8 +246,20 @@ export const NAV_MODULES = [
       {
         labelKey: 'nav.sections.ordering',
         items: [
-          { to: '/requisitions', labelKey: 'nav.requisitions', icon: TaskAdd01Icon },
-          { to: '/purchase-orders', labelKey: 'nav.purchaseOrders', icon: ShoppingBasket01Icon },
+          // Step 24c: the two that start a purchase. Goods receipts, bills and payments finish one, so
+          // they never get the lock (a bill can also be rent or a repair, with no order at all)
+          {
+            to: '/requisitions',
+            labelKey: 'nav.requisitions',
+            icon: TaskAdd01Icon,
+            feature: 'feature.purchase',
+          },
+          {
+            to: '/purchase-orders',
+            labelKey: 'nav.purchaseOrders',
+            icon: ShoppingBasket01Icon,
+            feature: 'feature.purchase',
+          },
           { to: '/goods-receipts', labelKey: 'nav.goodsReceipts', icon: PackageReceiveIcon },
         ],
       },
@@ -276,8 +295,19 @@ export const NAV_MODULES = [
             icon: CheckmarkBadge01Icon,
             badge: 'approvals',
           },
-          { to: '/suppliers', labelKey: 'nav.suppliers', icon: Factory01Icon },
-          { to: '/supplier-groups', labelKey: 'nav.supplierGroups', icon: UserGroup02Icon },
+          // A new supplier is a purchase's first step (PLAN_GATED_ROUTES), so it has the lock too
+          {
+            to: '/suppliers',
+            labelKey: 'nav.suppliers',
+            icon: Factory01Icon,
+            feature: 'feature.purchase',
+          },
+          {
+            to: '/supplier-groups',
+            labelKey: 'nav.supplierGroups',
+            icon: UserGroup02Icon,
+            feature: 'feature.purchase',
+          },
         ],
       },
     ],
@@ -397,18 +427,21 @@ export const NAV_MODULES = [
             labelKey: 'nav.storefrontCatalog',
             icon: Store04Icon,
             show: (can) => can('storefront.manage'),
+            feature: 'feature.storefront',
           },
           {
             to: '/storefront/coupons',
             labelKey: 'nav.storefrontCoupons',
             icon: CouponPercentIcon,
             show: (can) => can('storefront.manage'),
+            feature: 'feature.storefront',
           },
           {
             to: '/storefront/categories',
             labelKey: 'nav.storefrontCategories',
             icon: FolderLibraryIcon,
             show: (can) => can('storefront.manage'),
+            feature: 'feature.storefront',
           },
         ],
       },
@@ -420,12 +453,14 @@ export const NAV_MODULES = [
             labelKey: 'nav.storefrontAppearance',
             icon: PaintBoardIcon,
             show: (can) => can('storefront.manage'),
+            feature: 'feature.storefront',
           },
           {
             to: '/storefront/pages',
             labelKey: 'nav.storefrontPages',
             icon: Files01Icon,
             show: (can) => can('storefront.manage'),
+            // No lock: writing the four text pages starts nothing the plan closes
           },
         ],
       },
@@ -437,12 +472,14 @@ export const NAV_MODULES = [
             labelKey: 'nav.storefrontSettings',
             icon: WebDesign01Icon,
             show: (can) => can('storefront.manage'),
+            feature: 'feature.storefront',
           },
           {
             to: '/storefront/couriers',
             labelKey: 'nav.storefrontCouriers',
             icon: ShippingTruck01Icon,
             show: (can) => can('storefront.manage'),
+            feature: 'feature.storefront',
           },
         ],
       },
@@ -540,6 +577,7 @@ export const NAV_MODULES = [
             labelKey: 'nav.reportSchedules',
             icon: CalendarClockIcon,
             show: (can) => can('core.report.schedule'),
+            feature: 'feature.scheduled_reports',
           },
         ],
       },
@@ -572,6 +610,7 @@ export const NAV_MODULES = [
             labelKey: 'nav.approvalRules',
             icon: UserCheck01Icon,
             show: (can) => can('core.settings.manage'),
+            feature: 'feature.approvals',
           },
         ],
       },
@@ -580,8 +619,18 @@ export const NAV_MODULES = [
         items: [
           // Step 20a: everyone reads the registers (read-only without pos.register.manage), and
           // the cash reasons next to them (decision 67)
-          { to: '/pos/registers', labelKey: 'nav.registers', icon: Cashier02Icon },
-          { to: '/pos/cash-reasons', labelKey: 'nav.cashReasons', icon: MoneyExchange03Icon },
+          {
+            to: '/pos/registers',
+            labelKey: 'nav.registers',
+            icon: Cashier02Icon,
+            feature: 'feature.pos',
+          },
+          {
+            to: '/pos/cash-reasons',
+            labelKey: 'nav.cashReasons',
+            icon: MoneyExchange03Icon,
+            feature: 'feature.pos',
+          },
         ],
       },
       {
@@ -610,6 +659,15 @@ export const NAV_MODULES = [
             show: (can) => can('core.audit.read'),
           },
           { to: '/settings', labelKey: 'nav.settings', icon: Settings02Icon },
+          // Step 24c (decision C1): the plan and paying for it, for the people who may pay. Everyone
+          // else sees the banner (C2). Not exact: /billing/plans is part of it, so the link stays
+          // marked while a plan is chosen
+          {
+            to: '/billing',
+            labelKey: 'nav.billing',
+            icon: CreditCardIcon,
+            show: (can) => can('core.billing.manage'),
+          },
         ],
       },
     ],
@@ -638,6 +696,10 @@ export function leafBadge(leaf: NavLeaf): NavBadge | undefined {
   return leaf.badge;
 }
 
+export function leafFeature(leaf: NavLeaf): PlanFlagKey | undefined {
+  return leaf.feature;
+}
+
 export function leafExact(leaf: NavLeaf): boolean {
   return leaf.exact === true;
 }
```

- **`feature`** on a link names the plan flag its page's work needs (C9). A link with a flag is never hidden: a
  member who used the feature yesterday must find its documents today. Only the lock is added.
- **Which links get one.** The rule is PLAN_GATED_ROUTES' own: a link is locked when its page's "New …" is a route
  the flag closes. So Requisitions and Purchase orders are locked, and Goods receipts, Bills and Supplier payments
  are not (they finish a purchase, and a bill can be rent with no order). Suppliers and Supplier groups are locked
  too, because a new supplier is closed with Purchase (decision 80). In the shop, Shop orders and Shop payouts
  finish work and have no lock, and Shop pages has none either: writing the four text pages starts nothing the plan
  closes. Approvals ("Waiting for me") has no lock: a round that waits must always be decided.
- **Plan and billing** is the last link of Setup → Workspace, for `core.billing.manage` (C1, C2), with
  `CreditCardIcon`. It is not `exact`: `/billing/plans` is part of it, so the link stays marked while a plan is
  chosen, and `moduleOf()` already puts both pages in Setup by the prefix rule.
- **`leafFeature()`** reads the field through the wide `NavLeaf` type, like `leafBadge()`: `as const` leaves the
  field out of the type of a link written without it.

```diff
@@ -28,11 +28,12 @@ import {
   ModuleRailItem,
   NavGroup,
   NavItem,
+  PlanBanner,
   SidebarNav,
   toast,
 } from '@omnivo/ui';
 import { useQuery } from '@tanstack/react-query';
-import { createLink, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
+import { createLink, Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
 import { lazy, Suspense, useState } from 'react';
 
 import { NotificationBell } from '../components/notification-bell';
@@ -41,6 +42,7 @@ import {
   landingFor,
   leafBadge,
   leafExact,
+  leafFeature,
   leafVisible,
   moduleById,
   moduleOf,
@@ -50,6 +52,8 @@ import {
   visibleModules,
   waitingIn,
 } from '../lib/nav';
+import { usePlanView } from '../lib/plan';
+import { featureOn, planBanner, planDay, type PlanView } from '../lib/plan-rules';
 import { savePreference } from '../lib/preferences';
 import { logout, switchTenant } from '../lib/session';
 import { useCan } from '../lib/permissions';
@@ -58,6 +62,7 @@ import { useSession } from '../lib/session-store';
 import { useSyncAge, useSyncSummary } from '../lib/sync-summary';
 import { isTheme } from '../lib/theme';
 import { useOnline } from '../lib/use-online';
+import { useTimeZone } from '../lib/workspace';
 
 // Step 18b: the question before signing out with changes on the device. Loaded when it is asked:
 // the dialog's code (about 14 KB gz with its focus trap and scroll lock) took the shell over its
@@ -255,7 +260,17 @@ function Modules({ open, can, counts }: { open: ModuleId | null; can: Can; count
 
 // The open module's links, in sections that follow the order of work. The key on the nav remounts
 // it on a module switch, which is what plays the 160ms fade (CLAUDE.md → Module switch motion)
-function ModuleMenu({ open, can, counts }: { open: ModuleId; can: Can; counts: BadgeCounts }) {
+function ModuleMenu({
+  open,
+  can,
+  counts,
+  plan,
+}: {
+  open: ModuleId;
+  can: Can;
+  counts: BadgeCounts;
+  plan: PlanView | null;
+}) {
   const { t } = useLocale();
   const module = moduleById(open);
   const name = t(module.labelKey);
@@ -273,6 +288,9 @@ function ModuleMenu({ open, can, counts }: { open: ModuleId; can: Can; counts: B
               {items.map((leaf) => {
                 const badge = leafBadge(leaf);
                 const count = badge === undefined ? 0 : counts[badge];
+                // Step 24c (decision C9): the lock, while the plan does not have the flag
+                const feature = leafFeature(leaf);
+                const locked = feature !== undefined && !featureOn(plan, feature);
                 return (
                   <NavLink
                     key={leaf.to}
@@ -284,6 +302,7 @@ function ModuleMenu({ open, can, counts }: { open: ModuleId; can: Can; counts: B
                     {...(leafExact(leaf) ? { activeOptions: { exact: true } } : {})}
                     count={count > 0 ? count : undefined}
                     countTone="crit"
+                    lockLabel={locked ? t('shell.notInPlan') : undefined}
                   >
                     {t(leaf.labelKey)}
                   </NavLink>
@@ -303,6 +322,42 @@ function ModuleMenu({ open, can, counts }: { open: ModuleId; can: Can; counts: B
   );
 }
 
+// Step 24c (decision C7): the line over every page while there is something to do about the plan.
+// Someone who may pay gets a link to the plans; everyone else is told who can act (C2), with no link
+// to a page they could not open
+function PlanNoticeBanner({ plan, canPay }: { plan: PlanView | null; canPay: boolean }) {
+  const { t, format } = useLocale();
+  const timeZone = useTimeZone();
+  const banner = planBanner(plan);
+  if (banner === null) return null;
+  const day = (iso: string) => format.date(planDay(iso, timeZone));
+  const { words } = banner;
+  const sentence =
+    words.key === 'pastDue'
+      ? t('billing.banner.pastDue', {
+          date: day(words.date),
+          readOnlyDate: day(words.readOnlyDate),
+        })
+      : words.key === 'readOnly'
+        ? t('billing.banner.readOnly', { date: day(words.date) })
+        : t(`billing.banner.${words.key}`, {
+            count: words.count,
+            formatted: format.number(words.count),
+            date: day(words.date),
+          });
+  return (
+    <PlanBanner
+      tone={banner.tone}
+      label={t('billing.banner.label')}
+      action={
+        canPay ? <Link to="/billing/plans">{t(`billing.banner.${banner.action}`)}</Link> : undefined
+      }
+    >
+      {canPay ? sentence : `${sentence} ${t('billing.banner.askOwner')}`}
+    </PlanBanner>
+  );
+}
+
 // ডেস্কটপের সাইডবার-তলা আর ফোনের টপ বার — দুই trigger, একই মেনু
 // Step 19b: the account menu's lock item (decision 4), from the AppFrame, which has the copy.
 // pin = "Lock now"; without a PIN the item opens the PIN dialog instead.
@@ -407,6 +462,9 @@ export function AppShell({ lock }: { lock: LockAction | undefined }) {
     enabled: canShopOrders,
   });
   const counts: BadgeCounts = { approvals: waiting, shopOrders: newOrders };
+  // Step 24c: the plan, from this tab's answer or the device's copy (lib/plan.ts). null = nothing
+  // known, which locks nothing and shows no banner (C12)
+  const plan = usePlanView();
   // Step 18b: sign out at once with nothing on the device, else ask. Step 20b (decision 6): an
   // open POS shift comes first: it is closed before anything else.
   const { waiting: unsynced, openShift } = useSyncSummary();
@@ -451,7 +509,8 @@ export function AppShell({ lock }: { lock: LockAction | undefined }) {
           </p>
         </>
       }
-      nav={<ModuleMenu open={open ?? 'home'} can={can} counts={counts} />}
+      nav={<ModuleMenu open={open ?? 'home'} can={can} counts={counts} plan={plan} />}
+      banner={<PlanNoticeBanner plan={plan} canPay={can('core.billing.manage')} />}
       sidebarFooter={
         <DropdownMenu>
           <DropdownMenuTrigger asChild>
```

- **`PlanNoticeBanner`** draws part 3's `PlanBanner` from `planBanner()`. Each kind of words is its own `t()` call
  with its own placeholders, so the type checker checks every key and every placeholder. `count` picks `_one` or
  `_other` and `formatted` writes the number in the page's digits, like every count in the app.
- **The link goes to `/billing/plans`**, never to `/billing`: the banner asks the person to do something, and the
  plans page is where it is done. Without `core.billing.manage` there is no link (the page would answer 403) and the
  sentence ends with "Ask a workspace owner…" (C2).
- **The plan is read once, in `AppShell`,** and handed to the menu and to the banner, instead of each calling
  `usePlanView()`. Both would read the same cache, but one call makes it plain that the lock and the banner always
  come from the same answer.
- **The lock** is `lockLabel` from part 3, set only while `featureOn()` says no.

### The routes

```diff
@@ -61,9 +61,19 @@ const publicDocumentRoute = createRoute({
   component: lazyRouteComponent(() => import('./routes/public-document'), 'PublicDocumentPage'),
 });
 
+// Step 24c (decision C15): the website's buttons open /sign-up?plan=growth. The code goes along with
+// the sign-up and only chooses which plan the plans page shows first; the API drops a code it does
+// not know. The rule is planCodeSchema's, as a plain regex: this file is in the first page load,
+// and the schema would bring zod's error codes with it
+const PLAN_CODE = /^[a-z][a-z0-9_]{1,39}$/;
+
 const signUpRoute = createRoute({
   getParentRoute: () => rootRoute,
   path: '/sign-up',
+  validateSearch: (search: Record<string, unknown>): { plan?: string } => {
+    const plan = typeof search.plan === 'string' ? search.plan.trim().toLowerCase() : '';
+    return PLAN_CODE.test(plan) ? { plan } : {};
+  },
   beforeLoad: redirectIfSignedIn,
   component: lazyRouteComponent(() => import('./routes/sign-up'), 'SignUpPage'),
 });
@@ -1021,6 +1031,50 @@ const teamRoute = createRoute({
   component: lazyRouteComponent(() => import('./routes/team'), 'TeamPage'),
 });
 
+// Step 24c (decision C1): the plan and paying for it. ?payment=<id> is where the gateway's return
+// ends (24b: the API answers 303 to /billing?payment=<id>); it stays in the address, so a reload
+// shows the same payment's notice (C5)
+const billingRoute = createRoute({
+  getParentRoute: () => appRoute,
+  path: '/billing',
+  validateSearch: (search: Record<string, unknown>): { payment?: string } => ({
+    ...(typeof search.payment === 'string' &&
+      UUID.test(search.payment) && { payment: search.payment }),
+  }),
+  component: lazyRouteComponent(() => import('./routes/billing'), 'BillingPage'),
+});
+
+// ?from=<paymentId>: "Try again" after a payment that did not go through starts on that payment's
+// plan, interval and add-ons (C5)
+const billingPlansRoute = createRoute({
+  getParentRoute: () => appRoute,
+  path: '/billing/plans',
+  validateSearch: (search: Record<string, unknown>): { from?: string } => ({
+    ...(typeof search.from === 'string' && UUID.test(search.from) && { from: search.from }),
+  }),
+  component: lazyRouteComponent(() => import('./routes/billing-plans'), 'BillingPlansPage'),
+});
+
+// Step 24c (decision C6): the fake gateway's page (24b B10), in place of SSLCommerz's in development
+// and CI. No shell and no sign-in, like the shop's: the browser arrives from the API's checkout
+// with only the try's id and amount, and posts the answer to the API's return path itself.
+// The path is BILLING_FAKE_GATEWAY_APP_PATH (the API builds the page's address from it), written
+// out: that constant lives in billing-payments.ts, whose schemas would join the first page load.
+// the mock mode's checkout answers a url built from the constant, so the e2e test of paying (24c.5)
+// fails if the two ever differ
+const billingTestPaymentRoute = createRoute({
+  getParentRoute: () => rootRoute,
+  path: '/billing/test-payment',
+  validateSearch: (search: Record<string, unknown>): { tranId?: string; amount?: string } => ({
+    ...(typeof search.tranId === 'string' && { tranId: search.tranId }),
+    ...(typeof search.amount === 'string' && { amount: search.amount }),
+  }),
+  component: lazyRouteComponent(
+    () => import('./routes/billing-test-payment'),
+    'BillingTestPaymentPage',
+  ),
+});
+
 const rolesRoute = createRoute({
   getParentRoute: () => appRoute,
   path: '/roles',
@@ -1246,6 +1300,7 @@ const devRoutes = import.meta.env.DEV
 const routeTree = rootRoute.addChildren([
   loginRoute,
   signUpRoute,
+  billingTestPaymentRoute,
   inviteRoute,
   verifyEmailRoute,
   publicDocumentRoute,
@@ -1372,6 +1427,8 @@ const routeTree = rootRoute.addChildren([
     supplierRefundRoute,
     customFieldsRoute,
     teamRoute,
+    billingRoute,
+    billingPlansRoute,
     rolesRoute,
     approvalRulesRoute,
     auditLogRoute,
```

- **`/billing?payment=<id>`** is where the API's 303 after the gateway ends (24b). `validateSearch` keeps the id
  only when it is a UUID: anything else is dropped, and the page shows no notice instead of asking the API for
  nonsense. The id stays in the address, so a reload shows the same payment's notice (C5).
- **`/billing/plans?from=<id>`** is "Try again" (decision 81). The address carries only the payment's id, and the
  page reads the plan, interval, add-ons and coupon from that payment. Writing the whole choice into the address
  would be a second format to check, and a link with a changed amount would still be priced by the API anyway.
- **`/billing/test-payment`** is under the root route, not the app route: no shell and no sign-in, like the shop's
  (C6). The browser arrives from the API's checkout with only `tranId` and `amount`. Its path is written out, not
  `BILLING_FAKE_GATEWAY_APP_PATH`: the router is in the first page load, and that constant lives in
  `billing-payments.ts`, whose zod schemas would come with it (decision 84). Part 5's test of paying goes there
  through the checkout's `url`, which the API builds from the constant, so the two can't drift apart unnoticed.
- **`/sign-up?plan=growth`** (C15). The rule is `planCodeSchema`'s, as a plain regex for the same first-load
  reason. A code of the wrong shape is dropped here; a code of the right shape that no plan has is the API's to
  drop (24a: it is only a preference).

### The words added in this part

```diff
@@ -8318,6 +8318,9 @@ export const en = {
     description: 'Your plan, what it gives, how much of it is used, and what you paid',
     // By the flag's or the limit's short name: the keys themselves have dots ('feature.pos'),
     // which i18next reads as levels. lib/plan.ts maps each key to its name here
+    // Step 24c (24c.4): the two pages are online only
+    needsConnection:
+      'Your plan and payments are on the server. Connect to the internet to see them.',
     features: {
       purchase: 'Purchase: requisitions, orders and bills',
       pos: 'Point of sale',
@@ -8353,6 +8356,7 @@ export const en = {
       readOnly: 'Read only since {{date}}. Pay to open it again.',
       // nextPeriod (decision C8): a paid period waits to start
       next: 'Then {{plan}}, {{interval}}, from {{date}}. Already paid.',
+      loading: 'Reading your plan…',
       choosePlan: 'Choose a plan',
       changePlan: 'Change plan',
       renew: 'Pay for the next period',
@@ -8373,6 +8377,7 @@ export const en = {
       full: 'Full',
       over: 'Over the limit',
       overHint: 'Nothing is removed. New ones wait until there is room, or a bigger plan.',
+      loading: 'Reading the usage…',
       loadFailed: "Couldn't load the usage. Try again.",
     },
     // The plans page (/billing/plans): the cards come from GET /public/v1/plans (decision C3)
@@ -8396,6 +8401,7 @@ export const en = {
       // A ৳0 plan is never bought (decision C3)
       freeHint:
         'Your workspace moves here by itself when its plan or trial ends and nothing is paid.',
+      loading: 'Reading the plans…',
       emptyTitle: 'No plans on sale yet',
       emptyBody: 'The Omnivo team has not published its plans. Check again later.',
       loadFailed: "Couldn't load the plans. Try again.",
```

```diff
@@ -7656,6 +7656,7 @@ export const bn: Messages = {
     // already call it (decision 75)
     title: 'Plan and billing',
     description: 'আপনার plan, এতে কী আছে, কতটা ব্যবহার হয়েছে, আর কী টাকা দিয়েছেন',
+    needsConnection: 'আপনার plan আর পেমেন্ট সার্ভারে আছে। দেখতে ইন্টারনেটে যুক্ত হোন।',
     features: {
       purchase: 'কেনাকাটা: রিকুইজিশন, অর্ডার আর বিল',
       pos: 'POS (পয়েন্ট অফ সেল)',
@@ -7686,6 +7687,7 @@ export const bn: Messages = {
       ended: '{{date}} শেষ হয়েছে। {{readOnlyDate}} থেকে শুধু পড়া যাবে।',
       readOnly: '{{date}} থেকে শুধু পড়া যায়। আবার খুলতে টাকা দিন।',
       next: 'এরপর {{plan}}, {{interval}}, {{date}} থেকে। টাকা দেওয়া হয়ে গেছে।',
+      loading: 'আপনার plan পড়া হচ্ছে…',
       choosePlan: 'Plan বেছে নিন',
       changePlan: 'Plan বদলান',
       renew: 'পরের মেয়াদের টাকা দিন',
@@ -7703,6 +7705,7 @@ export const bn: Messages = {
       full: 'ভরে গেছে',
       over: 'সীমার বেশি',
       overHint: 'কিছুই মুছে যায় না। জায়গা হলে বা বড় plan নিলে নতুনগুলো যোগ করা যাবে।',
+      loading: 'ব্যবহার পড়া হচ্ছে…',
       loadFailed: 'ব্যবহার লোড করা যায়নি। আবার চেষ্টা করুন।',
     },
     plans: {
@@ -7723,6 +7726,7 @@ export const bn: Messages = {
         'এই plan প্রতিটা কোম্পানির সাথে কথা বলে ঠিক করা হয়। Omnivo টিমকে ফোন বা ইমেইল করুন।',
       freeHint:
         'Plan বা ট্রায়াল শেষ হলে আর টাকা দেওয়া না থাকলে আপনার workspace নিজে থেকেই এখানে চলে আসে।',
+      loading: 'Plan-গুলো পড়া হচ্ছে…',
       emptyTitle: 'এখনো কোনো plan বিক্রি হচ্ছে না',
       emptyBody: 'Omnivo টিম এখনো তাদের plan প্রকাশ করেনি। পরে আবার দেখুন।',
       loadFailed: 'Plan লোড করা যায়নি। আবার চেষ্টা করুন।',
```

Four lines that part 3 missed: the offline sentence of the two pages, and a "Reading…" line for the plan, the
usage and the plans while they load (the app has no shared "Loading" word).

### Plan and billing

```ts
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
```

The queries and the rules of the two billing pages, apart from `plan.ts` because the shell loads that file on every
page and nothing here is needed before someone opens Plan and billing.

- **`localizedIn()`** shows a plan's Bangla words when there are some. The Omnivo team may publish a plan before its
  translation (23a), and then the English shows instead of an empty card.
- **`billingPaymentQuery()` has `retry: false`.** A payment of another workspace, or an id typed by hand, is a 404;
  asking three more times changes nothing and only delays the notice.
- **`publicPlansQuery()`** reads the website's own route. It needs no token, and the cards then show exactly the
  prices the website shows (C3).
- **`RETURN_POLLS` and `RECEIPT_POLLS`** stop the polling after a minute. SSLCommerz's notice and the worker's PDF
  usually take seconds; a tab must never poll forever because a worker is down.
- **`returnNoticeOf()`** has three kinds. `not_paid` keeps the status, so the notice names it ("The payment was
  cancelled", "…was not finished in time") and the type excludes `paid` and `started`, so the words for it can
  only be the four `billing.returned.*` keys that exist.
- **`startsLater()`**: a paid payment with no `appliedAt` waits for the days before it (24b). That is the "Starts
  30 Dec" pill.
- **`isFreePlan()` and `buyable()`** follow C3: a ৳0 plan and "Talk to us" are never bought here, and a plan with
  no price for the chosen interval can't be chosen for it.
- **`firstPlanCode()`** walks the candidates in order and skips a code that is no longer on sale (a plan the team
  stopped selling, a typo in `?plan=`), then falls back to the highlighted plan, then to the first one.
- **`initialChoice()`** is the page's first pick. The add-ons start from the newest paid payment, but only when it
  was for the current plan (decision 82). The plan's answer does not list the add-ons, and the choice is the whole
  list to have from now on (24b B5): starting with none would make a renewal quietly drop them.
- **`startsWordsOf()`** gives the "when it starts" sentence. A first payment during the trial is kind `start`, yet
  it waits for the trial's end (24b B1), so a future `startsAt` in a trial gets its own sentence. Add-ons end with
  the plan, so their sentence names the end date, not the start.

```tsx
import {
  Alert02Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  CreditCardIcon,
  CreditCardNotAcceptIcon,
  HourglassIcon,
  Loading03Icon,
  MinusSignCircleIcon,
  Pdf01Icon,
  Unlink04Icon,
  WifiDisconnected02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  PLAN_FLAG_KEYS,
  PLAN_LIMIT_KEYS,
  type PlanLimitKey,
  routes,
  type SubscriptionPayment,
  type SubscriptionPaymentStatus,
  type SubscriptionStatus,
} from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  DataTable,
  dataTableColumns,
  EmptyState,
  PageHeader,
  Pill,
  type PillTone,
  SectionHeader,
} from '@omnivo/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { DocumentNotice } from '../components/document-notice';
import { ApiRequestError, call } from '../lib/api';
import {
  billingPaymentQuery,
  billingPaymentsQuery,
  billingUsageQuery,
  localizedIn,
  RECEIPT_POLL_MS,
  RECEIPT_POLLS,
  receiptPending,
  RETURN_POLL_MS,
  RETURN_POLLS,
  returnNoticeOf,
  startsLater,
} from '../lib/billing';
import { useCan } from '../lib/permissions';
import { usePlanView } from '../lib/plan';
import {
  FEATURE_WORDS,
  LIMIT_WORDS,
  moneyDecimals,
  planDay,
  type PlanView,
  statusIn,
} from '../lib/plan-rules';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 24c (decision C1): Plan and billing. The plan the workspace has, what it gives, how much of
// each limit is used, and every payment with its receipt. Back from the gateway the address is
// /billing?payment=<id>, and a notice at the top says how that payment went (C5). Only for
// core.billing.manage: the menu hides the link without it, and the API answers 403 to its routes.

// The status pill of the plan, from the dates (statusIn), never from a stored word
const STATUS_PILLS = {
  trialing: { tone: 'brand', icon: Clock01Icon },
  active: { tone: 'good', icon: CheckmarkCircle02Icon },
  past_due: { tone: 'warn', icon: HourglassIcon },
  read_only: { tone: 'crit', icon: Alert02Icon },
} as const satisfies Record<SubscriptionStatus, { tone: PillTone; icon: IconSvgElement }>;

// Decision C16: work in progress is brand; the ends that need nobody's action are neutral. A failed
// card is not crit: it is an ordinary day for a payment page, and nothing in Omnivo is broken
const PAYMENT_PILLS = {
  started: { tone: 'brand', icon: Clock01Icon },
  paid: { tone: 'good', icon: CheckmarkCircle02Icon },
  failed: { tone: 'neutral', icon: CreditCardNotAcceptIcon },
  cancelled: { tone: 'neutral', icon: CancelCircleIcon },
  expired: { tone: 'neutral', icon: HourglassIcon },
  not_opened: { tone: 'neutral', icon: Unlink04Icon },
} as const satisfies Record<SubscriptionPaymentStatus, { tone: PillTone; icon: IconSvgElement }>;

export function BillingPage() {
  const { t } = useLocale();
  const online = useOnline();
  const { payment } = useSearch({ strict: false });
  const plan = usePlanView();
  const status = statusIn(plan);

  // Everything here is on the server, and the plans page needs it too; offline the page says so
  // instead of showing a kept plan with no way to act on it (the banner still shows the kept one)
  if (!online) {
    return (
      <div className="grid gap-5">
        <PageHeader title={t('billing.title')} description={t('billing.description')} />
        <Card>
          <EmptyState
            icon={WifiDisconnected02Icon}
            title={t('sync.needsConnectionTitle')}
            description={t('billing.needsConnection')}
          />
        </Card>
      </div>
    );
  }

  // The trial and the Free plan choose one; a paid plan changes or pays ahead
  const choose = (plan?.plan.plan ?? null) === null || plan?.plan.periodKind === 'free';
  return (
    <div className="grid gap-5">
      <PageHeader
        title={t('billing.title')}
        description={t('billing.description')}
        actions={
          <Link
            to="/billing/plans"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-control bg-brand px-4 text-body font-medium whitespace-nowrap text-brand-ink shadow-sm transition-colors duration-150 hover:bg-brand-hover"
          >
            <HugeiconsIcon icon={CreditCardIcon} size={17} strokeWidth={1.5} />
            {choose
              ? t('billing.current.choosePlan')
              : status === 'past_due' || status === 'read_only'
                ? t('billing.current.renew')
                : t('billing.current.changePlan')}
          </Link>
        }
      />
      {payment !== undefined && <PaymentReturn paymentId={payment} />}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <CurrentPlanCard plan={plan} />
        <UsageCard />
      </div>
      <Payments />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Back from the gateway (decision C5)

function PaymentReturn({ paymentId }: { paymentId: string }) {
  const { t, errorText } = useLocale();
  const tenantId = useTenantId();
  const queryClient = useQueryClient();
  const canPay = useCan()('core.billing.manage');
  const options = billingPaymentQuery(tenantId, paymentId);
  const query = useQuery({
    ...options,
    // While the gateway has not told us, read it again every 4 seconds, 15 times (a minute)
    refetchInterval: (current) =>
      current.state.data?.status === 'started' && current.state.dataUpdateCount < RETURN_POLLS
        ? RETURN_POLL_MS
        : false,
  });
  // Ask the gateway itself (24b's check). Its answer is the payment, so it replaces the cached one
  const check = useMutation({
    mutationFn: () => call(routes.billingPayments.check, { params: { paymentId } }),
    onSuccess: (fresh) => {
      queryClient.setQueryData(options.queryKey, fresh);
    },
  });
  const { mutate: checkNow } = check;

  // Once, the first time the payment is seen still started: a browser often comes back before the
  // gateway's notice, and the check usually settles it at once. A ref, not state: a second render
  // must not ask again, and asking must not render again
  const asked = useRef(false);
  const status = query.data?.status;
  useEffect(() => {
    if (status !== 'started' || asked.current) return;
    asked.current = true;
    checkNow();
  }, [status, checkNow]);

  // Paid: the plan, the usage and the payments changed (the banner too). One invalidate refreshes
  // them all (C12: the plan is asked again after a payment), and keepPlan keeps the new answer
  useEffect(() => {
    if (status === 'paid') void queryClient.invalidateQueries({ queryKey: ['billing', tenantId] });
  }, [status, queryClient, tenantId]);

  if (query.isError) {
    // 404: another workspace's payment, or an id typed by hand. Anything else says what went wrong
    const { error } = query;
    const code = error instanceof ApiRequestError ? error.code : 'unknown_error';
    return (
      <DocumentNotice tone="warn" icon={Alert02Icon}>
        {code === 'not_found' ? t('billing.returned.notFound') : errorText(code)}
      </DocumentNotice>
    );
  }
  if (!query.data) return null;

  const notice = returnNoticeOf(query.data);
  if (notice.kind === 'paid') {
    return (
      <DocumentNotice tone="neutral" icon={CheckmarkCircle02Icon}>
        {notice.receipt === null
          ? t('billing.returned.paidNoReceipt')
          : t('billing.returned.paid', { number: notice.receipt })}
      </DocumentNotice>
    );
  }
  if (notice.kind === 'waiting') {
    // How many answers came so far: the count the refetchInterval above stops at
    const answers = queryClient.getQueryState(options.queryKey)?.dataUpdateCount ?? 0;
    const polling = check.isPending || answers < RETURN_POLLS;
    return polling ? (
      <div role="status">
        <DocumentNotice tone="neutral" icon={Loading03Icon}>
          {t('billing.returned.checking')}
        </DocumentNotice>
      </div>
    ) : (
      <DocumentNotice
        tone="neutral"
        icon={Clock01Icon}
        action={
          <button
            type="button"
            className="font-medium text-brand underline-offset-3 hover:underline"
            onClick={() => {
              checkNow();
            }}
          >
            {t('billing.returned.checkAgain')}
          </button>
        }
      >
        {t('billing.returned.stillWaiting')}
      </DocumentNotice>
    );
  }
  return (
    <DocumentNotice
      tone="warn"
      icon={PAYMENT_PILLS[notice.status].icon}
      action={
        canPay && (
          <Link
            to="/billing/plans"
            search={{ from: paymentId }}
            className="font-medium underline-offset-3 hover:underline"
          >
            {t('billing.returned.tryAgain')}
          </Link>
        )
      }
    >
      {t(`billing.returned.${notice.status}`)}
    </DocumentNotice>
  );
}

// ---------------------------------------------------------------------------------------------
// The plan

function CurrentPlanCard({ plan }: { plan: PlanView | null }) {
  const { t, format, language } = useLocale();
  const timeZone = useTimeZone();
  const day = (iso: string) => format.date(planDay(iso, timeZone));
  if (plan === null) {
    // Nothing known yet: the shell's query is still on its way (or failed)
    return (
      <Card>
        <CardHeader title={t('billing.current.title')} />
        <p role="status" className="px-5 pt-3 pb-5 text-body-sm text-ink-3">
          {t('billing.current.loading')}
        </p>
      </Card>
    );
  }
  const { plan: answer } = plan;
  const status = statusIn(plan) ?? answer.status;
  const pill = STATUS_PILLS[status];
  const name =
    answer.plan === null ? t('billing.current.trial') : localizedIn(answer.plan.name, language);
  const { accessEndsAt, graceEndsAt, nextPeriod } = answer;

  // One sentence for the dates, by the status worked out now (the banner's own rule)
  let until: string;
  if (status === 'read_only') {
    until = t('billing.current.readOnly', {
      date: day(graceEndsAt ?? accessEndsAt ?? answer.serverTime),
    });
  } else if (status === 'past_due' && accessEndsAt !== null && graceEndsAt !== null) {
    until = t('billing.current.ended', { date: day(accessEndsAt), readOnlyDate: day(graceEndsAt) });
  } else if (accessEndsAt === null) {
    until = t('billing.current.free');
  } else if (answer.periodKind === 'trial') {
    until = t('billing.current.trialEnds', { date: day(accessEndsAt) });
  } else {
    until = t('billing.current.paidUntil', { date: day(accessEndsAt) });
  }

  return (
    <Card>
      <CardHeader
        title={t('billing.current.title')}
        actions={
          <Pill tone={pill.tone} icon={pill.icon}>
            {t(`billing.statuses.${status}`)}
          </Pill>
        }
      />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        <div className="grid gap-1">
          <p className="text-kpi font-semibold tracking-[-0.03em]">{name}</p>
          {answer.interval !== null && (
            <p className="text-label text-ink-3">{t(`billing.intervals.${answer.interval}`)}</p>
          )}
          <p className="text-body-sm text-ink-2">
            {answer.periodKind === 'trial' && status === 'trialing'
              ? `${t('billing.current.trialBody')} ${until}`
              : until}
          </p>
          {/* Decision C8: a paid period waits to start, so nobody is asked to pay twice */}
          {nextPeriod !== null && (
            <p className="flex items-center gap-1.5 text-body-sm text-ink-2">
              <HugeiconsIcon
                icon={Calendar03Icon}
                size={16}
                strokeWidth={1.5}
                className="text-ink-3"
              />
              {t('billing.current.next', {
                plan: localizedIn(nextPeriod.plan.name, language),
                interval: t(`billing.intervals.${nextPeriod.interval}`),
                date: day(nextPeriod.startsAt),
              })}
            </p>
          )}
        </div>
        <div className="grid gap-2">
          <p className="text-label font-medium text-ink">{t('billing.current.gives')}</p>
          <ul className="grid gap-1.5">
            {PLAN_FLAG_KEYS.map((key) => {
              const on = answer.entitlements.features.includes(key);
              return (
                <li key={key} className="flex items-center gap-2 text-body-sm">
                  <HugeiconsIcon
                    icon={on ? CheckmarkCircle02Icon : MinusSignCircleIcon}
                    size={16}
                    strokeWidth={1.5}
                    className={on ? 'shrink-0 text-good' : 'shrink-0 text-ink-3'}
                  />
                  <span className={on ? 'text-ink-2' : 'text-ink-3'}>
                    {t(`billing.features.${FEATURE_WORDS[key]}`)}
                    {/* The icon alone is not the only sign (CLAUDE.md: never colour alone) */}
                    {!on && (
                      <span className="sr-only">{`, ${t('billing.current.notIncluded')}`}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The usage

// The usage answer's keys are plain strings (an older app must read a newer server's answer), so
// the page shows the ones it has words for, in the plan's own order
function isLimitKey(key: string): key is PlanLimitKey {
  return PLAN_LIMIT_KEYS.some((known) => known === key);
}

function UsageCard() {
  const { t, format } = useLocale();
  const tenantId = useTenantId();
  const usage = useQuery(billingUsageQuery(tenantId));
  const items = usage.data?.items.filter((item) => isLimitKey(item.key)) ?? [];
  const month = usage.data ? format.month(new Date(`${usage.data.invoiceMonth}-01T00:00:00`)) : '';
  return (
    <Card>
      <CardHeader title={t('billing.usage.title')} subtitle={t('billing.usage.subtitle')} />
      <div className="px-5 pt-3 pb-5">
        {usage.isError ? (
          <p className="text-body-sm text-crit">{t('billing.usage.loadFailed')}</p>
        ) : !usage.data ? (
          <p role="status" className="text-body-sm text-ink-3">
            {t('billing.usage.loading')}
          </p>
        ) : (
          <ul className="grid gap-4">
            {items.map((item) => {
              if (!isLimitKey(item.key)) return null;
              const { used, limit } = item;
              const full = limit !== null && used >= limit;
              const over = limit !== null && used > limit;
              const hint =
                item.key === 'limit.users'
                  ? t('billing.usage.usersHint')
                  : item.key === 'limit.invoices_per_month'
                    ? t('billing.usage.invoicesHint', { month })
                    : null;
              return (
                <li key={item.key} className="grid gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="grid">
                      <span className="text-body-sm font-medium">
                        {t(`billing.limits.${LIMIT_WORDS[item.key]}`)}
                      </span>
                      {hint !== null && <span className="text-caption text-ink-3">{hint}</span>}
                    </span>
                    <span className="flex items-center gap-2 text-body-sm tabular-nums">
                      {limit === null
                        ? t('billing.usage.noLimit', { used: format.number(used) })
                        : t('billing.usage.ofLimit', {
                            used: format.number(used),
                            limit: format.number(limit),
                          })}
                      {full && (
                        <Pill tone="warn" icon={Alert02Icon}>
                          {over ? t('billing.usage.over') : t('billing.usage.full')}
                        </Pill>
                      )}
                    </span>
                  </div>
                  {/* A magnitude bar: brand, never a status colour; the pill and the words say
                      when it is full */}
                  {limit !== null && limit > 0 && (
                    <span
                      className="h-1.5 overflow-hidden rounded-full bg-subtle"
                      aria-hidden="true"
                    >
                      <span
                        className="block h-full rounded-full bg-brand"
                        style={{ width: `${String(Math.min(100, (used / limit) * 100))}%` }}
                      />
                    </span>
                  )}
                  {over && (
                    <span className="text-caption text-ink-3">{t('billing.usage.overHint')}</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The payments (decision C16)

const column = dataTableColumns<SubscriptionPayment>();

function Payments() {
  const { t, format, language } = useLocale();
  const tenantId = useTenantId();
  const timeZone = useTimeZone();
  const list = useInfiniteQuery({
    ...billingPaymentsQuery(tenantId),
    // The receipt's PDF comes a few seconds after the payment: read again every 5 seconds, for a
    // minute, while a paid one has none yet
    refetchInterval: (query) => {
      const pages = query.state.data?.pages ?? [];
      const waiting = receiptPending(pages.flatMap((page) => page.items));
      return waiting && query.state.dataUpdateCount < RECEIPT_POLLS ? RECEIPT_POLL_MS : false;
    },
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const payments = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data]);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const columns = useMemo(
    () =>
      column.columns([
        column.accessor('createdAt', {
          enableSorting: false,
          header: t('billing.payments.columns.date'),
          meta: { card: 'subtitle' },
          cell: ({ getValue }) => (
            <span className="whitespace-nowrap tabular-nums">
              {format.dateTime(new Date(getValue()), timeZone)}
            </span>
          ),
        }),
        column.accessor('plan', {
          enableSorting: false,
          header: t('billing.payments.columns.plan'),
          meta: { card: 'title' },
          cell: ({ row }) => (
            <span className="font-medium text-ink">
              {t('billing.payments.planInterval', {
                plan: localizedIn(row.original.plan.name, language),
                interval: t(`billing.intervals.${row.original.interval}`),
              })}
            </span>
          ),
        }),
        column.accessor('kind', {
          enableSorting: false,
          header: t('billing.payments.columns.kind'),
          meta: { card: 'detail' },
          cell: ({ getValue }) => t(`billing.payments.kinds.${getValue()}`),
        }),
        column.accessor('total', {
          enableSorting: false,
          header: t('billing.payments.columns.total'),
          meta: { align: 'end', card: 'trailing' },
          cell: ({ getValue }) => {
            const total = getValue();
            return (
              <span className="tabular-nums">
                {format.money(total, { decimals: moneyDecimals(total) })}
              </span>
            );
          },
        }),
        column.accessor('status', {
          enableSorting: false,
          header: t('billing.payments.columns.status'),
          meta: { card: 'detail' },
          cell: ({ row }) => {
            const payment = row.original;
            const pill = PAYMENT_PILLS[payment.status];
            return (
              <span className="flex flex-wrap gap-1.5">
                <Pill tone={pill.tone} icon={pill.icon}>
                  {t(`billing.payments.statuses.${payment.status}`)}
                </Pill>
                {/* Paid, with days that wait for the ones before them */}
                {startsLater(payment) && (
                  <Pill tone="brand" icon={Calendar03Icon}>
                    {t('billing.payments.startsOn', {
                      date: format.date(planDay(payment.startsAt, timeZone)),
                    })}
                  </Pill>
                )}
              </span>
            );
          },
        }),
        column.accessor('receipt', {
          enableSorting: false,
          header: t('billing.payments.columns.receipt'),
          meta: { card: 'detail' },
          cell: ({ row }) => <ReceiptCell payment={row.original} />,
        }),
      ]),
    [t, format, language, timeZone],
  );

  return (
    <section className="grid gap-3">
      <SectionHeader
        title={t('billing.payments.title')}
        subtitle={t('billing.payments.subtitle')}
      />
      {list.isError ? (
        <Card>
          <EmptyState
            tone="crit"
            icon={Alert02Icon}
            title={t('billing.payments.loadFailed')}
            description={t('billing.payments.emptyBody')}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  void list.refetch();
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        </Card>
      ) : (
        <DataTable
          label={t('billing.payments.title')}
          data={payments}
          columns={columns}
          getRowId={(payment) => payment.id}
          onEndReached={loadMore}
          empty={
            list.isPending ? undefined : (
              <EmptyState
                icon={CreditCardIcon}
                title={t('billing.payments.emptyTitle')}
                description={t('billing.payments.emptyBody')}
              />
            )
          }
        />
      )}
    </section>
  );
}

function ReceiptCell({ payment }: { payment: SubscriptionPayment }) {
  const { t } = useLocale();
  const { receipt } = payment;
  if (receipt === null) return <span className="text-ink-3">—</span>;
  if (receipt.download === null) {
    return (
      <span className="flex items-center gap-1.5 text-caption text-ink-3">
        <HugeiconsIcon
          icon={Loading03Icon}
          size={14}
          strokeWidth={1.5}
          className="motion-safe:animate-spin"
        />
        {t('billing.payments.preparing')}
      </span>
    );
  }
  return (
    <span className="grid justify-items-start">
      {/* A signed link straight to the file; it lasts a while, and the list reads a fresh one each
          time it is loaded */}
      <a
        href={receipt.download.url}
        className="inline-flex items-center gap-1.5 font-medium text-brand underline-offset-3 hover:underline"
      >
        <HugeiconsIcon icon={Pdf01Icon} size={16} strokeWidth={1.5} />
        {t('billing.payments.download', { number: receipt.number })}
      </a>
      {payment.method !== 'sslcommerz' && (
        <span className="text-caption text-ink-3">
          {t(`billing.payments.methods.${payment.method}`)}
        </span>
      )}
    </span>
  );
}
```

- **Offline, the page says it needs a connection** (decision 85). The kept plan would only show a plan with no way to
  act on it; the banner still shows the kept one.
- **The header's button** says "Choose a plan" in the trial and on the Free plan, "Pay for the next period" when the
  days ended, and "Change plan" otherwise. It is a link styled as the primary button, because it opens a page.
- **`STATUS_PILLS` and `PAYMENT_PILLS`** are `satisfies Record<…>` over the contracts' lists, so a new status is a
  type error until it has its pill. The payment pills follow C16: only waiting is `brand` and only paid is `good`;
  a failed card is neutral, because nothing in Omnivo is broken when a bank says no.
- **`PaymentReturn`** (C5):
  - It asks `check` once, the first time it sees the payment still `started`. A browser often comes back before
    SSLCommerz's notice, and the check usually settles it at once. A ref keeps it to once: state would render again,
    and a second render must not ask again.
  - `refetchInterval` reads the payment again every 4 seconds while it is started, 15 times. After that the notice
    offers "Check again", which asks the gateway again.
  - Once the payment is paid, one `invalidateQueries(['billing', tenant])` refreshes the plan, the usage and the
    payments; the AppFrame then keeps the new plan, and the banner goes.
  - A payment that did not go through gets a `warn` notice with "Try again" (`?from=<id>`) for someone who may pay.
- **`CurrentPlanCard`** works the status out again with `statusIn()` and writes one sentence for the dates. The
  feature list has an icon and, when a feature is missing, an `sr-only` ", not in your plan": the icon's colour is
  never the only sign.
- **`UsageCard`** shows the keys the app has words for. The usage answer's keys are plain strings (an installed app
  updates late, and a newer server's new limit must not break its parse), so `isLimitKey()` narrows them. The bar is
  `brand` (a magnitude, CLAUDE.md → Charts); "Full" and "Over the limit" are `warn` pills with words, never colour
  alone.
- **`Payments`** is a data table (cards on a phone), paged by the server, with no sorting (newest first is the
  only order that makes sense). While a paid payment has no PDF yet, the list is read again every 5 seconds for a
  minute. The receipt link is the signed URL from the answer; the list reads a fresh one each time it loads.

### Choosing a plan and paying

```tsx
import {
  Alert02Icon,
  ArrowLeft01Icon,
  CallIcon,
  CheckmarkCircle02Icon,
  CouponPercentIcon,
  CreditCardIcon,
  Delete02Icon,
  InformationCircleIcon,
  PlusSignIcon,
  StarIcon,
  WifiDisconnected02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  BILLING_ADDON_MAX_QUANTITY,
  type BillingChoice,
  type BillingQuote,
  isZeroMoney,
  type PlanInterval,
  planCouponCodeSchema,
  type PublicPlan,
  routes,
} from '@omnivo/contracts';
import { type Language, useLocale } from '@omnivo/i18n';
import {
  Button,
  Card,
  CardHeader,
  cn,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  Pill,
  SegmentedControl,
  TextField,
  toast,
} from '@omnivo/ui';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useMemo, useState } from 'react';

import { DocumentNotice } from '../components/document-notice';
import { ApiRequestError, call } from '../lib/api';
import {
  addonsOf,
  billingPaymentQuery,
  billingPaymentsQuery,
  buyable,
  firstPlanCode,
  initialChoice,
  isFreePlan,
  localizedIn,
  plansOf,
  priceOf,
  publicPlansQuery,
  startsWordsOf,
} from '../lib/billing';
import { usePlanView } from '../lib/plan';
import { moneyDecimals, planDay } from '../lib/plan-rules';
import { useDebounced } from '../lib/use-debounced';
import { useOnline } from '../lib/use-online';
import { useTenantId, useTimeZone } from '../lib/workspace';

// Step 24c (decisions C3, C4): choosing a plan and paying for it. The cards are the website's
// (GET /public/v1/plans, the newest release), so the owner sees the same prices the website shows.
// Every change asks POST /billing/quote 300 ms after the last one, and the price card on the right
// says what will be paid and when the days start. Pay starts a checkout with the total that was
// shown; if anything changed since, the API refuses (409 billing_quote_changed) instead of charging
// another amount.

type Choice = BillingChoice;

const QUOTE_DELAY_MS = 300;

export function BillingPlansPage() {
  const { t, language } = useLocale();
  const online = useOnline();
  const tenantId = useTenantId();
  const { from } = useSearch({ strict: false });
  const view = usePlanView();
  const workspace = view?.plan;
  const catalog = useQuery({ ...publicPlansQuery(), enabled: online });
  // "Try again" (C5): the payment that did not go through, to start on its choice
  const retry = useQuery({
    ...billingPaymentQuery(tenantId, from ?? ''),
    enabled: online && from !== undefined,
  });
  // Without "Try again", the add-ons start as the workspace has them: the newest paid payment's.
  // The choice is the whole list to have from now on (24b B5), so starting from none would drop
  // the add-ons a renewal should keep
  const payments = useInfiniteQuery({ ...billingPaymentsQuery(tenantId), enabled: online });
  const lastPaid = payments.data?.pages[0]?.items.find((payment) => payment.status === 'paid');

  // What the person picked; null until their first click. Until then the page shows the first
  // choice, worked out from what is loaded (initialChoice). Once they pick, a refetch never moves it
  const [picked, setChoice] = useState<Choice | null>(null);
  const products = catalog.data?.products;
  const ready =
    products !== undefined &&
    workspace !== undefined &&
    (from === undefined || !retry.isPending) &&
    !payments.isPending;
  const first = useMemo(
    () => (ready ? initialChoice({ products, workspace, tried: retry.data, lastPaid }) : null),
    [ready, products, workspace, retry.data, lastPaid],
  );
  const choice = picked ?? first;

  const header = (
    <>
      <Link
        to="/billing"
        className="inline-flex items-center gap-1.5 text-body-sm font-medium text-brand underline-offset-3 hover:underline"
      >
        <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={1.5} />
        {t('billing.plans.back')}
      </Link>
      <PageHeader title={t('billing.plans.title')} description={t('billing.plans.description')} />
    </>
  );

  if (!online) {
    return (
      <div className="grid gap-5">
        {header}
        <Card>
          <EmptyState
            icon={WifiDisconnected02Icon}
            title={t('sync.needsConnectionTitle')}
            description={t('billing.needsConnection')}
          />
        </Card>
      </div>
    );
  }
  if (catalog.isError) {
    return (
      <div className="grid gap-5">
        {header}
        <Card>
          <EmptyState
            tone="crit"
            icon={Alert02Icon}
            title={t('billing.plans.loadFailed')}
            description={t('billing.plans.emptyBody')}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  void catalog.refetch();
                }}
              >
                {t('common.retry')}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }
  // Nothing published yet, or no plan that can be bought: there is nothing to choose
  if (products !== undefined && ready && choice === null) {
    return (
      <div className="grid gap-5">
        {header}
        <Card>
          <EmptyState
            icon={CreditCardIcon}
            title={t('billing.plans.emptyTitle')}
            description={t('billing.plans.emptyBody')}
          />
        </Card>
      </div>
    );
  }
  if (choice === null || products === undefined) {
    return (
      <div className="grid gap-5">
        {header}
        <p role="status" className="text-body-sm text-ink-3">
          {t('billing.plans.loading')}
        </p>
      </div>
    );
  }

  const plans = plansOf(products);
  const addons = addonsOf(products).filter((addon) => priceOf(addon, choice.interval) !== null);
  return (
    <div className="grid gap-5">
      {header}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 gap-5">
          <SegmentedControl<PlanInterval>
            label={t('billing.plans.intervalLabel')}
            value={choice.interval}
            options={[
              { value: 'month', label: t('billing.intervals.month') },
              { value: 'year', label: t('billing.intervals.year') },
            ]}
            onChange={(interval) => {
              // A plan with no price for the new interval can't stay chosen: the first one that
              // has one takes its place, so the quote never asks for a price that does not exist
              const keep = plans.some(
                (plan) => plan.code === choice.planCode && buyable(plan, interval),
              );
              const planCode = keep
                ? choice.planCode
                : firstPlanCode(plans, [workspace?.plan?.code], interval);
              if (planCode === null) return;
              setChoice({
                ...choice,
                interval,
                planCode,
                // An add-on with no price for this interval is dropped from the choice too
                addons: choice.addons.filter((picked) =>
                  products.some(
                    (product) =>
                      product.code === picked.code && priceOf(product, interval) !== null,
                  ),
                ),
              });
            }}
          />
          <PlanCards
            plans={plans}
            interval={choice.interval}
            chosen={choice.planCode}
            current={workspace?.plan?.code ?? null}
            onChoose={(planCode) => {
              setChoice({ ...choice, planCode });
            }}
          />
          {addons.length > 0 && (
            <AddonsCard
              addons={addons}
              interval={choice.interval}
              picked={choice.addons}
              onChange={(next) => {
                setChoice({ ...choice, addons: next });
              }}
            />
          )}
          <CouponBox
            applied={choice.couponCode}
            onApply={(couponCode) => {
              setChoice({ ...choice, couponCode });
            }}
          />
        </div>
        <div className="lg:sticky lg:top-8">
          <QuoteCard choice={choice} language={language} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The plan cards (C3)

function PlanCards({
  plans,
  interval,
  chosen,
  current,
  onChoose,
}: {
  plans: readonly PublicPlan[];
  interval: PlanInterval;
  chosen: string;
  current: string | null;
  onChoose: (code: string) => void;
}) {
  const { t, format, language } = useLocale();
  const name = useId();
  return (
    // Real radio inputs inside the cards that can be bought, like SelectableCardGroup: arrow keys,
    // "2 of 3" and form semantics come from the browser. "Talk to us" and the Free plan are cards
    // with no radio: they can't be chosen here, and a disabled radio would only say "dimmed"
    <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <legend className="sr-only">{t('billing.plans.title')}</legend>
      {plans.map((plan) => {
        const price = priceOf(plan, interval);
        const canBuy = buyable(plan, interval);
        const selected = canBuy && plan.code === chosen;
        const body = (
          <>
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-h3 font-semibold text-ink">
                {localizedIn(plan.name, language)}
              </span>
              {plan.badge !== null && (
                <Pill tone="brand" icon={StarIcon}>
                  {localizedIn(plan.badge, language)}
                </Pill>
              )}
              {plan.code === current && (
                <Pill tone="neutral" icon={CheckmarkCircle02Icon}>
                  {t('billing.plans.currentPlan')}
                </Pill>
              )}
            </span>
            <span className="text-label text-ink-3">{localizedIn(plan.audience, language)}</span>
            {plan.contactSales ? (
              <span className="grid gap-1">
                <span className="flex items-center gap-1.5 text-body font-medium text-ink">
                  <HugeiconsIcon icon={CallIcon} size={17} strokeWidth={1.5} />
                  {t('billing.plans.talkToUs')}
                </span>
                <span className="text-label text-ink-3">{t('billing.plans.talkToUsHint')}</span>
              </span>
            ) : isFreePlan(plan) ? (
              <span className="text-label text-ink-3">{t('billing.plans.freeHint')}</span>
            ) : price === null ? (
              <span className="text-label text-ink-3">
                {interval === 'year'
                  ? t('billing.plans.noYearPrice')
                  : t('billing.plans.noMonthPrice')}
              </span>
            ) : (
              <span className="grid gap-0.5">
                <span className="text-kpi font-semibold tracking-[-0.03em] tabular-nums">
                  {format.money(price, { decimals: moneyDecimals(price) })}
                </span>
                <span className="text-label text-ink-3">
                  {interval === 'year'
                    ? t('billing.plans.yearAsMonth', {
                        amount: format.money(monthOfYear(price)),
                      })
                    : t('billing.plans.perMonth', { amount: format.money(price) })}
                </span>
              </span>
            )}
            {plan.bullets.length > 0 && (
              <ul className="grid gap-1.5">
                {plan.bullets.map((bullet) => (
                  <li key={bullet.en} className="flex items-start gap-2 text-body-sm text-ink-2">
                    <HugeiconsIcon
                      icon={CheckmarkCircle02Icon}
                      size={16}
                      strokeWidth={1.5}
                      className="mt-0.5 shrink-0 text-brand"
                    />
                    {localizedIn(bullet, language)}
                  </li>
                ))}
              </ul>
            )}
          </>
        );
        const box =
          'relative grid content-start gap-3 rounded-card border p-5 shadow-sm transition-colors duration-150';
        return canBuy ? (
          <label
            key={plan.code}
            className={cn(
              box,
              // cursor-pointer: a label without htmlFor is not covered by the global pointer rule
              'cursor-pointer has-[:focus-visible]:shadow-ring',
              selected
                ? 'border-brand bg-brand-soft'
                : 'border-line-strong bg-surface hover:bg-subtle',
              // The highlighted plan stands out a little while another is chosen
              !selected && plan.highlight && 'border-brand-line',
            )}
          >
            <input
              type="radio"
              name={name}
              value={plan.code}
              checked={selected}
              onChange={() => {
                onChoose(plan.code);
              }}
              aria-label={t('billing.plans.choose', { name: localizedIn(plan.name, language) })}
              className="sr-only"
            />
            {body}
          </label>
        ) : (
          <div key={plan.code} className={cn(box, 'border-line bg-surface')}>
            {body}
          </div>
        );
      })}
    </fieldset>
  );
}

// The yearly price as a month, whole taka, to compare with the monthly one. Rounded down: "about
// ৳1,250 a month" must never be more than the year really costs
function monthOfYear(yearly: string): string {
  const [taka = '0'] = yearly.split('.');
  return String(Math.floor(Number(taka) / 12));
}

// ---------------------------------------------------------------------------------------------
// The add-ons

function AddonsCard({
  addons,
  interval,
  picked,
  onChange,
}: {
  addons: readonly PublicPlan[];
  interval: PlanInterval;
  picked: Choice['addons'];
  onChange: (next: Choice['addons']) => void;
}) {
  const { t, format, language } = useLocale();
  const set = (code: string, quantity: number) => {
    const others = picked.filter((addon) => addon.code !== code);
    onChange(quantity > 0 ? [...others, { code, quantity }] : others);
  };
  return (
    <Card>
      <CardHeader
        title={t('billing.plans.addons.title')}
        subtitle={t('billing.plans.addons.subtitle')}
      />
      <ul className="grid px-5 pt-2 pb-3">
        {addons.map((addon) => {
          const name = localizedIn(addon.name, language);
          const price = priceOf(addon, interval) ?? '0';
          const quantity = picked.find((item) => item.code === addon.code)?.quantity ?? 0;
          return (
            <li
              key={addon.code}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3 last:border-b-0"
            >
              <span className="grid min-w-0">
                <span className="text-body-sm font-medium">{name}</span>
                <span className="text-caption text-ink-3 tabular-nums">
                  {t(
                    interval === 'year'
                      ? 'billing.plans.addons.priceYear'
                      : 'billing.plans.addons.price',
                    {
                      amount: format.money(price, { decimals: moneyDecimals(price) }),
                    },
                  )}
                </span>
              </span>
              {quantity === 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    set(addon.code, 1);
                  }}
                >
                  <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
                  {t('billing.plans.addons.add')}
                </Button>
              ) : (
                <span className="flex items-center gap-1">
                  {/* Input has no className (its box is fixed); the wrapper sets the width */}
                  <span className="w-24">
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={BILLING_ADDON_MAX_QUANTITY}
                      value={quantity}
                      aria-label={t('billing.plans.addons.quantity', { name })}
                      align="end"
                      onChange={(event) => {
                        // Whole numbers from 1 to 100 (24b's limit): empty or 0 is kept at 1, so
                        // taking an add-on off is the remove button, never a box left empty
                        const typed = Math.trunc(Number(event.target.value));
                        set(
                          addon.code,
                          Number.isFinite(typed)
                            ? Math.min(BILLING_ADDON_MAX_QUANTITY, Math.max(1, typed))
                            : 1,
                        );
                      }}
                    />
                  </span>
                  <IconButton
                    icon={Delete02Icon}
                    label={t('billing.plans.addons.remove', { name })}
                    onClick={() => {
                      set(addon.code, 0);
                    }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The coupon

function CouponBox({
  applied,
  onApply,
}: {
  applied: string | null;
  onApply: (code: string | null) => void;
}) {
  const { t } = useLocale();
  const [typed, setTyped] = useState(applied ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  // Checked here first with the API's own rule, so a typo says what is wrong at once. Whether the
  // coupon exists, is still on and fits this plan is the quote's answer (couponProblem)
  const apply = () => {
    const parsed = planCouponCodeSchema.safeParse(typed);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'billing_coupon_format');
      return;
    }
    setTyped(parsed.data);
    onApply(parsed.data);
  };
  return (
    <Card className="grid gap-3 p-5">
      {/* A form of its own, so Enter in the box applies the code; noValidate: the rule above says
          what is wrong, in the page's language */}
      <form
        noValidate
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label={t('billing.plans.coupon.label')}
            optional
            icon={CouponPercentIcon}
            placeholder={t('billing.plans.coupon.placeholder')}
            value={typed}
            autoCapitalize="characters"
            error={error}
            onChange={(event) => {
              setTyped(event.target.value);
              setError(undefined);
            }}
          />
        </div>
        <Button type="submit" variant="secondary">
          {t('billing.plans.coupon.apply')}
        </Button>
      </form>
      {applied !== null && (
        <button
          type="button"
          className="justify-self-start text-body-sm font-medium text-brand underline-offset-3 hover:underline"
          onClick={() => {
            setTyped('');
            onApply(null);
          }}
        >
          {t('billing.plans.coupon.remove')}
        </button>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------
// The price card (C4)

function QuoteCard({ choice, language }: { choice: Choice; language: Language }) {
  const { t, format, errorText } = useLocale();
  const tenantId = useTenantId();
  const timeZone = useTimeZone();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const workspace = usePlanView()?.plan;
  // The choice as a key, and the same key 300 ms after the last change: the quote is asked once
  // the person stops clicking, not on every step of a quantity
  const key = JSON.stringify(choice);
  const settled = useDebounced(key, QUOTE_DELAY_MS);
  const quote = useQuery({
    queryKey: ['billing', tenantId, 'quote', key],
    queryFn: () => call(routes.billingPayments.quote, { body: choice }),
    enabled: settled === key,
    // The last price stays on the card while the next one is worked out, greyed
    placeholderData: keepPreviousData,
    // A refusal (the plan is gone, a period already waits) is an answer: asking again changes nothing
    retry: false,
    // A quote ages with the clock (the credit, the trial's end): never older than a minute
    staleTime: 60 * 1000,
  });
  // 409 billing_quote_changed: the price moved between the quote and Pay
  const [changed, setChanged] = useState<string | null>(null);
  const checkout = useMutation({
    mutationFn: (shown: BillingQuote) =>
      call(routes.billingPayments.checkout, { body: { ...choice, total: shown.total } }),
    onSuccess: async ({ payment, url }) => {
      // The gateway's page. location.assign, not the router: it is another site, and Back should
      // come back here
      if (url !== null) {
        window.location.assign(url);
        return;
      }
      // Nothing to pay (a coupon or the credit covered it): the payment is paid already
      await queryClient.invalidateQueries({ queryKey: ['billing', tenantId] });
      if (payment.status === 'paid') {
        toast(
          t('billing.plans.quote.donePaid', {
            plan: localizedIn(payment.plan.name, language),
            date: format.date(planDay(payment.startsAt, timeZone)),
          }),
        );
      }
      await navigate({ to: '/billing', search: { payment: payment.id } });
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'billing_quote_changed') {
        setChanged(errorText(error.code));
        void quote.refetch();
      }
    },
  });

  const error = quote.error instanceof ApiRequestError ? quote.error : null;
  const paymentsOff =
    error?.code === 'billing_payments_off' ||
    (checkout.error instanceof ApiRequestError && checkout.error.code === 'billing_payments_off');
  const shown = quote.data;
  const working = quote.isFetching || settled !== key;
  const money = (amount: string) => format.money(amount, { decimals: moneyDecimals(amount) });
  const day = (iso: string) => format.date(planDay(iso, timeZone));
  const starts = shown ? startsWordsOf(shown, workspace) : null;

  return (
    <Card>
      <CardHeader title={t('billing.plans.quote.title')} />
      <div className="grid gap-4 px-5 pt-3 pb-5">
        {paymentsOff && (
          <DocumentNotice tone="neutral" icon={InformationCircleIcon}>
            <span className="font-medium">{t('billing.plans.quote.paymentsOffTitle')}</span>{' '}
            {errorText('billing_payments_off')}
          </DocumentNotice>
        )}
        {changed !== null && (
          <DocumentNotice tone="warn" icon={Alert02Icon}>
            <span className="font-medium">{t('billing.plans.quote.changedTitle')}</span> {changed}
          </DocumentNotice>
        )}
        {error !== null && !paymentsOff ? (
          // A refusal of the choice itself (billing_period_ahead, a plan no longer on sale): the
          // words say what to change
          <p className="flex items-start gap-1.5 text-body-sm text-crit">
            <HugeiconsIcon
              icon={Alert02Icon}
              size={16}
              strokeWidth={1.5}
              className="mt-0.5 shrink-0"
            />
            {errorText(error.code)}
          </p>
        ) : quote.isError && error === null ? (
          <p className="text-body-sm text-crit">{t('billing.plans.quote.failed')}</p>
        ) : !shown ? (
          <p role="status" className="text-body-sm text-ink-3">
            {t('billing.plans.quote.working')}
          </p>
        ) : (
          <div
            className={cn('grid gap-3 transition-opacity duration-150', working && 'opacity-60')}
          >
            {/* aria-live: a screen reader hears the new total after each change */}
            <p className="sr-only" aria-live="polite">
              {working ? t('billing.plans.quote.working') : money(shown.total)}
            </p>
            <ul className="grid gap-2 text-body-sm">
              {shown.lines.map((line) => (
                <li key={line.code} className="flex justify-between gap-3">
                  <span className="grid min-w-0">
                    <span>
                      {line.quantity > 1
                        ? t('billing.plans.quote.line', {
                            name: localizedIn(line.name, language),
                            quantity: format.number(line.quantity),
                          })
                        : localizedIn(line.name, language)}
                    </span>
                    {line.prorated && (
                      <span className="text-caption text-ink-3">
                        {t('billing.plans.quote.prorated')}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums">{money(line.amount)}</span>
                </li>
              ))}
            </ul>
            <dl className="grid gap-2 rounded-control bg-subtle px-3 py-3 text-body-sm">
              <Row label={t('billing.plans.quote.subtotal')} value={money(shown.subtotal)} />
              {shown.coupon !== null && (
                <Row
                  label={t('billing.plans.quote.coupon', { code: shown.coupon.code })}
                  value={`−${money(shown.coupon.discount)}`}
                />
              )}
              {!isZeroMoney(shown.credit) && (
                <Row label={t('billing.plans.quote.credit')} value={`−${money(shown.credit)}`} />
              )}
              <Row label={t('billing.plans.quote.total')} value={money(shown.total)} strong />
            </dl>
            {shown.couponProblem !== null && (
              <p className="flex items-start gap-1.5 text-body-sm text-crit">
                <HugeiconsIcon
                  icon={Alert02Icon}
                  size={16}
                  strokeWidth={1.5}
                  className="mt-0.5 shrink-0"
                />
                {errorText(shown.couponProblem)}
              </p>
            )}
            {shown.minimumCharge && (
              <p className="text-label text-ink-3">
                {t('billing.plans.quote.minimumCharge', { amount: money(shown.total) })}
              </p>
            )}
            {starts !== null && (
              <p className="text-label text-ink-2">
                {'date' in starts
                  ? t(`billing.plans.quote.starts.${starts.key}`, { date: day(starts.date) })
                  : t(`billing.plans.quote.starts.${starts.key}`)}{' '}
                <span className="text-ink-3 tabular-nums">
                  {t('billing.plans.quote.period', {
                    start: day(shown.startsAt),
                    end: day(shown.endsAt),
                  })}
                </span>
              </p>
            )}
          </div>
        )}
        {!paymentsOff && (
          <>
            <Button
              className="w-full"
              // A coupon the quote did not take is refused at checkout: take it off or fix it first
              disabled={
                !shown ||
                working ||
                error !== null ||
                shown.couponProblem !== null ||
                checkout.isPending
              }
              onClick={() => {
                if (!shown) return;
                setChanged(null);
                checkout.mutate(shown);
              }}
            >
              {checkout.isPending
                ? t('billing.plans.quote.paying')
                : shown && isZeroMoney(shown.total)
                  ? t('billing.plans.quote.payNothing')
                  : t('billing.plans.quote.pay', { amount: shown ? money(shown.total) : '' })}
            </Button>
            {checkout.error instanceof ApiRequestError &&
              checkout.error.code !== 'billing_quote_changed' && (
                <p role="alert" className="text-body-sm text-crit">
                  {errorText(checkout.error.code)}
                </p>
              )}
            <p className="text-caption text-ink-3">{t('billing.plans.quote.gatewayHint')}</p>
          </>
        )}
      </div>
    </Card>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-3', strong && 'font-medium text-ink')}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
```

- **The first choice is worked out, not stored.** `picked` is `null` until the person's first click; until then the
  page shows `initialChoice()` of what is loaded. An earlier version set the state from an effect, which the lint
  rule `react-hooks/set-state-in-effect` refuses (it renders twice). Once the person picks, a refetch of the
  catalog can never move their choice.
- **Changing the interval** keeps the plan when it has a price for the new one, else moves to the first plan that
  has. Add-ons with no price for the new interval leave the choice. Without this the next quote would ask for a
  price that does not exist (24b answers `billing_plan_unavailable`).
- **The plan cards are real radio inputs** inside labels, like `SelectableCardGroup` (arrow keys, "2 of 3"),
  built here because a plan card holds a price, bullets and pills. "Talk to us" and the Free plan are plain cards
  with no radio: a disabled radio would only be read as "dimmed".
- **`monthOfYear()`** rounds down: "৳2,500 a month, paid yearly" must never be more than the year really costs.
- **The add-on quantity** stays between 1 and 100 (24b's limit). Empty or 0 is kept at 1: taking an add-on off is
  the remove button, never a box left empty that the quote would refuse.
- **The coupon box is a form of its own**, so Enter applies the code. It checks the format with
  `planCouponCodeSchema` first (the API's own rule), so a typo says what is wrong at once. Whether the code exists,
  is on and fits the plan is the quote's answer (`couponProblem`), shown under the totals.
- **The quote** (C4):
  - The choice becomes a key (`JSON.stringify`), and `useDebounced()` gives the same key 300 ms after the last
    change. The query runs only when the two are equal, so clicking through quantities asks once.
  - `placeholderData: keepPreviousData` keeps the last price on the card, at 60% opacity, while the next one is
    worked out; an `aria-live` line tells a screen reader the new total.
  - `retry: false`: a refusal (`billing_period_ahead`, a plan no longer sold) is an answer, shown in `crit` words.
  - `staleTime` of a minute: a quote ages with the clock (the credit of an upgrade, the trial's end).
- **Pay** sends the total that was shown. With a `url` the browser goes to the gateway with `location.assign()`:
  it is another site, and Back should come back here. With no `url` the payment was already paid (a coupon or the
  credit covered it): a toast, a refresh, and `/billing?payment=<id>`.
- **`409 billing_quote_changed`** asks for the quote again and shows "The price changed" above it (C4); the person
  sees the new price before paying it. **`503 billing_payments_off`** hides Pay and says paying is not open yet,
  while the prices still show.
- **Pay is disabled** while a quote is being worked out, after a refusal, and while a typed coupon was not taken:
  the checkout would refuse it, and paying without the discount the person expected must be their own choice.

### The test payment page

```tsx
import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { BILLING_RETURN_PATH, billingTranIdSchema, fakeValId } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { Button, Card, Logo } from '@omnivo/ui';
import { useSearch } from '@tanstack/react-router';
import { useEffect } from 'react';

import { API_URL } from '../lib/api';
import { moneyDecimals } from '../lib/plan-rules';

// Step 24c (decision C6): the fake gateway's page (24b B10). In development and CI the API's
// checkout answers this page's address in place of SSLCommerz's, with the try's transaction id and
// amount. It is in every build, like the shop's: on production the API asks SSLCommerz about every
// val_id, and a fake one pays nothing.
//
// No script decides anything here. The page is one real form that posts to the API's return path,
// exactly as SSLCommerz's page does, so the API's settle runs the same code it runs for the real
// gateway: the val_id says what happened (fakeValId, 27d.1), the API asks the fake gateway about it
// and answers 303 to /billing?payment=<id>.

// The amount the API sent: a decimal string, the shape readFakeValId() reads back. Anything else is
// a link someone typed or cut short
const AMOUNT = /^\d{1,12}(?:\.\d{1,4})?$/;

export function BillingTestPaymentPage() {
  const { t, format } = useLocale();
  const { tranId = '', amount = '' } = useSearch({ from: '/billing/test-payment' });
  const valid = billingTranIdSchema.safeParse(tranId).success && AMOUNT.test(amount);

  // Not for search engines: the page is reached only from a checkout, and its address changes with
  // every try. The app is one HTML file, so the tag goes in while this page is open
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.append(meta);
    return () => {
      meta.remove();
    };
  }, []);

  const shown = valid ? format.money(amount, { decimals: moneyDecimals(amount) }) : '';
  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div className="grid w-full max-w-[440px] gap-6">
        <Logo />
        <Card className="grid gap-5 p-6 max-[860px]:p-[18px]">
          <h1 className="text-h1">{t('billing.testPayment.title')}</h1>
          {valid ? (
            <>
              <p className="flex items-start gap-2 rounded-control border border-line bg-subtle px-3 py-2.5 text-body-sm text-ink-2">
                <HugeiconsIcon
                  icon={InformationCircleIcon}
                  size={17}
                  strokeWidth={1.5}
                  className="mt-px shrink-0"
                />
                {t('billing.testPayment.notice')}
              </p>
              <dl className="grid gap-3 text-body-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-3">{t('billing.testPayment.amount')}</dt>
                  <dd className="font-medium tabular-nums">{shown}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-3">{t('billing.testPayment.transaction')}</dt>
                  <dd className="font-mono break-all">{tranId}</dd>
                </div>
              </dl>
              {/* One form, three buttons: the browser sends the name and value of the button that
                  was pressed, so each button is its own answer with no script. tran_id and val_id
                  are SSLCommerz's own field names (billingGatewayPostSchema) */}
              <form
                method="post"
                action={`${API_URL}${BILLING_RETURN_PATH}`}
                className="grid gap-3"
              >
                <input type="hidden" name="tran_id" value={tranId} />
                <Button
                  type="submit"
                  name="val_id"
                  value={fakeValId(tranId, { outcome: 'paid', amount })}
                >
                  {t('billing.testPayment.pay', { amount: shown })}
                </Button>
                <Button
                  type="submit"
                  variant="secondary"
                  name="val_id"
                  value={fakeValId(tranId, { outcome: 'failed' })}
                >
                  {t('billing.testPayment.fail')}
                </Button>
                <Button
                  type="submit"
                  variant="secondary"
                  name="val_id"
                  value={fakeValId(tranId, { outcome: 'cancelled' })}
                >
                  {t('billing.testPayment.cancel')}
                </Button>
              </form>
            </>
          ) : (
            <p className="text-body-sm text-ink-2">{t('billing.testPayment.invalid')}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
```

- **No script decides anything.** The page is one real form that posts to the API's return path, exactly as
  SSLCommerz's page does, so the API runs the same settle code it runs for the real gateway. The three buttons are
  submit buttons with `name="val_id"` and their own value: the browser sends the name and value of the button that
  was pressed, so each button is its own answer. `tran_id` and `val_id` are SSLCommerz's own field names.
- **`fakeValId()`** (27d) writes the answer into the `val_id`; the API's fake gateway reads it back. The amount must
  be the shape it reads, so the page checks it first, and `billingTranIdSchema` checks the transaction. A link cut
  short shows one sentence instead of a form that would fail.
- **`noindex`** is added to `<head>` while the page is open, because the app is one HTML file.
- On production the API asks SSLCommerz about every `val_id`, and a fake one pays nothing, so the page can stay in
  every build (C6).

### Locked pages and limit lines

```tsx
import { Alert02Icon, SquareLock02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { PlanFlagKey, PlanLimitKey } from '@omnivo/contracts';
import { useLocale } from '@omnivo/i18n';
import { cn, EmptyState } from '@omnivo/ui';
import { Link } from '@tanstack/react-router';

import { FEATURE_WORDS, LIMIT_WORDS } from '../lib/plan-rules';
import { useCan } from '../lib/permissions';
import { DocumentNotice } from './document-notice';

// Step 24c: what a page shows when the plan closes its feature (C9) or its limit is near (C10).
// Small and free of queries: the page passes what it knows, so each page asks the plan once.

// "See plans" as the primary button's look. A link, not a button: it opens a page, and can be
// opened in a new tab
const SEE_PLANS =
  'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-control bg-brand px-4 text-body font-medium whitespace-nowrap text-brand-ink shadow-sm transition-colors duration-150 hover:bg-brand-hover';

// The neutral line above a page whose feature the plan does not have. The page still opens and
// finishes what was started, and says so, so nobody thinks their open purchase orders are gone.
// Someone who may pay gets "See plans"; anyone else is told who can act (C2)
export function PlanLockedNotice({ feature }: { feature: PlanFlagKey }) {
  const { t } = useLocale();
  const canPay = useCan()('core.billing.manage');
  const sentence = t('billing.locked.notice', {
    feature: t(`billing.features.${FEATURE_WORDS[feature]}`),
  });
  return (
    <DocumentNotice
      tone="neutral"
      icon={SquareLock02Icon}
      action={
        canPay && (
          <Link
            to="/billing/plans"
            className="font-medium text-brand underline-offset-3 hover:underline"
          >
            {t('billing.locked.seePlans')}
          </Link>
        )
      }
    >
      {canPay ? sentence : `${sentence} ${t('billing.locked.askOwner')}`}
    </DocumentNotice>
  );
}

// In the place of a page that only sets the feature up (the approval levels): with the flag off
// there is nothing on it to do. `pos` is the POS screen's own words (C13): its sales already saved
// on the device still sync, and the sentence says so
export function PlanLockedState({ feature }: { feature: PlanFlagKey }) {
  const { t } = useLocale();
  const canPay = useCan()('core.billing.manage');
  const pos = feature === 'feature.pos';
  const name = t(`billing.features.${FEATURE_WORDS[feature]}`);
  const body = pos ? t('billing.locked.posBody') : t('billing.locked.body');
  return (
    <EmptyState
      icon={SquareLock02Icon}
      title={pos ? t('billing.locked.posTitle') : t('billing.locked.title', { feature: name })}
      description={canPay ? body : `${body} ${t('billing.locked.askOwner')}`}
      action={
        canPay && (
          <Link to="/billing/plans" className={SEE_PLANS}>
            {t('billing.locked.seePlans')}
          </Link>
        )
      }
    />
  );
}

// The limits that have a page of their own to count on (C10). Invoices a month is only the API's
// refusal and the usage card: no page lists a month's posted invoices to count
type CountedLimit = Extract<PlanLimitKey, 'limit.users' | 'limit.branches' | 'limit.pos_registers'>;

const FULL_WORDS = {
  'limit.users': 'usersFull',
  'limit.branches': 'branchesFull',
  'limit.pos_registers': 'posRegistersFull',
} as const satisfies Record<CountedLimit, string>;

// true when one more would go over. undefined (nothing known) and null (no limit) are never full,
// like everything else the plan does not say (C12)
export function limitFull(limit: number | null | undefined, used: number): boolean {
  return typeof limit === 'number' && used >= limit;
}

// "4 of 5 users" under a page's header; `warn` with what frees a place once it is full. Nothing when
// the plan has no limit or is not known: "4 of no limit" says nothing
export function LimitLine({
  limitKey,
  limit,
  used,
  className,
}: {
  limitKey: CountedLimit;
  limit: number | null | undefined;
  used: number;
  className?: string;
}) {
  const { t, format } = useLocale();
  if (typeof limit !== 'number') return null;
  const full = limitFull(limit, used);
  return (
    <p
      className={cn(
        'flex items-start gap-1.5 text-label',
        full ? 'font-medium text-warn' : 'text-ink-3',
        className,
      )}
    >
      {full && (
        <HugeiconsIcon icon={Alert02Icon} size={15} strokeWidth={1.5} className="mt-px shrink-0" />
      )}
      <span>
        {t(`billing.limitLine.${LIMIT_WORDS[limitKey]}`, {
          count: limit,
          formatted: format.number(limit),
          used: format.number(used),
        })}
        {full && ` ${t(`billing.limitLine.${FULL_WORDS[limitKey]}`)}`}
      </span>
    </p>
  );
}
```

- **`PlanLockedNotice`** is the neutral document notice with a `SquareLock02` icon. It says that what was started
  can still be opened and finished: without that sentence a member would think their open purchase orders were gone.
- **`PlanLockedState`** is the empty state for a page that only sets a feature up. The POS gets its own words: its
  sales already saved on the device still sync.
- **`limitFull()`** is never true when the limit is unknown or `null`. The button is disabled only when the app
  knows; otherwise the API decides.
- **`LimitLine`** shows nothing without a number: "4 of no limit" says nothing. `count` is the limit, so the noun
  follows it ("1 of 1 user", "4 of 5 users"). At the limit it is `warn` with an icon and says what frees a place.
- **`CountedLimit`** leaves out invoices a month on purpose (C10): no page lists a month's posted invoices to count.

Each page below follows the same pattern: `usePlanFeature()` once, the "New …" button (and the empty state's) only
while the flag is on, and the notice under the header while it is off. Editing, archiving, receiving and paying
stay as they were: the API keeps those routes open.

```diff
@@ -21,9 +21,11 @@ import { useInfiniteQuery } from '@tanstack/react-query';
 import { useNavigate } from '@tanstack/react-router';
 import { useCallback, useMemo, useState } from 'react';
 
+import { PlanLockedNotice } from '../components/plan-parts';
 import { RequisitionOrderPill, RequisitionStatusPill } from '../components/purchase-pills';
 import { useIsoDate, useTenantId, useWarehouses, warehouseLabel } from '../components/stock-parts';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { requisitionsQuery } from '../lib/queries';
 
 const column = dataTableColumns<RequisitionSummary>();
@@ -41,7 +43,10 @@ function isOrderFilter(show: Show): show is RequisitionOrderFilter {
 export function RequisitionsPage() {
   const { t, format } = useLocale();
   const navigate = useNavigate();
-  const canWrite = useCan()('purchase.requisition.manage');
+  // Step 24c (decision C9): without Purchase in the plan the list still opens and its requisitions
+  // still go on; only a new one is closed (the API refuses it, plan_feature_missing)
+  const planOn = usePlanFeature('feature.purchase');
+  const canWrite = useCan()('purchase.requisition.manage') && planOn;
   const isoDate = useIsoDate();
   const { active, byId } = useWarehouses();
   const [show, setShow] = useState<Show>('all');
@@ -132,6 +137,7 @@ export function RequisitionsPage() {
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.purchase" />}
       <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
         <div className="min-w-0 basis-64">
           <Select
```

```diff
@@ -24,6 +24,7 @@ import { useNavigate } from '@tanstack/react-router';
 import { useCallback, useMemo, useState } from 'react';
 
 import { SupplierFilter } from '../components/purchase-parts';
+import { PlanLockedNotice } from '../components/plan-parts';
 import { PurchaseOrderStatusPills } from '../components/purchase-pills';
 import {
   useIsoDate,
@@ -33,6 +34,7 @@ import {
   warehouseLabel,
 } from '../components/stock-parts';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { purchaseOrdersQuery } from '../lib/queries';
 
 const column = dataTableColumns<PurchaseOrderSummary>();
@@ -54,7 +56,10 @@ function isBillFilter(show: Show): show is PurchaseOrderBillFilter {
 export function PurchaseOrdersPage() {
   const { t, format } = useLocale();
   const navigate = useNavigate();
-  const canWrite = useCan()('purchase.order.manage');
+  // Step 24c (decision C9): an order already made is still received, billed and closed without
+  // Purchase in the plan; only a new one is closed
+  const planOn = usePlanFeature('feature.purchase');
+  const canWrite = useCan()('purchase.order.manage') && planOn;
   const isoDate = useIsoDate();
   const today = useToday();
   const { active, byId } = useWarehouses();
@@ -146,6 +151,7 @@ export function PurchaseOrdersPage() {
         description={t('purchaseOrders.description')}
         actions={newButton}
       />
+      {!planOn && <PlanLockedNotice feature="feature.purchase" />}
       <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
         <div className="min-w-0 basis-72">
           <SupplierFilter
```

```diff
@@ -22,9 +22,11 @@ import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
 import { useNavigate } from '@tanstack/react-router';
 import { useCallback, useMemo, useState } from 'react';
 
+import { PlanLockedNotice } from '../components/plan-parts';
 import { useTenantId } from '../components/supplier-parts';
 import { initialsOf } from '../lib/customers';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { supplierGroupsQuery, supplierListQuery } from '../lib/queries';
 import { useSupplierText } from '../lib/suppliers';
 import { useDebounced } from '../lib/use-debounced';
@@ -46,6 +48,10 @@ export function SuppliersPage() {
   const tenantId = useTenantId();
   const can = useCan();
   const canManage = can('purchase.supplier.manage');
+  // Step 24c (decision C9): a new supplier is a purchase's first step, so Purchase in the plan opens
+  // it (PLAN_GATED_ROUTES). Changing one that exists stays open: its bills still come
+  const planOn = usePlanFeature('feature.purchase');
+  const canAdd = canManage && planOn;
   // The column is left out without the permission, instead of a column of dashes
   const canSeeBalance = can('purchase.supplier.balance');
   const text = useSupplierText();
@@ -158,7 +164,7 @@ export function SuppliersPage() {
         title={t('suppliers.emptyTitle')}
         description={t('suppliers.emptyBody')}
         action={
-          canManage &&
+          canAdd &&
           groupId === '' && (
             <Button onClick={() => void navigate({ to: '/suppliers/new' })}>
               <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
@@ -175,7 +181,7 @@ export function SuppliersPage() {
         title={t('suppliers.title')}
         description={t('suppliers.description')}
         actions={
-          canManage && (
+          canAdd && (
             <Button onClick={() => void navigate({ to: '/suppliers/new' })}>
               <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
               {t('suppliers.add')}
@@ -219,6 +225,7 @@ export function SuppliersPage() {
           onChange={setStatus}
         />
       </div>
+      {!planOn && <PlanLockedNotice feature="feature.purchase" />}
       {!canManage && <p className="text-body-sm text-ink-3">{t('suppliers.readOnly')}</p>}
       {isError && <p className="text-body-sm text-crit">{t('suppliers.loadFailed')}</p>}
       {suppliers && (
```

```diff
@@ -26,10 +26,12 @@ import { useMemo, useState } from 'react';
 import { useForm } from 'react-hook-form';
 
 import { failureOf } from '../components/journal-parts';
+import { PlanLockedNotice } from '../components/plan-parts';
 import { useTenantId } from '../components/supplier-parts';
 import { call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { supplierGroupsQuery } from '../lib/queries';
 
 const column = dataTableColumns<SupplierGroup>();
@@ -149,6 +151,8 @@ export function SupplierGroupsPage() {
   const { t, format } = useLocale();
   const tenantId = useTenantId();
   const canManage = useCan()('purchase.supplier.manage');
+  // Step 24c (decision C9): a new group is closed without Purchase; renaming one stays open
+  const planOn = usePlanFeature('feature.purchase');
   const [editing, setEditing] = useState<Editing>(null);
   const { data, isError } = useQuery(supplierGroupsQuery(tenantId));
 
@@ -179,7 +183,8 @@ export function SupplierGroupsPage() {
         title={t('supplierGroups.title')}
         description={t('supplierGroups.description')}
         actions={
-          canManage && (
+          canManage &&
+          planOn && (
             <Button
               onClick={() => {
                 setEditing('new');
@@ -191,6 +196,7 @@ export function SupplierGroupsPage() {
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.purchase" />}
       {!canManage && <p className="text-body-sm text-ink-3">{t('supplierGroups.readOnly')}</p>}
       {isError && <p className="text-body-sm text-crit">{t('supplierGroups.loadFailed')}</p>}
       {data && (
```

On Suppliers, `canManage` still decides the rest of the page (editing a supplier stays open), so the new `canAdd`
is only for the two Add buttons.

```diff
@@ -45,9 +45,11 @@ import { type Path, useForm, useWatch } from 'react-hook-form';
 import type { z } from 'zod';
 
 import { failureOf } from '../components/journal-parts';
+import { PlanLockedNotice } from '../components/plan-parts';
 import { call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { posCashReasonsQuery } from '../lib/pos-queries';
 import { accountsQuery, stockAccountsQuery } from '../lib/queries';
 import { useSession } from '../lib/session-store';
@@ -297,6 +299,8 @@ export function PosCashReasonsPage() {
   const me = useSession((state) => state.me);
   const tenantId = me?.tenant.id ?? '';
   const canManage = useCan()('pos.register.manage');
+  // Step 24c (decision C9): a new reason needs the POS in the plan; changing one stays open
+  const planOn = usePlanFeature('feature.pos');
   const [status, setStatus] = useState<ReasonStatus>('active');
   const [editing, setEditing] = useState<Editing>(null);
   const { data, isError } = useQuery({
@@ -356,7 +360,8 @@ export function PosCashReasonsPage() {
         title={t('posCashReasons.title')}
         description={t('posCashReasons.description')}
         actions={
-          canManage && (
+          canManage &&
+          planOn && (
             <Button
               onClick={() => {
                 setEditing('new');
@@ -368,6 +373,7 @@ export function PosCashReasonsPage() {
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.pos" />}
       <div className="flex flex-wrap items-center justify-between gap-3">
         <SegmentedControl
           label={t('posCashReasons.show')}
```

```diff
@@ -42,6 +42,7 @@ import { Link, useNavigate } from '@tanstack/react-router';
 import { useCallback, useMemo, useState } from 'react';
 import { useForm } from 'react-hook-form';
 
+import { PlanLockedNotice } from '../components/plan-parts';
 import {
   ListingStatusPill,
   ShopLine,
@@ -53,6 +54,7 @@ import {
 } from '../components/storefront-parts';
 import { call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
+import { usePlanFeature } from '../lib/plan';
 import {
   type ListingFilter,
   storefrontCandidatesQuery,
@@ -225,6 +227,9 @@ function AddDialog({ onDone }: { onDone: () => void }) {
 
 export function StorefrontCatalogPage() {
   const { t, format } = useLocale();
+  // Step 24c (decision C9): without the shop in the plan its listings are still changed and taken
+  // out of the shop; only a new one is closed (createListing, publishListing)
+  const planOn = usePlanFeature('feature.storefront');
   const tenantId = useTenantId();
   const timeZone = useTimeZone();
   const online = useOnline();
@@ -345,18 +350,21 @@ export function StorefrontCatalogPage() {
           shop !== null && (
             <>
               <ViewShopLink href={shop.shopUrl} />
-              <Button
-                onClick={() => {
-                  setAdding(true);
-                }}
-              >
-                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
-                {t('storefront.catalog.add')}
-              </Button>
+              {planOn && (
+                <Button
+                  onClick={() => {
+                    setAdding(true);
+                  }}
+                >
+                  <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
+                  {t('storefront.catalog.add')}
+                </Button>
+              )}
             </>
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
       {!online && <StorefrontOffline />}
       {online && (isError || setup.isError) && (
         <p className="text-body-sm text-crit">{t('storefront.catalog.loadFailed')}</p>
```

```diff
@@ -43,6 +43,7 @@ import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
 import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
 
 import { failureOf } from '../components/journal-parts';
+import { PlanLockedNotice } from '../components/plan-parts';
 import {
   StorefrontOffline,
   useShopMoney,
@@ -50,6 +51,7 @@ import {
   ViewShopLink,
 } from '../components/storefront-parts';
 import { call } from '../lib/api';
+import { usePlanFeature } from '../lib/plan';
 import { storefrontCouponsQuery, storefrontSetupQuery } from '../lib/storefront';
 import { useDebounced } from '../lib/use-debounced';
 import { useOnline } from '../lib/use-online';
@@ -352,7 +354,10 @@ export function StorefrontCouponsPage() {
     [t, words, restoreCoupon, restoring],
   );
 
-  const add = (
+  // Step 24c (decision C9): without the shop in the plan a coupon is still changed and archived; a
+  // new one (and a restore) is closed
+  const planOn = usePlanFeature('feature.storefront');
+  const add = planOn && (
     <Button
       onClick={() => {
         setActing({ kind: 'new' });
@@ -384,15 +389,17 @@ export function StorefrontCouponsPage() {
         title={t('storefront.coupons.emptyTitle')}
         description={t('storefront.coupons.emptyBody')}
         action={
-          <Button
-            size="sm"
-            onClick={() => {
-              setActing({ kind: 'new' });
-            }}
-          >
-            <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
-            {t('storefront.coupons.add')}
-          </Button>
+          planOn && (
+            <Button
+              size="sm"
+              onClick={() => {
+                setActing({ kind: 'new' });
+              }}
+            >
+              <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
+              {t('storefront.coupons.add')}
+            </Button>
+          )
         }
       />
     );
@@ -411,6 +418,7 @@ export function StorefrontCouponsPage() {
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
       {!online && <StorefrontOffline />}
       {online && (
         <>
```

```diff
@@ -43,6 +43,7 @@ import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
 import { useCallback, useMemo, useState } from 'react';
 import { useForm } from 'react-hook-form';
 
+import { PlanLockedNotice } from '../components/plan-parts';
 import {
   ShopLine,
   StorefrontOffline,
@@ -50,6 +51,7 @@ import {
   ViewShopLink,
 } from '../components/storefront-parts';
 import { ApiRequestError, call } from '../lib/api';
+import { usePlanFeature } from '../lib/plan';
 import { applyApiError } from '../lib/field-errors';
 import {
   siblingPlace,
@@ -251,6 +253,7 @@ function CategoryRow({
   category,
   categories,
   canMove,
+  canAdd,
   moving,
   onMove,
   onEdit,
@@ -259,6 +262,8 @@ function CategoryRow({
   categories: readonly StorefrontCategory[];
   // Not while a search hides some siblings: "up" would jump over rows nobody can see
   canMove: boolean;
+  // Step 24c: false while the plan has no shop (a new category is closed)
+  canAdd: boolean;
   moving: boolean;
   onMove: (category: StorefrontCategory, direction: 'up' | 'down') => void;
   onEdit: (editing: Editing) => void;
@@ -290,15 +295,17 @@ function CategoryRow({
             formatted: format.number(category.listingCount),
           })}
         </span>
-        <IconButton
-          icon={FolderAddIcon}
-          label={t('storefront.categories.addTo', { name: category.name })}
-          // CLAUDE.md → Tree list: on hover or focus with a mouse, always on a touch screen
-          className="-my-1 pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100"
-          onClick={() => {
-            onEdit({ kind: 'new', parentId: category.id });
-          }}
-        />
+        {canAdd && (
+          <IconButton
+            icon={FolderAddIcon}
+            label={t('storefront.categories.addTo', { name: category.name })}
+            // CLAUDE.md → Tree list: on hover or focus with a mouse, always on a touch screen
+            className="-my-1 pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:group-focus-within/row:opacity-100"
+            onClick={() => {
+              onEdit({ kind: 'new', parentId: category.id });
+            }}
+          />
+        )}
         <IconButton
           icon={ArrowUp01Icon}
           label={t('storefront.categories.moveUpLabel', { name: category.name })}
@@ -351,6 +358,9 @@ function CategoryRow({
 
 export function StorefrontCategoriesPage() {
   const { t } = useLocale();
+  // Step 24c (decision C9): without the shop in the plan the categories are still renamed, moved
+  // and deleted; only a new one is closed
+  const planOn = usePlanFeature('feature.storefront');
   const tenantId = useTenantId();
   const online = useOnline();
   const queryClient = useQueryClient();
@@ -425,18 +435,21 @@ export function StorefrontCategoriesPage() {
         actions={
           <>
             {shop && <ViewShopLink href={shop.shopUrl} />}
-            <Button
-              disabled={!online}
-              onClick={() => {
-                setEditing({ kind: 'new', parentId: '' });
-              }}
-            >
-              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
-              {t('storefront.categories.add')}
-            </Button>
+            {planOn && (
+              <Button
+                disabled={!online}
+                onClick={() => {
+                  setEditing({ kind: 'new', parentId: '' });
+                }}
+              >
+                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
+                {t('storefront.categories.add')}
+              </Button>
+            )}
           </>
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
       {!online && <StorefrontOffline />}
       {online && isError && (
         <p className="text-body-sm text-crit">{t('storefront.categories.loadFailed')}</p>
@@ -490,6 +503,7 @@ export function StorefrontCategoriesPage() {
               category={category}
               categories={categories}
               canMove={query === ''}
+              canAdd={planOn}
               moving={move.isPending}
               onMove={onMove}
               onEdit={setEditing}
```

The "add one inside it" icon button on each category row goes too (`canAdd`): it opens the same create dialog.

```diff
@@ -54,6 +54,7 @@ import { useNavigate } from '@tanstack/react-router';
 import { lazy, Suspense, useId, useMemo, useState } from 'react';
 
 import { DocumentNotice } from '../components/document-notice';
+import { PlanLockedNotice } from '../components/plan-parts';
 import {
   StorefrontOffline,
   useStorefrontRefresh,
@@ -61,6 +62,7 @@ import {
 } from '../components/storefront-parts';
 import { ApiRequestError, call } from '../lib/api';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { storefrontCouriersQuery, storefrontSetupQuery } from '../lib/storefront';
 import { useOnline } from '../lib/use-online';
 import { useTenantId, useTimeZone } from '../lib/workspace';
@@ -341,6 +343,9 @@ export function StorefrontCouriersPage() {
   const refresh = useStorefrontRefresh();
   const navigate = useNavigate();
   const canPayout = useCan()('storefront.payout.manage');
+  // Step 24c (decision C9): without the shop in the plan the accounts still book, take the courier's
+  // news and pay out (finishing work); a new account and a restore are closed
+  const planOn = usePlanFeature('feature.storefront');
   const [view, setView] = useState<CourierAccountStatus>('active');
   const [acting, setActing] = useState<Acting>(null);
   const close = () => {
@@ -694,10 +699,12 @@ export function StorefrontCouriersPage() {
         title={t('storefront.couriers.emptyTitle')}
         description={t('storefront.couriers.emptyBody')}
         action={
-          <Button size="sm" onClick={openNew}>
-            <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
-            {t('storefront.couriers.add')}
-          </Button>
+          planOn && (
+            <Button size="sm" onClick={openNew}>
+              <HugeiconsIcon icon={PlusSignIcon} size={16} strokeWidth={1.5} />
+              {t('storefront.couriers.add')}
+            </Button>
+          )
         }
       />
     );
@@ -711,14 +718,17 @@ export function StorefrontCouriersPage() {
           online && (
             <>
               {shop !== null && <ViewShopLink href={shop.shopUrl} />}
-              <Button onClick={openNew}>
-                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
-                {t('storefront.couriers.add')}
-              </Button>
+              {planOn && (
+                <Button onClick={openNew}>
+                  <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
+                  {t('storefront.couriers.add')}
+                </Button>
+              )}
             </>
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
       {!online && <StorefrontOffline />}
       {online && isError && (
         <p role="alert" className="text-body-sm text-crit">
```

```diff
@@ -60,6 +60,7 @@ import { Link, useNavigate } from '@tanstack/react-router';
 import { useCallback, useState } from 'react';
 import { Controller, useForm, useWatch } from 'react-hook-form';
 
+import { PlanLockedNotice } from '../components/plan-parts';
 import { ColorInput, ContrastList } from '../components/storefront-color';
 import { LinkPicker } from '../components/storefront-link';
 import {
@@ -78,6 +79,7 @@ import {
 } from '../components/storefront-shop-preview';
 import { ApiRequestError, call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
+import { usePlanFeature } from '../lib/plan';
 import type { PhotoState } from '../lib/storefront';
 import { storefrontSetupQuery } from '../lib/storefront';
 import {
@@ -529,6 +531,7 @@ function HomeCard({
   const navigate = useNavigate();
   const updateCache = useAppearanceCache();
   const nameOf = useBlockName();
+  const planOn = usePlanFeature('feature.storefront');
   const room = homeRoom(blocks, {
     banners: STOREFRONT_BANNERS_MAX,
     collections: STOREFRONT_COLLECTIONS_MAX,
@@ -712,29 +715,33 @@ function HomeCard({
             })}
           </ol>
         )}
-        <div className="flex flex-wrap gap-2.5">
-          <Button
-            variant="secondary"
-            size="sm"
-            disabled={room.banner !== 'ok'}
-            onClick={onAddBanner}
-          >
-            <HugeiconsIcon icon={ImageAdd01Icon} size={17} strokeWidth={1.5} />
-            {t('storefront.appearance.home.addBanner')}
-          </Button>
-          {room.collection === 'ok' ? (
-            <Link to="/storefront/appearance/collections/new" className={LINK_BUTTON_SM}>
-              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
-              {t('storefront.appearance.home.addCollection')}
-            </Link>
-          ) : (
-            <Button variant="secondary" size="sm" disabled>
-              <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
-              {t('storefront.appearance.home.addCollection')}
+        {/* Step 24c (decision C9): a new banner or collection is closed without the shop in the
+            plan; the ones there are still changed, moved and deleted */}
+        {planOn && (
+          <div className="flex flex-wrap gap-2.5">
+            <Button
+              variant="secondary"
+              size="sm"
+              disabled={room.banner !== 'ok'}
+              onClick={onAddBanner}
+            >
+              <HugeiconsIcon icon={ImageAdd01Icon} size={17} strokeWidth={1.5} />
+              {t('storefront.appearance.home.addBanner')}
             </Button>
-          )}
-        </div>
-        {fullLine !== '' && <p className="text-label text-ink-3">{fullLine}</p>}
+            {room.collection === 'ok' ? (
+              <Link to="/storefront/appearance/collections/new" className={LINK_BUTTON_SM}>
+                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
+                {t('storefront.appearance.home.addCollection')}
+              </Link>
+            ) : (
+              <Button variant="secondary" size="sm" disabled>
+                <HugeiconsIcon icon={PlusSignIcon} size={17} strokeWidth={1.5} />
+                {t('storefront.appearance.home.addCollection')}
+              </Button>
+            )}
+          </div>
+        )}
+        {planOn && fullLine !== '' && <p className="text-label text-ink-3">{fullLine}</p>}
       </div>
     </Card>
   );
@@ -1048,6 +1055,7 @@ function AppearanceView({ appearance }: { appearance: StorefrontAppearance }) {
 
 export function StorefrontAppearancePage() {
   const { t } = useLocale();
+  const planOn = usePlanFeature('feature.storefront');
   const tenantId = useTenantId();
   const online = useOnline();
   const navigate = useNavigate();
@@ -1071,6 +1079,7 @@ export function StorefrontAppearancePage() {
         }
         actions={shop !== null && <ViewShopLink href={shop.shopUrl} />}
       />
+      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
       {!online && <StorefrontOffline />}
       {online && (setup.isError || appearance.isError) && (
         <p className="text-body-sm text-crit">{t('storefront.appearance.loadFailed')}</p>
```

```diff
@@ -56,6 +56,7 @@ import { useEffect, useMemo, useState } from 'react';
 import { Controller, type Path, useFieldArray, useForm } from 'react-hook-form';
 
 import { DocumentNotice } from '../components/document-notice';
+import { PlanLockedNotice } from '../components/plan-parts';
 import { GatewayCard } from '../components/storefront-gateway-card';
 import {
   SaveBar,
@@ -66,6 +67,7 @@ import {
 } from '../components/storefront-parts';
 import { ApiRequestError, call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
+import { usePlanFeature } from '../lib/plan';
 import { rowPath } from '../lib/products';
 import { warehousesQuery } from '../lib/queries';
 import {
@@ -514,6 +516,9 @@ function LaunchCard({
   onLaunched: (saved: StorefrontSettings) => void;
 }) {
   const { t } = useLocale();
+  // Step 24c (decision C9): opening the shop is closed without the shop in the plan; the page's
+  // notice says why
+  const planOn = usePlanFeature('feature.storefront');
   const [confirming, setConfirming] = useState(false);
   const launch = useMutation({
     mutationFn: (version: number) => call(routes.storefront.launch, { body: { version } }),
@@ -582,7 +587,7 @@ function LaunchCard({
         )}
         <Button
           variant={allDone ? 'primary' : 'secondary'}
-          disabled={shop === null || dirty || !allDone}
+          disabled={shop === null || dirty || !allDone || !planOn}
           className="w-full"
           onClick={() => {
             setConfirming(true);
@@ -655,6 +660,9 @@ function OpenCard({ shop }: { shop: StorefrontSettings }) {
 
 export function StorefrontSettingsPage() {
   const { t } = useLocale();
+  // Step 24c (decision C9): an open shop's settings still save without the shop in the plan (its
+  // orders go on); setting a shop up, opening it and its first gateway are closed
+  const planOn = usePlanFeature('feature.storefront');
   const tenantId = useTenantId();
   const online = useOnline();
   const queryClient = useQueryClient();
@@ -699,6 +707,7 @@ export function StorefrontSettingsPage() {
         }
         actions={shop !== null && <ViewShopLink href={shop.shopUrl} />}
       />
+      {!planOn && <PlanLockedNotice feature="feature.storefront" />}
       {!online && <StorefrontOffline />}
       {online && isError && (
         <p className="text-body-sm text-crit">{t('storefront.settings.loadFailed')}</p>
```

An open shop's settings still save without the shop in the plan: its orders go on. Setting a shop up and opening it
are closed, so "Open the shop" is disabled and the notice says why. The first save of a shop and of its gateway are
refused by the API with the plan's own error text.

```diff
@@ -37,6 +37,7 @@ import { lazy, type ReactNode, Suspense, useState } from 'react';
 import { call } from '../lib/api';
 import { balanceSide } from '../lib/journal';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { type DateRange, PERIOD_PRESETS, type PeriodPreset, presetRange } from '../lib/reports';
 import { useSession } from '../lib/session-store';
 import { failureOf } from './journal-parts';
@@ -156,6 +157,10 @@ export function ExportMenu({
   const tenantId = useSession((state) => state.me?.tenant.id) ?? '';
   const queryClient = useQueryClient();
   const can = useCan();
+  // Step 24c (decision C9): a new schedule needs the plan's scheduled reports; the item goes, the
+  // export itself stays (a workspace always takes its data away, 24a)
+  const scheduledReports = usePlanFeature('feature.scheduled_reports');
+  const canSchedule = can('core.report.schedule') && scheduledReports;
   const [scheduling, setScheduling] = useState(false);
   const create = useMutation({
     mutationFn: (format: ExportFormat) =>
@@ -200,7 +205,7 @@ export function ExportMenu({
           >
             {t('reports.export.pdf')}
           </DropdownMenuItem>
-          {can('core.report.schedule') && (
+          {canSchedule && (
             <>
               <DropdownMenuSeparator />
               <DropdownMenuItem
```

```diff
@@ -53,7 +53,9 @@ import { lazy, Suspense, useMemo, useState } from 'react';
 import { NameTile } from '../components/trade-report-parts';
 import { call } from '../lib/api';
 import { failureOf } from '../components/journal-parts';
+import { PlanLockedNotice } from '../components/plan-parts';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { reportSchedulesQuery, useScheduleWords } from '../lib/report-schedules';
 import { useOnline } from '../lib/use-online';
 import { useTenantId } from '../lib/workspace';
@@ -159,6 +161,9 @@ export function ReportSchedulesPage() {
   const tenantId = useTenantId();
   const can = useCan();
   const canManage = can('core.report.schedule');
+  // Step 24c (decision C9): without scheduled reports in the plan the worker sends nothing (24a),
+  // the schedules stay, and they are still changed, paused and deleted; Resume is closed
+  const planOn = usePlanFeature('feature.scheduled_reports');
   const online = useOnline();
   const queryClient = useQueryClient();
   const words = useScheduleWords();
@@ -319,15 +324,17 @@ export function ReportSchedulesPage() {
                   >
                     {t('reportSchedules.edit')}
                   </DropdownMenuItem>
-                  <DropdownMenuItem
-                    icon={paused ? PlayIcon : PauseIcon}
-                    disabled={toggling}
-                    onSelect={() => {
-                      toggleSchedule(schedule);
-                    }}
-                  >
-                    {paused ? t('reportSchedules.resume') : t('reportSchedules.pause')}
-                  </DropdownMenuItem>
+                  {(planOn || !paused) && (
+                    <DropdownMenuItem
+                      icon={paused ? PlayIcon : PauseIcon}
+                      disabled={toggling}
+                      onSelect={() => {
+                        toggleSchedule(schedule);
+                      }}
+                    >
+                      {paused ? t('reportSchedules.resume') : t('reportSchedules.pause')}
+                    </DropdownMenuItem>
+                  )}
                   <DropdownMenuSeparator />
                   <DropdownMenuItem
                     icon={Delete02Icon}
@@ -343,7 +350,7 @@ export function ReportSchedulesPage() {
           },
         }),
       ]),
-    [t, format, timeZone, words, toggleSchedule, toggling],
+    [t, format, timeZone, words, toggleSchedule, toggling, planOn],
   );
 
   const header = (
@@ -366,6 +373,7 @@ export function ReportSchedulesPage() {
   return (
     <div className="grid max-w-6xl grid-cols-1 gap-5">
       {header}
+      {!planOn && <PlanLockedNotice feature="feature.scheduled_reports" />}
       {!online ? (
         <EmptyState
           icon={WifiDisconnected02Icon}
```

"Email on a schedule" leaves the Export menu; the export itself stays (a workspace always takes its data away, 24a).
On the schedules page Pause stays and Resume goes: resuming is closed, and the worker sends nothing while the flag is
off anyway. `canSchedule` reads the hook first and combines it after: `can(…) && usePlanFeature(…)` would call the
hook only sometimes, which breaks React's rule that hooks run in the same order on every render.

```diff
@@ -28,10 +28,12 @@ import {
 import { useQuery, useQueryClient } from '@tanstack/react-query';
 import { type Path, useFieldArray, useForm } from 'react-hook-form';
 
+import { PlanLockedState } from '../components/plan-parts';
 import { useTenantId } from '../components/supplier-parts';
 import { call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature } from '../lib/plan';
 import { rowPath } from '../lib/products';
 import { approvalRulesQuery, rolesQuery } from '../lib/queries';
 
@@ -209,8 +211,23 @@ export function ApprovalRulesPage() {
   const { t } = useLocale();
   const tenantId = useTenantId();
   const canManage = useCan()('core.settings.manage');
-  const { data: rules, isError } = useQuery(approvalRulesQuery(tenantId));
-  const roles = useQuery(rolesQuery(tenantId)).data;
+  // Step 24c (decision C9): the page only sets the levels up, and without approvals in the plan
+  // they are not used (a submitted document needs none, 24a). The locked state takes the page's
+  // place; the levels stay saved and come back with a plan that has approvals
+  const planOn = usePlanFeature('feature.approvals');
+  const { data: rules, isError } = useQuery({ ...approvalRulesQuery(tenantId), enabled: planOn });
+  const roles = useQuery({ ...rolesQuery(tenantId), enabled: planOn }).data;
+
+  if (!planOn) {
+    return (
+      <div className="grid max-w-3xl grid-cols-1 gap-5">
+        <PageHeader title={t('approvalRules.title')} description={t('approvalRules.description')} />
+        <Card>
+          <PlanLockedState feature="feature.approvals" />
+        </Card>
+      </div>
+    );
+  }
 
   return (
     <div className="grid max-w-3xl grid-cols-1 gap-5">
```

The approval levels only set the feature up, so the locked state takes the whole page (C9). The two queries wait
(`enabled: planOn`): there is nothing to show them in. The levels stay saved and come back with a plan that has
approvals.

```diff
@@ -47,9 +47,11 @@ import { type Path, useForm } from 'react-hook-form';
 import type { z } from 'zod';
 
 import { failureOf } from '../components/journal-parts';
+import { LimitLine, limitFull, PlanLockedNotice } from '../components/plan-parts';
 import { call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
 import { useCan } from '../lib/permissions';
+import { usePlanFeature, usePlanLimit } from '../lib/plan';
 import { posRegistersQuery } from '../lib/pos-queries';
 import { accountsQuery, warehousesQuery } from '../lib/queries';
 import { useSession } from '../lib/session-store';
@@ -435,6 +437,13 @@ export function PosRegistersPage() {
     ...posRegistersQuery(tenantId, status),
     enabled: me !== null,
   });
+  // Step 24c (decisions C9, C10): a new register needs the POS in the plan, and a place under its
+  // limit. The limit counts the registers not archived (24a), so the line counts the Active tab's
+  // list, whichever tab is open (the same query, from the cache on the Active tab)
+  const planOn = usePlanFeature('feature.pos');
+  const limit = usePlanLimit('limit.pos_registers');
+  const active = useQuery({ ...posRegistersQuery(tenantId, 'active'), enabled: me !== null }).data;
+  const full = active !== undefined && limitFull(limit, active.length);
   const warehouses = useQuery(warehousesQuery(tenantId, 'active')).data;
   const archivedWarehouses = useQuery(warehousesQuery(tenantId, 'archived')).data;
   // Step 20c.7: the form's account selects read the same query (from the cache)
@@ -522,8 +531,11 @@ export function PosRegistersPage() {
         title={t('registers.title')}
         description={t('registers.description')}
         actions={
-          canManage && (
+          canManage &&
+          planOn && (
             <Button
+              // At the limit the button stays, disabled: the line under the header says why
+              disabled={full}
               onClick={() => {
                 setEditing('new');
               }}
@@ -534,6 +546,10 @@ export function PosRegistersPage() {
           )
         }
       />
+      {!planOn && <PlanLockedNotice feature="feature.pos" />}
+      {planOn && active !== undefined && (
+        <LimitLine limitKey="limit.pos_registers" limit={limit} used={active.length} />
+      )}
       <div className="flex flex-wrap items-center justify-between gap-3">
         <SegmentedControl
           label={t('registers.show')}
```

```diff
@@ -36,9 +36,11 @@ import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
 import { useMemo, useState } from 'react';
 import { useForm } from 'react-hook-form';
 
+import { LimitLine, limitFull } from '../components/plan-parts';
 import { ApiRequestError, call } from '../lib/api';
 import { applyApiError } from '../lib/field-errors';
 import { useCan } from '../lib/permissions';
+import { usePlanLimit } from '../lib/plan';
 import { branchesQuery } from '../lib/queries';
 import { useSession } from '../lib/session-store';
 
@@ -204,6 +206,11 @@ export function BranchesPage() {
   const [status, setStatus] = useState<BranchStatus>('active');
   const [editing, setEditing] = useState<Editing>(null);
   const { data, isError } = useQuery({ ...branchesQuery(tenantId, status), enabled: me !== null });
+  // Step 24c (decision C10): the plan's limit counts the branches not archived (24a), so the line
+  // counts the Active tab's list whichever tab is open (the cache serves it on the Active tab)
+  const limit = usePlanLimit('limit.branches');
+  const active = useQuery({ ...branchesQuery(tenantId, 'active'), enabled: me !== null }).data;
+  const full = active !== undefined && limitFull(limit, active.length);
 
   const columns = useMemo(
     () =>
@@ -267,6 +274,8 @@ export function BranchesPage() {
         actions={
           canManage && (
             <Button
+              // At the limit the button stays, disabled; the line under the header says why
+              disabled={full}
               onClick={() => {
                 setEditing('new');
               }}
@@ -277,6 +286,9 @@ export function BranchesPage() {
           )
         }
       />
+      {active !== undefined && (
+        <LimitLine limitKey="limit.branches" limit={limit} used={active.length} />
+      )}
       <div className="flex flex-wrap items-center justify-between gap-3">
         <SegmentedControl
           label={t('branches.show')}
```

The limit counts what is not archived (24a), so both pages count the Active list whatever tab is open. It is the same
query the Active tab uses, so on that tab it comes from the cache. At the limit the button stays, disabled, with the
line under the header saying why (decision 83): a button that disappears explains nothing.

```diff
@@ -28,8 +28,10 @@ import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tansta
 import { useCallback, useMemo, useState } from 'react';
 
 import { InviteForm, useRoleOptions } from '../components/invite-form';
+import { LimitLine, limitFull } from '../components/plan-parts';
 import { ApiRequestError, call } from '../lib/api';
 import { useCan } from '../lib/permissions';
+import { usePlanLimit } from '../lib/plan';
 import { invitationsQuery, membersQuery, rolesQuery } from '../lib/queries';
 import { useSession } from '../lib/session-store';
 
@@ -418,9 +420,27 @@ type Open =
   | { kind: 'member'; member: Member }
   | { kind: 'invitation'; invitation: Invitation };
 
+// Step 24c (decision C10): how many of the plan's users are taken. The API counts the members and
+// the open invitations (each is a seat promised to someone, 24a), so the page counts the same two
+// lists it shows. The members come a page at a time: with more than one page the number is not
+// known here, and the line is left out (the API still refuses the invitation past the limit)
+function useUsersTaken(): number | undefined {
+  const tenantId = useSession((state) => state.me?.tenant.id) ?? '';
+  const can = useCan();
+  const readable = can('core.user.read') && can('core.user.invite');
+  // The members section's first sort ('name'), so both read the same cache entry
+  const members = useInfiniteQuery({ ...membersQuery(tenantId, 'name'), enabled: readable });
+  const invitations = useQuery({ ...invitationsQuery(tenantId), enabled: readable }).data;
+  if (!members.data || members.hasNextPage || !invitations) return undefined;
+  return members.data.pages.reduce((sum, page) => sum + page.items.length, 0) + invitations.length;
+}
+
 export function TeamPage() {
   const { t } = useLocale();
   const can = useCan();
+  const limit = usePlanLimit('limit.users');
+  const taken = useUsersTaken();
+  const full = taken !== undefined && limitFull(limit, taken);
   const [open, setOpen] = useState<Open>(null);
   const close = () => {
     setOpen(null);
@@ -434,6 +454,8 @@ export function TeamPage() {
         actions={
           can('core.user.invite') && (
             <Button
+              // At the limit the button stays, disabled; the line under the header says why
+              disabled={full}
               onClick={() => {
                 setOpen({ kind: 'invite' });
               }}
@@ -444,6 +466,7 @@ export function TeamPage() {
           )
         }
       />
+      {taken !== undefined && <LimitLine limitKey="limit.users" limit={limit} used={taken} />}
       {can('core.user.invite') && (
         <InvitationsSection
           onOpen={(invitation) => {
```

The API counts the members and the open invitations (24a). The page shows both lists, so it counts the same two.
The members come 50 at a time; with more than one page the count is not known on the page, and the line is left out
(decision 83). The invitations list is already only the open ones (the same rule as the API's count).
`useUsersTaken()` uses the members section's first sort (`'name'`), so both read one cache entry.

### The POS, the approval card and the forms on the device

```diff
@@ -41,6 +41,7 @@ import { Link, useNavigate, useSearch } from '@tanstack/react-router';
 import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
 
 import { LocalState, SyncNotice } from '../components/local-state';
+import { PlanLockedState } from '../components/plan-parts';
 import { Kbd, ShiftButton, useReceiptCompany } from '../components/pos-parts';
 import { PosScreen, type ShiftRequest } from '../components/pos-screen';
 import { ApiRequestError, call } from '../lib/api';
@@ -54,6 +55,7 @@ import {
   withSyncLock,
 } from '../lib/local-data';
 import { useCan } from '../lib/permissions';
+import { useDevicePlanFeature } from '../lib/device-plan';
 import { logout } from '../lib/session';
 import { useSession } from '../lib/session-store';
 import { useSyncSummary } from '../lib/sync-summary';
@@ -203,6 +205,9 @@ function ShiftReport({
 export function PosPage() {
   const { t } = useLocale();
   const can = useCan();
+  // Step 24c: from the device's kept copy (lib/device-plan.ts), like everything the POS reads.
+  // Nothing kept = on (C12): a device is never stopped because it has no copy
+  const posOn = useDevicePlanFeature('feature.pos');
   const deviceId = useThisDeviceId();
   const navigate = useNavigate();
   const search = useSearch({ strict: false });
@@ -297,7 +302,10 @@ export function PosPage() {
         />
       );
     }
+    // Step 24c (decision C13): taking a register is closed without the POS in the plan
+    // (claimRegister is gated), so the chooser would only be refused
     if (!register || !claim || !settings) {
+      if (!posOn) return <PlanLockedState feature="feature.pos" />;
       return (
         <Suspense fallback={null}>
           <RegisterChooser copy={view.copy} registers={registers} />
@@ -321,6 +329,10 @@ export function PosPage() {
         />
       );
     }
+    // Step 24c (decision C13): a shift already open goes on above (sell, take back, close): the
+    // money is in the drawer, and the API never refuses the POS's commands. Only a new shift is
+    // stopped here, on the device, since /sync/push takes every POS command whatever the plan
+    if (!posOn) return <PlanLockedState feature="feature.pos" />;
     // Decision 13: no account for a difference, no shift (a register made before 20b)
     if (register.overShortAccountId === null) {
       return (
```

C13 in two places. Without a claimed register the chooser would only be refused (taking a register is closed), so
the locked state takes its place. With a register, a shift already open goes on as before (sell, take back,
close): the money is in the drawer, and `/sync/push` takes every POS command whatever the plan. Only a new shift
is stopped, on the device, because the API would never stop it. Read only does not stop the POS at all (24a).

```diff
@@ -15,6 +15,7 @@ import { useQuery } from '@tanstack/react-query';
 import { lazy, Suspense, useState } from 'react';
 
 import { approvedByOwnSubmit, postsWhenApproved, roundNumber, stepState } from '../lib/purchase';
+import { usePlanFeature } from '../lib/plan';
 import { approvalRulesQuery, settingsQuery } from '../lib/queries';
 import { useSession } from '../lib/session-store';
 import { RoundStatusPill, StepStatePill } from './purchase-pills';
@@ -130,14 +131,18 @@ export function ApprovalCard({
   const meId = useSession((state) => state.me?.user.id);
   const roleName = useRoleName();
   const timeZone = useQuery(settingsQuery(tenantId)).data?.timezone ?? DEFAULT_SETTINGS.timezone;
-  const rules = useQuery({ ...approvalRulesQuery(tenantId), enabled: draft }).data;
+  // Step 24c (decision C14): without approvals in the plan a submitted document needs none (the
+  // API treats it as no levels, 24a), so a draft lists none and says what submitting does now
+  const approvalsOn = usePlanFeature('feature.approvals');
+  const rules = useQuery({ ...approvalRulesQuery(tenantId), enabled: draft && approvalsOn }).data;
   const [deciding, setDeciding] = useState<'approve' | 'reject' | null>(null);
   const [current, ...earlier] = approval.rounds;
   const waiting = current ? waitingStep(current) : null;
   // The levels a draft would need if it were submitted now
-  const preview = draft
-    ? levelsFor(rules?.find((rule) => rule.document === document)?.levels ?? [], amount)
-    : [];
+  const preview =
+    draft && approvalsOn
+      ? levelsFor(rules?.find((rule) => rule.document === document)?.levels ?? [], amount)
+      : [];
 
   return (
     <Card>
@@ -146,6 +151,13 @@ export function ApprovalCard({
         {draft && (
           <div className="grid grid-cols-1 gap-2">
             <p className="text-body-sm text-ink-2">{t('approvals.notSubmitted')}</p>
+            {!approvalsOn && (
+              <p className="text-body-sm text-ink-2">
+                {postsWhenApproved(document)
+                  ? t('approvals.planOffPosted')
+                  : t('approvals.planOff')}
+              </p>
+            )}
             {preview.length > 0 && (
               <ol className="grid list-decimal grid-cols-1 gap-1 pl-5 text-body-sm text-ink">
                 {preview.map((level) => (
```

C14: with the flag off, a submitted document needs no approval (the API treats it as no levels), so the draft's card
lists none, does not ask for the levels, and says what submitting does now. A bill and a supplier payment are posted
by their last approval, so they get the "posts it" sentence (`postsWhenApproved()`).

```diff
@@ -48,6 +48,7 @@ import type { z } from 'zod';
 import { applyApiError, applyCommandError } from '../lib/field-errors';
 import { call } from '../lib/api';
 import { requestSync, type SaveMode, useLocalCopy } from '../lib/local-data';
+import { usePlanReadOnly } from '../lib/plan';
 import { useSyncAge } from '../lib/sync-summary';
 import { rowPath } from '../lib/products';
 import { customerQuery } from '../lib/queries';
@@ -181,7 +182,12 @@ export function CustomerForm({
   // Step 18c (decision 12): 7 days after the last sync the device saves no new work. The form
   // still opens (the person sees what they wanted to change), with no button to save it.
   const age = useSyncAge();
-  const blocked = onDevice && age?.age === 'blocked';
+  // Step 24c (decision C11): a workspace the kept plan says is read only saves nothing on the
+  // device either. The push would be refused (423) and the change would wait for nothing, so the
+  // form says so now, like the 7-day rule, and has no save button
+  const planReadOnly = usePlanReadOnly();
+  const readOnly = onDevice && planReadOnly;
+  const blocked = onDevice && (age?.age === 'blocked' || readOnly);
   const {
     register,
     control,
@@ -303,7 +309,9 @@ export function CustomerForm({
       )}
       {canManage && blocked && (
         <DocumentNotice tone="warn">
-          {t('sync.blockedFormNotice', { days: format.number(SYNC_BLOCK_AFTER_DAYS) })}
+          {readOnly
+            ? t('sync.readOnlyFormNotice')
+            : t('sync.blockedFormNotice', { days: format.number(SYNC_BLOCK_AFTER_DAYS) })}
         </DocumentNotice>
       )}
       <form noValidate onSubmit={(event) => void onSubmit(event)}>
```

```diff
@@ -34,6 +34,7 @@ import { Controller, type Path, useForm, useWatch } from 'react-hook-form';
 import { call } from '../lib/api';
 import { applyApiError, applyCommandError } from '../lib/field-errors';
 import { requestSync, useLocalCopy, useSaveMode } from '../lib/local-data';
+import { usePlanReadOnly } from '../lib/plan';
 import { useSyncAge } from '../lib/sync-summary';
 import { rowPath } from '../lib/products';
 import { formTotals, type LineMeta, SALES_LINE_FIELDS, savedLines } from '../lib/sales';
@@ -202,7 +203,12 @@ export function SalesOrderForm({
   // Step 18c (decision 12): 7 days after the last sync, no new draft on the device. A refused draft
   // opened from the Sync page is blocked too: saving it again is new work on the device.
   const age = useSyncAge();
-  const blocked = onDevice && age?.age === 'blocked';
+  // Step 24c (decision C11): a workspace the kept plan says is read only saves nothing on the
+  // device either. The push would be refused (423) and the change would wait for nothing, so the
+  // form says so now, like the 7-day rule, and has no save button
+  const planReadOnly = usePlanReadOnly();
+  const readOnly = onDevice && planReadOnly;
+  const blocked = onDevice && (age?.age === 'blocked' || readOnly);
   const rates = useQuery(taxRatesQuery(tenantId)).data;
 
   // Once, when the form opens a refused draft: its errors where the person fixes them
@@ -374,7 +380,9 @@ export function SalesOrderForm({
         )}
         {blocked && (
           <DocumentNotice tone="warn">
-            {t('sync.blockedFormNotice', { days: format.number(SYNC_BLOCK_AFTER_DAYS) })}
+            {readOnly
+              ? t('sync.readOnlyFormNotice')
+              : t('sync.blockedFormNotice', { days: format.number(SYNC_BLOCK_AFTER_DAYS) })}
           </DocumentNotice>
         )}
         {failure && <FormAlert message={failure} />}
```

C11: in device mode, a kept plan that is read only blocks the save like the 7-day rule, with its own sentence. The
push would be refused (423) and the change would wait on the device for nothing. Online forms are not touched: the
banner and the API's 423 text say it there. `planReadOnly` is read before `onDevice` is combined with it, for the
same hook-order reason as above.

### Sign-up

```diff
@@ -9,7 +9,7 @@ import { zodResolver } from '@hookform/resolvers/zod';
 import { contractErrorMap, type ErrorCode, signUpInputSchema } from '@omnivo/contracts';
 import { useLocale } from '@omnivo/i18n';
 import { Button, EmptyState, FormAlert, Logo, TextField, toast } from '@omnivo/ui';
-import { Link } from '@tanstack/react-router';
+import { Link, useSearch } from '@tanstack/react-router';
 import { type ChangeEvent, useEffect, useState } from 'react';
 import { useForm } from 'react-hook-form';
 
@@ -97,6 +97,10 @@ export function SignUpPage() {
   const { t } = useLocale();
   // The address the link went to; null = the form. One way: the workspace exists from here on
   const [sentTo, setSentTo] = useState<string | null>(null);
+  // Step 24c (decision C15): the website's button named a plan (/sign-up?plan=growth; the router
+  // keeps only a code of the right shape). It goes with the sign-up and only chooses which plan the
+  // plans page shows first: the trial has everything anyway
+  const { plan } = useSearch({ from: '/sign-up' });
   const {
     register,
     handleSubmit,
@@ -111,7 +115,7 @@ export function SignUpPage() {
 
   const onSubmit = handleSubmit(async (values) => {
     try {
-      const { email } = await signUp(values);
+      const { email } = await signUp(plan === undefined ? values : { ...values, plan });
       setSentTo(email);
     } catch (error) {
       applyApiError(error, signUpInputSchema.keyof().options, setError);
```

`plan` is added to the body only when the address had one. The form's own values never have it (the form shows no
such field), so without `?plan=` the body is exactly what it was before this step.

### The first page load's budget

```diff
@@ -26,8 +26,11 @@ import { z } from 'zod';
 // Step 28b: 255 KB (you chose this). The COD screens' words (28b.5) and the order's four new routes
 // took it to 251.0 KB; the dialogs of what came back are a lazy chunk of their own. Cost floor and
 // email check: 260 KB (you chose this). The buying price, the cost floor's dialog and the email
-// link page's words took it to 255.5 KB; the email link page is a lazy chunk.
-const INITIAL_BUDGET = 260 * 1024;
+// link page's words took it to 255.5 KB; the email link page is a lazy chunk. Step 24c: 265 KB (you
+// chose this). The billing screens' words and the plan's rules took it to 259.9 KB; the two billing
+// pages, the test payment page and the plan's query are lazy chunks, and the rules the shell needs
+// are in billing-status.ts, without the billing schemas.
+const INITIAL_BUDGET = 265 * 1024;
 // Step 17d: a lazy chunk is 105 KB for now. Almost every page loads the contracts' whole route
 // table (about 28 KB gz) to call the API, and 17d's three documents grew it enough to push pages
 // that 17d never touched (team, units) over 100 KB. Loading each module's routes with its own
```

The first load was 259.9 KB after this part, 0.1 KB under 260. The next word added to `en.ts` would have failed CI,
so the budget goes to 265 KB (decision 86, your choice on 2026-12-02). The pages, the plan's query and its rules are
in lazy chunks; the first load grew by part 3's words, this part's four lines and the router's three new routes.

### Tests

```ts
import type { WorkspacePlan } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  bannerOf,
  featureOn,
  limitIn,
  moneyDecimals,
  planBanner,
  planDay,
  planViewOf,
  statusIn,
} from './plan-rules';

const DAY = 24 * 60 * 60 * 1000;

// A workspace in its trial, made on 1 Dec 2026 at 10:00 Dhaka (04:00 UTC): the trial ends 14 days
// later at the same minute, and the grace 7 days after that
function trial(overrides: Partial<WorkspacePlan> = {}): WorkspacePlan {
  return {
    status: 'trialing',
    periodKind: 'trial',
    plan: null,
    interval: null,
    accessEndsAt: '2026-12-15T04:00:00.000Z',
    graceEndsAt: '2026-12-22T04:00:00.000Z',
    chosenPlanCode: null,
    entitlements: {
      features: ['feature.purchase', 'feature.pos'],
      limits: { 'limit.users': 5, 'limit.branches': null },
    },
    nextPeriod: null,
    serverTime: '2026-12-02T04:00:00.000Z',
    ...overrides,
  };
}

const at = (iso: string) => Date.parse(iso);

describe('planViewOf', () => {
  it('knows nothing without an answer or a kept copy, which locks nothing', () => {
    const view = planViewOf(null, null);
    expect(view).toBeNull();
    expect(featureOn(view, 'feature.storefront')).toBe(true);
    expect(limitIn(view, 'limit.users')).toBeUndefined();
    expect(statusIn(view)).toBeNull();
    expect(planBanner(view)).toBeNull();
  });

  it('takes the answer with the later serverTime, from this tab or from the copy', () => {
    const older = { plan: trial({ status: 'read_only' }), receivedAt: at('2026-12-02T04:00:00Z') };
    const newer = {
      plan: trial({ serverTime: '2026-12-02T05:00:00.000Z' }),
      receivedAt: at('2026-12-02T05:00:00Z'),
    };
    expect(planViewOf(older, newer)?.plan).toBe(newer.plan);
    expect(planViewOf(newer, older)?.plan).toBe(newer.plan);
    expect(planViewOf(null, older)?.plan).toBe(older.plan);
  });

  it("moves the device's clock by the gap it had from the server's", () => {
    // The device's clock was a day slow when the answer came
    const kept = { plan: trial(), receivedAt: at('2026-12-02T04:00:00Z') - DAY };
    const view = planViewOf(kept, null, at('2026-12-14T04:00:00Z'));
    // A day slow: its 14 Dec is the server's 15 Dec, so the trial has ended
    expect(view?.now.toISOString()).toBe('2026-12-15T04:00:00.000Z');
    expect(statusIn(view)).toBe('past_due');
  });
});

describe('featureOn and limitIn', () => {
  const view = planViewOf({ plan: trial(), receivedAt: at('2026-12-02T04:00:00Z') }, null);

  it('reads the flags and the limits of the answer', () => {
    expect(featureOn(view, 'feature.pos')).toBe(true);
    expect(featureOn(view, 'feature.storefront')).toBe(false);
    expect(limitIn(view, 'limit.users')).toBe(5);
    expect(limitIn(view, 'limit.branches')).toBeNull();
    // Not named = 0, never "no limit" (24a)
    expect(limitIn(view, 'limit.pos_registers')).toBe(0);
  });
});

describe('bannerOf', () => {
  it('is brand while more than 3 days are left, warn from 3, and asks to choose in the trial', () => {
    expect(
      bannerOf({ kind: 'ending', periodKind: 'trial', endsAt: 'x', daysLeft: 5, soon: false }),
    ).toEqual({
      tone: 'brand',
      words: { key: 'trialEnding', count: 5, date: 'x' },
      action: 'choosePlan',
    });
    expect(
      bannerOf({ kind: 'ending', periodKind: 'paid', endsAt: 'x', daysLeft: 3, soon: true }),
    ).toEqual({ tone: 'warn', words: { key: 'paidEnding', count: 3, date: 'x' }, action: 'pay' });
  });

  it('is warn when the days ended and crit once read only', () => {
    expect(bannerOf({ kind: 'past_due', endedAt: 'a', readOnlyAt: 'b' }).tone).toBe('warn');
    expect(bannerOf({ kind: 'read_only', since: 'b' })).toEqual({
      tone: 'crit',
      words: { key: 'readOnly', date: 'b' },
      action: 'pay',
    });
  });
});

describe('planBanner', () => {
  const show = (plan: WorkspacePlan, now: string) =>
    planBanner(planViewOf({ plan, receivedAt: at(plan.serverTime) }, null, at(now)));

  it('shows nothing more than 7 days before the end, and the trial line from 7 days', () => {
    expect(show(trial(), '2026-12-08T03:59:00Z')).toBeNull();
    expect(show(trial(), '2026-12-08T04:00:00Z')?.words).toEqual({
      key: 'trialEnding',
      count: 7,
      date: '2026-12-15T04:00:00.000Z',
    });
  });

  it('shows nothing when the next period is paid already', () => {
    const paidAhead = trial({
      nextPeriod: {
        plan: { code: 'growth', name: { en: 'Growth', bn: null } },
        interval: 'month',
        startsAt: '2026-12-15T04:00:00.000Z',
      },
    });
    expect(show(paidAhead, '2026-12-14T04:00:00Z')).toBeNull();
  });
});

describe('planDay', () => {
  it("is the day in the workspace's time zone, not in UTC", () => {
    // 20:00 UTC on 14 Dec is already 15 Dec in Dhaka (UTC+6)
    const day = planDay('2026-12-14T20:00:00.000Z', 'Asia/Dhaka');
    expect([day.getFullYear(), day.getMonth() + 1, day.getDate()]).toEqual([2026, 12, 15]);
  });
});

describe('moneyDecimals', () => {
  it('shows paisa only when there are some in the first two places', () => {
    expect(moneyDecimals('1500.0000')).toBe(0);
    expect(moneyDecimals('733.8710')).toBe(2);
    expect(moneyDecimals('10')).toBe(0);
    expect(moneyDecimals('10.0050')).toBe(0);
  });
});
```

- "knows nothing…" checks C12: with nothing known, no lock, no limit line, no status and no banner.
- "takes the answer with the later serverTime…" is the two-tab case: an older read-only answer must never win over
  a newer one, from either side.
- "moves the device's clock…" sets the device a day slow and checks the trial has ended on the server's day.
- The banner tests sit on the edges: 7 days and a minute (nothing), exactly 7 days (the banner), and a next period
  already paid (nothing).
- `planDay` takes 20:00 UTC, which is the next day in Dhaka.

```ts
import type {
  BillingQuote,
  PublicPlan,
  SubscriptionPayment,
  WorkspacePlan,
} from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  buyable,
  firstPlanCode,
  initialChoice,
  isFreePlan,
  localizedIn,
  receiptPending,
  returnNoticeOf,
  startsLater,
  startsWordsOf,
} from './billing';

const ID = '00000000-0000-4000-8000-000000000001';

function product(
  code: string,
  prices: Partial<Record<'month' | 'year', string>>,
  extra: Partial<PublicPlan> = {},
): PublicPlan {
  return {
    code,
    type: 'plan',
    name: { en: code, bn: null },
    audience: { en: '', bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    contactSales: false,
    prices: Object.entries(prices).map(([interval, amount], index) => ({
      id: `00000000-0000-4000-8000-00000000000${String(index + 2)}`,
      interval: interval === 'year' ? 'year' : 'month',
      currency: 'BDT',
      amount,
    })),
    ...extra,
  };
}

const free = product('free', { month: '0.0000', year: '0.0000' });
const starter = product('starter', { month: '1500.0000' });
const growth = product('growth', { month: '3000.0000', year: '30000.0000' }, { highlight: true });
const enterprise = product('enterprise', {}, { contactSales: true });
const extraUsers = product('extra_users', { month: '200.0000' }, { type: 'addon' });
const PRODUCTS = [free, starter, growth, enterprise, extraUsers];

function workspace(overrides: Partial<WorkspacePlan> = {}): WorkspacePlan {
  return {
    status: 'trialing',
    periodKind: 'trial',
    plan: null,
    interval: null,
    accessEndsAt: '2026-12-15T04:00:00.000Z',
    graceEndsAt: '2026-12-22T04:00:00.000Z',
    chosenPlanCode: null,
    entitlements: { features: [], limits: {} },
    nextPeriod: null,
    serverTime: '2026-12-02T04:00:00.000Z',
    ...overrides,
  };
}

function payment(overrides: Partial<SubscriptionPayment> = {}): SubscriptionPayment {
  return {
    id: ID,
    status: 'failed',
    kind: 'start',
    method: 'sslcommerz',
    release: 1,
    plan: { code: 'starter', name: { en: 'Starter', bn: 'স্টার্টার' } },
    interval: 'month',
    lines: [
      {
        code: 'starter',
        type: 'plan',
        name: { en: 'Starter', bn: null },
        interval: 'month',
        quantity: 1,
        unitPrice: '1500.0000',
        amount: '1500.0000',
        prorated: false,
      },
      {
        code: 'extra_users',
        type: 'addon',
        name: { en: 'Extra users', bn: null },
        interval: 'month',
        quantity: 3,
        unitPrice: '200.0000',
        amount: '600.0000',
        prorated: false,
      },
    ],
    subtotal: '2100.0000',
    discount: '0.0000',
    couponCode: 'LAUNCH50',
    credit: '0.0000',
    total: '2100.0000',
    startsAt: '2026-12-15T04:00:00.000Z',
    endsAt: '2027-01-15T04:00:00.000Z',
    paidAt: null,
    appliedAt: null,
    paidWith: null,
    receipt: null,
    createdAt: '2026-12-02T04:00:00.000Z',
    createdBy: null,
    ...overrides,
  };
}

describe('which plans can be bought', () => {
  it('never the Free plan or Talk to us, and only with a price for the interval', () => {
    expect(isFreePlan(free)).toBe(true);
    expect(isFreePlan(starter)).toBe(false);
    expect(buyable(free, 'month')).toBe(false);
    expect(buyable(enterprise, 'month')).toBe(false);
    expect(buyable(starter, 'month')).toBe(true);
    expect(buyable(starter, 'year')).toBe(false);
  });
});

describe('firstPlanCode', () => {
  const plans = [free, starter, growth, enterprise];

  it('takes the first candidate still on sale, else the highlighted plan', () => {
    expect(firstPlanCode(plans, ['gone', 'starter'], 'month')).toBe('starter');
    expect(firstPlanCode(plans, [null, undefined], 'month')).toBe('growth');
    // Starter has no yearly price, so by the year it can't be the start
    expect(firstPlanCode(plans, ['starter'], 'year')).toBe('growth');
  });

  it('is null when nothing can be bought', () => {
    expect(firstPlanCode([free, enterprise], [], 'month')).toBeNull();
  });
});

describe('initialChoice', () => {
  it('starts on the plan the website named at sign-up', () => {
    expect(
      initialChoice({
        products: PRODUCTS,
        workspace: workspace({ chosenPlanCode: 'starter' }),
        tried: undefined,
        lastPaid: undefined,
      }),
    ).toEqual({ planCode: 'starter', interval: 'month', addons: [], couponCode: null });
  });

  it("starts on a failed payment's plan, add-ons and coupon for Try again", () => {
    expect(
      initialChoice({
        products: PRODUCTS,
        workspace: workspace({ chosenPlanCode: 'growth' }),
        tried: payment(),
        lastPaid: undefined,
      }),
    ).toEqual({
      planCode: 'starter',
      interval: 'month',
      addons: [{ code: 'extra_users', quantity: 3 }],
      couponCode: 'LAUNCH50',
    });
  });

  it('keeps the add-ons of the current plan, so a renewal does not drop them', () => {
    const paid = payment({ status: 'paid', paidAt: '2026-12-02T04:00:00.000Z' });
    const onStarter = workspace({
      periodKind: 'paid',
      plan: { code: 'starter', name: { en: 'Starter', bn: null } },
      interval: 'month',
    });
    expect(
      initialChoice({ products: PRODUCTS, workspace: onStarter, tried: undefined, lastPaid: paid })
        ?.addons,
    ).toEqual([{ code: 'extra_users', quantity: 3 }]);
    // A paid payment of another plan says nothing about this one's add-ons
    expect(
      initialChoice({
        products: PRODUCTS,
        workspace: workspace({ plan: { code: 'growth', name: { en: 'Growth', bn: null } } }),
        tried: undefined,
        lastPaid: paid,
      })?.addons,
    ).toEqual([]);
  });
});

describe('startsWordsOf', () => {
  const quote = (kind: BillingQuote['kind'], startsAt: string): BillingQuote => ({
    release: 1,
    kind,
    startsAt,
    endsAt: '2027-01-15T04:00:00.000Z',
    lines: [],
    subtotal: '0',
    coupon: null,
    couponProblem: null,
    credit: '0',
    total: '0',
    minimumCharge: false,
  });
  const now = Date.parse('2026-12-02T04:00:00.000Z');

  it("says a first payment in the trial starts at the trial's end", () => {
    expect(startsWordsOf(quote('start', '2026-12-15T04:00:00.000Z'), workspace(), now)).toEqual({
      key: 'startAfterTrial',
      date: '2026-12-15T04:00:00.000Z',
    });
    expect(
      startsWordsOf(
        quote('start', '2026-12-02T04:00:00.000Z'),
        workspace({ periodKind: 'free' }),
        now,
      ),
    ).toEqual({ key: 'start' });
  });

  it('names the end for add-ons, which end with the plan', () => {
    expect(startsWordsOf(quote('addons', '2026-12-02T04:00:00.000Z'), workspace(), now)).toEqual({
      key: 'addons',
      date: '2027-01-15T04:00:00.000Z',
    });
  });
});

describe('the return and the receipt', () => {
  it('tells paid, waiting and not paid apart', () => {
    expect(
      returnNoticeOf(
        payment({ status: 'paid', receipt: { number: 'OMN-2026-27-00001', download: null } }),
      ),
    ).toEqual({ kind: 'paid', receipt: 'OMN-2026-27-00001' });
    expect(returnNoticeOf(payment({ status: 'started' }))).toEqual({ kind: 'waiting' });
    expect(returnNoticeOf(payment({ status: 'expired' }))).toEqual({
      kind: 'not_paid',
      status: 'expired',
    });
  });

  it('waits for a paid receipt with no file yet, and knows a paid period that waits', () => {
    const drawing = payment({
      status: 'paid',
      receipt: { number: 'OMN-2026-27-00001', download: null },
    });
    expect(receiptPending([payment(), drawing])).toBe(true);
    expect(receiptPending([payment()])).toBe(false);
    expect(startsLater(drawing)).toBe(true);
    expect(startsLater(payment())).toBe(false);
  });
});

describe('localizedIn', () => {
  it('falls back to English when the Bangla is empty', () => {
    expect(localizedIn({ en: 'Starter', bn: 'স্টার্টার' }, 'bn')).toBe('স্টার্টার');
    expect(localizedIn({ en: 'Starter', bn: '  ' }, 'bn')).toBe('Starter');
    expect(localizedIn({ en: 'Starter', bn: 'স্টার্টার' }, 'en')).toBe('Starter');
  });
});
```

The plans are a small catalog with each kind in it: a ৳0 plan, a monthly-only plan, a highlighted plan with both
prices, "Talk to us" and an add-on. "keeps the add-ons of the current plan" checks decision 82 both ways: the
current plan's payment gives its add-ons; another plan's payment gives none.

```diff
@@ -1,7 +1,15 @@
 import type { PermissionKey } from '@omnivo/contracts';
 import { describe, expect, it } from 'vitest';
 
-import { landingFor, moduleById, moduleOf, visibleModules, waitingIn } from './nav';
+import {
+  landingFor,
+  leafFeature,
+  moduleById,
+  moduleOf,
+  NAV_MODULES,
+  visibleModules,
+  waitingIn,
+} from './nav';
 
 // The person who may do nothing at all: every link with a `show` is hidden, every link without
 // one stays. A role in the app always has more than this, so it is the hardest case for the rail
@@ -127,3 +135,42 @@ describe('waitingIn', () => {
     expect(waitingIn(moduleById('stock'), nobody, counts)).toBe(0);
   });
 });
+
+// Step 24c (decision C9): which links carry a plan flag. A link that finishes work (goods receipts,
+// bills, shop orders, payouts) must never get the lock: the page is how the work gets finished
+describe('plan locks', () => {
+  const locked = new Map<string, string>();
+  for (const module of NAV_MODULES) {
+    for (const section of module.sections) {
+      for (const leaf of section.items) {
+        const feature = leafFeature(leaf);
+        if (feature !== undefined) locked.set(leaf.to, feature);
+      }
+    }
+  }
+
+  it('locks the pages that start work, by their flag', () => {
+    expect(Object.fromEntries(locked)).toEqual({
+      '/pos': 'feature.pos',
+      '/requisitions': 'feature.purchase',
+      '/purchase-orders': 'feature.purchase',
+      '/suppliers': 'feature.purchase',
+      '/supplier-groups': 'feature.purchase',
+      '/storefront/listings': 'feature.storefront',
+      '/storefront/coupons': 'feature.storefront',
+      '/storefront/categories': 'feature.storefront',
+      '/storefront/appearance': 'feature.storefront',
+      '/storefront/settings': 'feature.storefront',
+      '/storefront/couriers': 'feature.storefront',
+      '/reports/schedules': 'feature.scheduled_reports',
+      '/approval-rules': 'feature.approvals',
+      '/pos/registers': 'feature.pos',
+      '/pos/cash-reasons': 'feature.pos',
+    });
+  });
+
+  it('puts Plan and billing and the plans page in Setup', () => {
+    expect(moduleOf('/billing')).toBe('setup');
+    expect(moduleOf('/billing/plans')).toBe('setup');
+  });
+});
```

The locked links are listed in full. A new lock, or one taken away, changes what a member without the feature sees,
so it should change a test too.

### Checks for this part

- `pnpm --filter @omnivo/i18n build`, then `pnpm --filter @omnivo/app typecheck`.
- `cd apps/app && npx vitest run`: 304 tests (29 files), with the two new files and the nav tests.
- `cd packages/i18n && npx vitest run`: 21 tests.
- `pnpm exec eslint` and `pnpm exec prettier --check` on every changed file.
- `cd apps/app && npx vite build && pnpm test:bundle-size`: first load **259.9 / 265 KB**. The lazy chunks closest to
  160 KB: `storefront-listing` 160.0, `storefront-appearance` 159.5, `app-shell` 159.1, `pos-return` 156.7.
- Break it on purpose: in `planViewOf()`, always take this tab's answer (replace the `serverTime` comparison with
  `true`); "takes the answer with the later serverTime…" fails. Put it back.

<!-- PART 24c.5 -->

## Part 5: The mock API and the browser tests

`pnpm dev:mock` and the e2e tests run the app on MSW's mock API, with no real API behind it. Until this part the
mock had no billing routes: the shell's `GET /billing/plan` went unanswered, so the app knew no plan and locked
nothing (C12). This part gives the mock a plan, the website's catalog, quotes worked out with the API's own rules,
and the plan's guard. Then one test file walks through the screens of part 4, in a desktop browser and at 390px.

Writing the tests found two bugs in part 4, both fixed here: the test payment page broke on every real amount, and
the plan card gave the wrong end date for a trial that was already paid for. Both are explained under
"Two fixes from the tests".

### What a test asks for

```diff
@@ -1,8 +1,12 @@
 import {
   type MeResponse,
   PERMISSION_KEYS,
+  PLAN_FLAG_KEYS,
+  PLAN_INTERVALS,
+  PLAN_LIMIT_KEYS,
   type Preferences,
   type SetupStatus,
+  SUBSCRIPTION_PERIOD_KINDS,
 } from '@omnivo/contracts';
 import { z } from 'zod';
 
@@ -120,6 +124,67 @@ export function seedsShopPayouts(): boolean {
   }
 }
 
+// Step 24c: the workspace's plan. Without a key every workspace is in its trial with 12 days left:
+// everything is on and no banner shows, so the tests of the earlier steps (and `pnpm dev:mock`) see
+// the app as they did before step 24. A test leaves the plan it needs under this key before the app
+// starts (e2e/helpers.ts → withPlan), like a role; the mock's subscription (subscription-data.ts)
+// starts from it the first time a workspace's plan is read.
+export const MOCK_PLAN_KEY = 'omnivo.mock.plan';
+
+// The tries to pay that did not pay, for the payments table and the notices back from the gateway.
+// A paid payment is made by the mock itself: the one that bought the paid days now
+export const MOCK_TRY_STATUSES = [
+  'started',
+  'not_opened',
+  'failed',
+  'cancelled',
+  'expired',
+] as const;
+
+export const mockPlanSchema = z.object({
+  periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
+  // A paid plan's code in the mock's catalog (subscription-data.ts); the trial has none, and a free
+  // period is always the Free plan
+  planCode: z.string().default('starter'),
+  interval: z.enum(PLAN_INTERVALS).default('month'),
+  // When the days end, in days from now: negative = that long ago (the grace days, then read
+  // only). Ignored on a free period, which never ends
+  endsInDays: z.number().default(12),
+  // In place of what the plan gives, until a payment changes the plan: the flags that are on, and
+  // the limits to change (the others stay the plan's)
+  features: z.array(z.enum(PLAN_FLAG_KEYS)).optional(),
+  limits: z.partialRecord(z.enum(PLAN_LIMIT_KEYS), z.number().int().min(0).nullable()).optional(),
+  // The plan the website's button named at sign-up (?plan=growth)
+  chosenPlanCode: z.string().nullable().default(null),
+  // A paid period already waits to start when these days end (the banner then stays away)
+  next: z.boolean().default(false),
+  // Newest first; each gets the id mockPaymentId(index), so a test can open /billing?payment=<id>
+  tries: z.array(z.enum(MOCK_TRY_STATUSES)).default([]),
+  // The server has no SSLCommerz store: the pay routes answer 503 billing_payments_off
+  paymentsOff: z.boolean().default(false),
+});
+// What a test writes (the defaults filled in by the parse)
+export type MockPlan = z.input<typeof mockPlanSchema>;
+
+// The plan a test left, or null for the default trial. A key that does not parse is the default
+// too, like the role's
+export function mockPlan(): z.output<typeof mockPlanSchema> | null {
+  try {
+    const saved = localStorage.getItem(MOCK_PLAN_KEY);
+    if (saved === null) return null;
+    const parsed = mockPlanSchema.safeParse(JSON.parse(saved));
+    return parsed.success ? parsed.data : null;
+  } catch {
+    return null;
+  }
+}
+
+// The id of a try in the plan's `tries`, the same after every reload. The last part is the index
+// (a valid uuid: version 4, variant 8)
+export function mockPaymentId(index: number): string {
+  return `5e1b0c3a-2d4f-4a6b-8c7d-${String(index).padStart(12, '0')}`;
+}
+
 export function meIn(
   workspace: Workspace,
   companyName: string,
```

- **The plan is a preset in `localStorage`**, like the role a test signs in with (`MOCK_ROLE_KEY`, step 21a). The
  handlers run inside the page, so they read the page's storage, and a test writes it before the app starts. Nothing
  in the app reads this key.
- **No key means a trial with 12 days left.** Everything is on and no banner shows, so every test of the earlier
  steps sees the app exactly as before step 24. 12 and not 14: the banner starts at 7 days, and a default near
  that edge would make the old tests depend on the clock.
- **Dates are "days from now"**, never fixed dates. A fixed date would turn a trial into read only on the day the
  calendar passes it, and every test would fail that morning. A negative number is a plan that ended that long ago:
  `-2` is inside the 7 grace days (past due), `-10` is read only.
- **`features` and `limits` replace what the plan gives**, so a test can switch one flag off without inventing a
  plan for it. `z.partialRecord` lets a test name only the limit it changes; the others stay the plan's.
- **`tries` are the payments that did not pay.** They get fixed ids from `mockPaymentId()`, so a test can open
  `/billing?payment=<id>` straight away. A paid payment is never a try: the mock makes it itself, as the one that
  bought the days running now. A paid try in the list could contradict the plan's own dates.
- **A key that does not parse is the default**, like the role's: a stale key from an older test must not break
  `pnpm dev:mock` for a person.

### The plan, the catalog and the quote

```ts
import {
  addPeriod,
  BILLING_FAKE_GATEWAY_APP_PATH,
  type BillingCheckout,
  type BillingCheckoutInput,
  type BillingChoice,
  billingChangeOf,
  billingChargeOf,
  type BillingCurrent,
  type BillingItem,
  billingLinesOf,
  type BillingQuote,
  type BillingUsage,
  combineEntitlements,
  compareMoney,
  type EntitlementSource,
  GRACE_DAYS,
  hasFeature,
  isZeroMoney,
  judgePlanCoupon,
  limitOf,
  monthlyRankOf,
  PLAN_LIMIT_KEYS,
  type PlanCouponRule,
  type PlanEntitlement,
  planFeatureOf,
  type PlanFlagKey,
  type PlanInterval,
  type PlanLimitKey,
  type PlanPrice,
  type PublicPlan,
  type PublicPlanCatalog,
  type RouteDef,
  runsWhenReadOnly,
  subscriptionStatus,
  type SubscriptionPayment,
  type SubscriptionPeriodKind,
  subtractMoney,
  sumMoney,
  TRIAL_DAYS,
  TRIAL_ENTITLEMENTS,
  unusedCredit,
  type WorkspacePlan,
} from '@omnivo/contracts';

import { API_URL } from '../lib/api';
import { mockPaymentId, mockPlan, OWNER } from './fixtures';
import { MockProblem, problem } from './mock';
import { isOpen } from './people-data';
import type { WorkspaceData } from './workspace-data';

// Step 24c: the workspace's plan and its payments, for the banner, the locks, the limit lines and
// the two billing pages. The quote uses the contracts' own rules (billingChangeOf,
// billingLinesOf, judgePlanCoupon, billingChargeOf, unusedCredit), so the mock's prices and start
// dates are the API's. What it does not do: the gateway. A real payment page posts the browser to
// the API's return path, a navigation MSW never sees, and the page reload that follows starts the
// mock afresh anyway (handlers.ts keeps nothing across a reload). A ৳0 payment needs no gateway
// and is paid here at once; the round trip through SSLCommerz is the real API's, tried in 24c.6.

const DAY_MS = 24 * 60 * 60 * 1000;
// The release the website shows now, as the console would have published it
const RELEASE = 3;
const RELEASED_AT = '2026-11-20T04:00:00.000Z';
// How long the pretend worker takes to draw a receipt: long enough to see "Preparing the receipt…"
const RECEIPT_DELAY_MS = 1_500;

// ---------------------------------------------------------------------------------------------
// The catalog: the website's cards, and what each product gives (the release's entitlements,
// which the public answer leaves out)

interface MockProduct {
  card: PublicPlan;
  entitlements: PlanEntitlement[];
}

function prices(month: string | null, year: string | null): PlanPrice[] {
  const list: PlanPrice[] = [];
  if (month !== null) {
    list.push({ id: crypto.randomUUID(), interval: 'month', currency: 'BDT', amount: month });
  }
  if (year !== null) {
    list.push({ id: crypto.randomUUID(), interval: 'year', currency: 'BDT', amount: year });
  }
  return list;
}

function limits(values: Record<PlanLimitKey, number | null>): PlanEntitlement[] {
  return PLAN_LIMIT_KEYS.map((key) => ({ key, limit: values[key] }));
}

const flag = (key: PlanFlagKey): PlanEntitlement => ({ key, limit: null });

// In the website's order: the Free plan, the two that can be bought, "Talk to us", then the
// add-ons. Starter has the POS and nothing else, so a test on it sees every other lock
const PRODUCTS: readonly MockProduct[] = [
  {
    card: {
      code: 'free',
      type: 'plan',
      name: { en: 'Free', bn: 'ফ্রি' },
      audience: { en: 'One shop trying Omnivo', bn: 'Omnivo চালিয়ে দেখা একটা দোকান' },
      bullets: [{ en: 'Accounts, stock and sales', bn: 'হিসাব, স্টক আর বিক্রি' }],
      badge: null,
      highlight: false,
      contactSales: false,
      prices: prices('0.00', null),
    },
    entitlements: limits({
      'limit.users': 2,
      'limit.branches': 1,
      'limit.pos_registers': 0,
      'limit.invoices_per_month': 50,
    }),
  },
  {
    card: {
      code: 'starter',
      type: 'plan',
      name: { en: 'Starter', bn: 'স্টার্টার' },
      audience: { en: 'A shop or a small depot', bn: 'একটা দোকান বা ছোট ডিপো' },
      bullets: [
        { en: 'Point of sale', bn: 'পয়েন্ট অফ সেল' },
        { en: '5 users, 1 branch', bn: '৫ জন user, ১টা শাখা' },
      ],
      badge: null,
      highlight: false,
      contactSales: false,
      prices: prices('1500.00', '15000.00'),
    },
    entitlements: [
      flag('feature.pos'),
      ...limits({
        'limit.users': 5,
        'limit.branches': 1,
        'limit.pos_registers': 1,
        'limit.invoices_per_month': 500,
      }),
    ],
  },
  {
    card: {
      code: 'growth',
      type: 'plan',
      name: { en: 'Growth', bn: 'গ্রোথ' },
      audience: {
        en: 'Distributors and factories with a few branches',
        bn: 'কয়েকটা শাখার distributor আর কারখানা',
      },
      bullets: [
        { en: 'Purchase, approvals and the online shop', bn: 'কেনাকাটা, approval আর অনলাইন শপ' },
        { en: '15 users, 3 branches', bn: '১৫ জন user, ৩টা শাখা' },
      ],
      badge: { en: 'Most chosen', bn: 'সবচেয়ে বেশি নেওয়া' },
      highlight: true,
      contactSales: false,
      prices: prices('3500.00', '35000.00'),
    },
    entitlements: [
      flag('feature.purchase'),
      flag('feature.pos'),
      flag('feature.approvals'),
      flag('feature.storefront'),
      flag('feature.scheduled_reports'),
      ...limits({
        'limit.users': 15,
        'limit.branches': 3,
        'limit.pos_registers': 3,
        'limit.invoices_per_month': null,
      }),
    ],
  },
  {
    card: {
      code: 'enterprise',
      type: 'plan',
      name: { en: 'Enterprise', bn: 'এন্টারপ্রাইজ' },
      audience: { en: 'Groups of companies', bn: 'একাধিক কোম্পানির গ্রুপ' },
      bullets: [{ en: 'Everything, with no limit', bn: 'সবকিছু, কোনো সীমা ছাড়া' }],
      badge: null,
      highlight: false,
      contactSales: true,
      prices: [],
    },
    entitlements: TRIAL_ENTITLEMENTS.map((row) => ({ ...row })),
  },
  {
    card: {
      code: 'extra_users',
      type: 'addon',
      name: { en: 'Five more users', bn: 'আরও পাঁচজন user' },
      audience: { en: 'On top of the plan', bn: 'plan-এর উপরে' },
      bullets: [],
      badge: null,
      highlight: false,
      contactSales: false,
      prices: prices('500.00', '5000.00'),
    },
    entitlements: [{ key: 'limit.users', limit: 5 }],
  },
  {
    card: {
      code: 'extra_branch',
      type: 'addon',
      name: { en: 'One more branch', bn: 'আরও একটা শাখা' },
      audience: { en: 'On top of the plan', bn: 'plan-এর উপরে' },
      bullets: [],
      badge: null,
      highlight: false,
      contactSales: false,
      // Only by the month: a yearly choice leaves it out (the plans page's rule)
      prices: prices('800.00', null),
    },
    entitlements: [{ key: 'limit.branches', limit: 1 }],
  },
];

export function publicCatalog(): PublicPlanCatalog {
  return {
    release: RELEASE,
    publishedAt: RELEASED_AT,
    preview: false,
    products: PRODUCTS.map((product) => product.card),
  };
}

function productOf(code: string): MockProduct {
  const product = PRODUCTS.find((candidate) => candidate.card.code === code);
  if (product === undefined) throw new Error(`The mock catalog has no product ${code}`);
  return product;
}

// The platform's coupons (24d makes them in the console). One of each answer the plans page shows:
// a first payment at half price, a free first month (a ৳0 payment, with no gateway), one that has
// ended, and one for another plan
const COUPONS: readonly PlanCouponRule[] = [
  {
    code: 'LAUNCH50',
    kind: 'percent',
    value: '50',
    startsAt: null,
    endsAt: null,
    maxUses: null,
    uses: 0,
    planCodes: [],
    duration: 'first_payment',
    months: null,
  },
  {
    code: 'FIRSTMONTH',
    kind: 'percent',
    value: '100',
    startsAt: null,
    endsAt: null,
    maxUses: null,
    uses: 0,
    planCodes: [],
    duration: 'first_months',
    months: 1,
  },
  {
    code: 'EID2026',
    kind: 'percent',
    value: '20',
    startsAt: new Date('2026-03-25T00:00:00Z'),
    endsAt: new Date('2026-04-05T00:00:00Z'),
    maxUses: null,
    uses: 0,
    planCodes: [],
    duration: 'first_payment',
    months: null,
  },
  {
    code: 'GROWTH1000',
    kind: 'amount',
    value: '1000',
    startsAt: null,
    endsAt: null,
    maxUses: null,
    uses: 0,
    planCodes: ['growth'],
    duration: 'first_payment',
    months: null,
  },
];

// ---------------------------------------------------------------------------------------------
// The subscription

// A payment as the mock keeps it: the answer, and what only the server knows (the gateway's
// transaction id, how many months of its coupon it took, when its receipt is drawn)
interface MockPayment {
  payment: SubscriptionPayment;
  tranId: string | null;
  couponMonths: number;
  receiptReadyAt: number | null;
}

interface MockSubscription {
  periodKind: SubscriptionPeriodKind;
  // null in the trial
  planCode: string | null;
  // null in the trial and on the Free plan
  interval: PlanInterval | null;
  addons: Map<string, number>;
  periodStartedAt: Date;
  accessEndsAt: Date | null;
  graceEndsAt: Date | null;
  chosenPlanCode: string | null;
  // A test's flags and limits in place of the plan's (fixtures.ts → MOCK_PLAN_KEY), until a payment
  // changes the plan
  override: { features?: PlanFlagKey[]; limits?: Partial<Record<PlanLimitKey, number | null>> };
  nextPaymentId: string | null;
  paymentsOff: boolean;
  // Newest first
  payments: MockPayment[];
  // The last receipt number given
  receipts: number;
}

// One subscription per workspace, made the first time it is read. A reload starts it again, like
// the rest of the mock
const subscriptions = new Map<string, MockSubscription>();

export function subscriptionOf(tenantId: string): MockSubscription {
  let subscription = subscriptions.get(tenantId);
  if (subscription === undefined) {
    subscription = seed(new Date());
    subscriptions.set(tenantId, subscription);
  }
  settleReceipts(subscription);
  return subscription;
}

function graceOf(end: Date): Date {
  return new Date(end.getTime() + GRACE_DAYS * DAY_MS);
}

// interval earlier than `at` (addPeriod backwards), for a paid period that ends `at`
function periodBefore(at: Date, interval: PlanInterval): Date {
  const result = new Date(at.getTime());
  result.setUTCMonth(result.getUTCMonth() - (interval === 'month' ? 1 : 12));
  return result;
}

function seed(now: Date): MockSubscription {
  const plan = mockPlan();
  const periodKind = plan?.periodKind ?? 'trial';
  const ends = new Date(now.getTime() + (plan?.endsInDays ?? 12) * DAY_MS);
  const subscription: MockSubscription = {
    periodKind,
    planCode:
      periodKind === 'trial'
        ? null
        : periodKind === 'free'
          ? 'free'
          : (plan?.planCode ?? 'starter'),
    interval: periodKind === 'paid' ? (plan?.interval ?? 'month') : null,
    addons: new Map(),
    periodStartedAt:
      periodKind === 'trial'
        ? new Date(ends.getTime() - TRIAL_DAYS * DAY_MS)
        : periodKind === 'paid'
          ? periodBefore(ends, plan?.interval ?? 'month')
          : new Date(now.getTime() - 30 * DAY_MS),
    accessEndsAt: periodKind === 'free' ? null : ends,
    graceEndsAt: periodKind === 'free' ? null : graceOf(ends),
    chosenPlanCode: plan?.chosenPlanCode ?? null,
    override: {
      ...(plan?.features !== undefined && { features: plan.features }),
      ...(plan?.limits !== undefined && { limits: plan.limits }),
    },
    nextPaymentId: null,
    paymentsOff: plan?.paymentsOff ?? false,
    payments: [],
    receipts: 0,
  };

  // The payment that bought the paid days running now, so the table has it and an upgrade has
  // unused days to take off. Its receipt was drawn long ago
  if (periodKind === 'paid' && subscription.planCode !== null && subscription.interval !== null) {
    const bought = madePayment({
      planCode: subscription.planCode,
      interval: subscription.interval,
      kind: 'start',
      startsAt: subscription.periodStartedAt,
      endsAt: ends,
      createdAt: subscription.periodStartedAt,
    });
    payInto(subscription, bought, subscription.periodStartedAt);
    bought.payment.appliedAt = subscription.periodStartedAt.toISOString();
    bought.receiptReadyAt = 0;
    subscription.payments.push(bought);

    // A paid period waiting: decision 52, the access runs on to its end at once
    if (plan?.next === true) {
      const next = madePayment({
        planCode: subscription.planCode,
        interval: subscription.interval,
        kind: 'renew',
        startsAt: ends,
        endsAt: addPeriod(ends, subscription.interval),
        createdAt: new Date(now.getTime() - DAY_MS),
      });
      payInto(subscription, next, new Date(now.getTime() - DAY_MS));
      next.receiptReadyAt = 0;
      subscription.payments.unshift(next);
      subscription.nextPaymentId = next.payment.id;
      subscription.accessEndsAt = new Date(next.payment.endsAt);
      subscription.graceEndsAt = graceOf(new Date(next.payment.endsAt));
    }
  }

  // The tries that did not pay, newest first, an hour apart, for the plan the workspace has (or
  // Growth in the trial and on the Free plan, the plan most people try first)
  const tried = subscription.periodKind === 'paid' ? subscription.planCode : 'growth';
  (plan?.tries ?? []).forEach((status, index) => {
    const createdAt = new Date(now.getTime() - (index + 1) * 60 * 60 * 1000);
    const made = madePayment(
      {
        planCode: tried ?? 'growth',
        interval: subscription.interval ?? 'month',
        kind: subscription.periodKind === 'paid' ? 'renew' : 'start',
        startsAt: subscription.accessEndsAt ?? createdAt,
        endsAt: addPeriod(subscription.accessEndsAt ?? createdAt, subscription.interval ?? 'month'),
        createdAt,
      },
      mockPaymentId(index),
    );
    made.payment.status = status;
    subscription.payments.splice(index, 0, made);
  });
  return subscription;
}

// The days running now, and whether a period waits: what the rules need
function currentOf(subscription: MockSubscription, now: Date): BillingCurrent {
  const plan = subscription.planCode === null ? null : productOf(subscription.planCode);
  return {
    periodKind: subscription.periodKind,
    status: subscriptionStatus(subscription, now),
    planCode: subscription.planCode,
    interval: subscription.interval,
    planRank:
      plan === null || subscription.periodKind !== 'paid' ? null : monthlyRankOf(plan.card.prices),
    addons: subscription.addons,
    periodStartedAt: subscription.periodStartedAt,
    accessEndsAt: subscription.accessEndsAt,
    hasNextPeriod: subscription.nextPaymentId !== null,
  };
}

// What the plan and the add-ons give, as the API combines them, then the test's override
function entitlementsOf(subscription: MockSubscription) {
  const sources: EntitlementSource[] = [
    {
      type: 'plan',
      quantity: 1,
      entitlements:
        subscription.planCode === null
          ? TRIAL_ENTITLEMENTS
          : productOf(subscription.planCode).entitlements,
    },
    ...[...subscription.addons].map(([code, quantity]) => ({
      type: productOf(code).card.type,
      quantity,
      entitlements: productOf(code).entitlements,
    })),
  ];
  const combined = combineEntitlements(sources);
  const { features, limits: changed } = subscription.override;
  return {
    features: features ?? combined.features,
    limits: { ...combined.limits, ...changed },
  };
}

function findPayment(subscription: MockSubscription, id: string): MockPayment {
  const found = subscription.payments.find((candidate) => candidate.payment.id === id);
  // Another workspace's payment, or an id typed by hand: the API's 404
  if (found === undefined) throw new MockProblem(404, 'not_found');
  return found;
}

// GET /billing/plan: every member's app reads it (the banner, the locks, the limits)
export function workspacePlanOf(subscription: MockSubscription, now: Date): WorkspacePlan {
  const plan = subscription.planCode === null ? null : productOf(subscription.planCode);
  const next =
    subscription.nextPaymentId === null
      ? null
      : findPayment(subscription, subscription.nextPaymentId).payment;
  return {
    status: subscriptionStatus(subscription, now),
    periodKind: subscription.periodKind,
    plan: plan === null ? null : { code: plan.card.code, name: plan.card.name },
    interval: subscription.interval,
    accessEndsAt: subscription.accessEndsAt?.toISOString() ?? null,
    graceEndsAt: subscription.graceEndsAt?.toISOString() ?? null,
    chosenPlanCode: subscription.chosenPlanCode,
    entitlements: entitlementsOf(subscription),
    nextPeriod:
      next === null ? null : { plan: next.plan, interval: next.interval, startsAt: next.startsAt },
    serverTime: now.toISOString(),
  };
}

// GET /billing/usage: what each limit counts, the way the API counts it (24a decision 12)
export function usageOf(
  data: WorkspaceData,
  subscription: MockSubscription,
  now: Date,
): BillingUsage {
  const entitlements = entitlementsOf(subscription);
  // This month in the workspace's own time zone: "2026-12" (en-CA writes the year first)
  const invoiceMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: data.settings.timezone,
    year: 'numeric',
    month: '2-digit',
  }).format(now);
  const used: Record<PlanLimitKey, number> = {
    'limit.users': data.people.members.length + data.people.invitations.filter(isOpen).length,
    'limit.branches': data.branches.filter((branch) => branch.archivedAt === null).length,
    'limit.pos_registers': data.pos.registers.filter((register) => register.archivedAt === null)
      .length,
    'limit.invoices_per_month': data.billing.invoices.filter(
      (invoice) => invoice.status === 'posted' && invoice.date.startsWith(invoiceMonth),
    ).length,
  };
  return {
    items: PLAN_LIMIT_KEYS.map((key) => ({
      key,
      used: used[key],
      limit: limitOf(entitlements, key),
    })),
    invoiceMonth,
  };
}

// ---------------------------------------------------------------------------------------------
// The plan's guard (the API's EntitlementGuard, with the contracts' lists)

// handlers.ts runs this before every mocked route (mock.ts → setRouteGate). Like the API: only a
// member's routes, read only first (paying opens both), then the flag of a route that starts work
export function planRefusal(subscription: MockSubscription, route: RouteDef): Response | null {
  if (route.auth !== 'bearer') return null;
  const feature = planFeatureOf(route);
  if (route.method === 'GET' && feature === undefined) return null;
  if (subscriptionStatus(subscription, new Date()) === 'read_only' && !runsWhenReadOnly(route)) {
    return problem(423, 'workspace_read_only');
  }
  if (feature !== undefined && !hasFeature(entitlementsOf(subscription), feature)) {
    return problem(403, 'plan_feature_missing', undefined, { feature });
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// The quote and the checkout

interface Priced {
  quote: BillingQuote;
  discount: string;
  couponMonths: number;
}

// A product of the catalog with its price for the interval, or the API's 422 that names it
function pricedProduct(
  code: string,
  types: readonly PublicPlan['type'][],
  interval: PlanInterval,
): { product: MockProduct; price: PlanPrice } {
  const product = PRODUCTS.find(
    (candidate) => candidate.card.code === code && types.includes(candidate.card.type),
  );
  const price = product?.card.prices.find((candidate) => candidate.interval === interval);
  if (product === undefined || product.card.contactSales || price === undefined) {
    throw new MockProblem(422, 'billing_plan_unavailable', undefined, { code });
  }
  return { product, price };
}

function priceChoice(subscription: MockSubscription, choice: BillingChoice, now: Date): Priced {
  const plan = pricedProduct(choice.planCode, ['plan'], choice.interval);
  const addons = choice.addons.map((addon) => ({
    ...pricedProduct(addon.code, ['addon', 'module'], choice.interval),
    quantity: addon.quantity,
  }));
  if (isZeroMoney(plan.price.amount) && addons.length > 0) {
    throw new MockProblem(422, 'billing_addons_free_plan');
  }
  const current = currentOf(subscription, now);
  const change = billingChangeOf(
    current,
    {
      planCode: plan.product.card.code,
      interval: choice.interval,
      planRank: monthlyRankOf(plan.product.card.prices) ?? plan.price.amount,
      addons: new Map(addons.map((addon) => [addon.product.card.code, addon.quantity])),
    },
    now,
  );
  if (!change.ok) throw new MockProblem(409, change.problem);

  const items: BillingItem[] = [{ ...plan, quantity: 1 }, ...addons].map(
    ({ product, price, quantity }) => ({
      code: product.card.code,
      type: product.card.type,
      name: product.card.name,
      quantity,
      unitPrice: price.amount,
    }),
  );
  const lines = billingLinesOf(items, choice.interval, change.kind, current, now);
  const subtotal = sumMoney(lines.map((line) => line.amount));

  const paid = subscription.payments.filter((made) => made.payment.status === 'paid');
  let coupon: BillingQuote['coupon'] = null;
  let couponProblem: BillingQuote['couponProblem'] = null;
  let discount = '0';
  let couponMonths = 0;
  if (choice.couponCode !== null) {
    const code = choice.couponCode;
    const judged = judgePlanCoupon(
      COUPONS.find((candidate) => candidate.code === code),
      {
        planCode: choice.planCode,
        interval: choice.interval,
        kind: change.kind,
        subtotal,
        now,
        paidBefore: paid.length > 0,
        monthsUsed: paid
          .filter((made) => made.payment.couponCode === code)
          .reduce((sum, made) => sum + made.couponMonths, 0),
      },
    );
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
              ({ payment }) =>
                payment.appliedAt !== null &&
                Date.parse(payment.startsAt) >= subscription.periodStartedAt.getTime() &&
                Date.parse(payment.endsAt) > now.getTime(),
            )
            .map(({ payment }) => ({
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
      release: RELEASE,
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
    discount,
    couponMonths,
  };
}

// The API asks for its store first: without one, even the quote is 503 (the page then shows the
// prices it has and no Pay)
function assertPaymentsOn(subscription: MockSubscription): void {
  if (subscription.paymentsOff) throw new MockProblem(503, 'billing_payments_off');
}

export function quoteFor(subscription: MockSubscription, choice: BillingChoice): BillingQuote {
  assertPaymentsOn(subscription);
  return priceChoice(subscription, choice, new Date()).quote;
}

// 20 upper-case letters and digits, like the API's newTranId (billingTranIdSchema)
function newTranId(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function madePayment(
  from: {
    planCode: string;
    interval: PlanInterval;
    kind: SubscriptionPayment['kind'];
    startsAt: Date;
    endsAt: Date;
    createdAt: Date;
  },
  id: string = crypto.randomUUID(),
): MockPayment {
  const plan = productOf(from.planCode);
  const amount = plan.card.prices.find((price) => price.interval === from.interval)?.amount ?? '0';
  return {
    payment: {
      id,
      status: 'started',
      kind: from.kind,
      method: 'sslcommerz',
      release: RELEASE,
      plan: { code: plan.card.code, name: plan.card.name },
      interval: from.interval,
      lines: [
        {
          code: plan.card.code,
          type: 'plan',
          name: plan.card.name,
          interval: from.interval,
          quantity: 1,
          unitPrice: amount,
          amount,
          prorated: false,
        },
      ],
      subtotal: amount,
      discount: '0',
      couponCode: null,
      credit: '0',
      total: amount,
      startsAt: from.startsAt.toISOString(),
      endsAt: from.endsAt.toISOString(),
      paidAt: null,
      appliedAt: null,
      paidWith: null,
      receipt: null,
      createdAt: from.createdAt.toISOString(),
      createdBy: { id: OWNER.id, name: OWNER.fullName },
    },
    tranId: newTranId(),
    couponMonths: 0,
    receiptReadyAt: null,
  };
}

// A receipt number with no gap per fiscal year (July – June): OMN-2026-27-00001
function receiptNumber(subscription: MockSubscription, at: Date): string {
  subscription.receipts += 1;
  const year = at.getUTCMonth() >= 6 ? at.getUTCFullYear() : at.getUTCFullYear() - 1;
  const next = String((year + 1) % 100).padStart(2, '0');
  return `OMN-${String(year)}-${next}-${String(subscription.receipts).padStart(5, '0')}`;
}

// The payment says paid, with its receipt number; the pretend worker draws the PDF a moment later
function payInto(subscription: MockSubscription, made: MockPayment, at: Date): void {
  made.payment.status = 'paid';
  made.payment.paidAt = at.toISOString();
  made.payment.receipt = { number: receiptNumber(subscription, at), download: null };
  made.receiptReadyAt = Date.now() + RECEIPT_DELAY_MS;
}

// The worker's receipt job, finished on the first read after its delay (like settleExports)
function settleReceipts(subscription: MockSubscription): void {
  for (const made of subscription.payments) {
    const { receipt } = made.payment;
    // Only a paid payment has a receipt; one with its PDF already drawn is done
    if (receipt?.download !== null || made.receiptReadyAt === null) continue;
    if (Date.now() < made.receiptReadyAt) continue;
    receipt.download = {
      url: `${API_URL}/mock-storage/receipts/${receipt.number}.pdf`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };
  }
}

// A paid payment's days start counting (the API's applyPayment): a period's payment replaces the
// plan, its days and its add-ons; an add-ons payment only adds to them
function applyPayment(subscription: MockSubscription, made: MockPayment, now: Date): void {
  const { payment } = made;
  const addons = payment.lines.filter((line) => line.type !== 'plan');
  if (payment.kind === 'addons') {
    for (const line of addons) {
      subscription.addons.set(line.code, (subscription.addons.get(line.code) ?? 0) + line.quantity);
    }
  } else {
    const free = isZeroMoney(payment.lines[0]?.unitPrice ?? '0');
    const end = new Date(payment.endsAt);
    subscription.periodKind = free ? 'free' : 'paid';
    subscription.planCode = payment.plan.code;
    subscription.interval = free ? null : payment.interval;
    subscription.periodStartedAt = new Date(payment.startsAt);
    subscription.accessEndsAt = free ? null : end;
    subscription.graceEndsAt = free ? null : graceOf(end);
    subscription.nextPaymentId = null;
    subscription.addons = new Map(addons.map((line) => [line.code, line.quantity]));
    // The plan bought is what the workspace has now, not the test's flags
    subscription.override = {};
  }
  payment.appliedAt = now.toISOString();
}

// Where a paid payment's days go (the API's placementOf, for the payments this mock pays: ৳0
// ones, made a moment ago from a fresh quote, so "nowhere" cannot happen here)
function settlePaid(subscription: MockSubscription, made: MockPayment, now: Date): void {
  const { payment } = made;
  const end = subscription.accessEndsAt;
  const running = subscription.periodKind !== 'free' && end !== null && now < end;
  if (payment.kind === 'addons') {
    applyPayment(subscription, made, now);
    return;
  }
  const waits =
    running &&
    (payment.kind === 'renew' ||
      payment.kind === 'downgrade' ||
      (payment.kind === 'start' && subscription.periodKind === 'trial'));
  if (!waits) {
    payment.startsAt = now.toISOString();
    payment.endsAt = addPeriod(now, payment.interval).toISOString();
    applyPayment(subscription, made, now);
    return;
  }
  // The period waits; decision 52: the access runs on to its end at once (not for the Free plan)
  payment.startsAt = end.toISOString();
  payment.endsAt = addPeriod(end, payment.interval).toISOString();
  subscription.nextPaymentId = payment.id;
  if (!isZeroMoney(payment.lines[0]?.unitPrice ?? '0')) {
    subscription.accessEndsAt = new Date(payment.endsAt);
    subscription.graceEndsAt = graceOf(new Date(payment.endsAt));
  }
}

// POST /billing/checkout. The quote again, the total the person saw, then a payment. A total of ৳0
// is paid at once; any other opens the fake gateway's page in the app, as the API's FakeGateway
// does (its address is the app's own, so the mock builds it from the page's origin)
export function checkout(
  subscription: MockSubscription,
  input: BillingCheckoutInput,
): BillingCheckout {
  assertPaymentsOn(subscription);
  const now = new Date();
  const { quote, discount, couponMonths } = priceChoice(subscription, input, now);
  if (quote.couponProblem !== null) {
    throw new MockProblem(422, quote.couponProblem, { couponCode: [quote.couponProblem] });
  }
  if (compareMoney(input.total, quote.total) !== 0) {
    throw new MockProblem(409, 'billing_quote_changed');
  }
  const plan = productOf(input.planCode);
  const free = isZeroMoney(quote.total);
  const made: MockPayment = {
    payment: {
      id: crypto.randomUUID(),
      status: 'started',
      kind: quote.kind,
      method: free ? 'none' : 'sslcommerz',
      release: quote.release,
      plan: { code: plan.card.code, name: plan.card.name },
      interval: input.interval,
      lines: quote.lines,
      subtotal: quote.subtotal,
      discount,
      couponCode: quote.coupon?.code ?? null,
      credit: quote.credit,
      total: quote.total,
      startsAt: quote.startsAt,
      endsAt: quote.endsAt,
      paidAt: null,
      appliedAt: null,
      paidWith: null,
      receipt: null,
      createdAt: now.toISOString(),
      createdBy: { id: OWNER.id, name: OWNER.fullName },
    },
    tranId: free ? null : newTranId(),
    couponMonths,
    receiptReadyAt: null,
  };
  subscription.payments.unshift(made);
  if (free) {
    payInto(subscription, made, now);
    settlePaid(subscription, made, now);
    return { payment: made.payment, url: null };
  }
  const url = new URL(BILLING_FAKE_GATEWAY_APP_PATH, window.location.origin);
  url.search = new URLSearchParams({ tranId: made.tranId ?? '', amount: quote.total }).toString();
  return { payment: made.payment, url: url.toString() };
}

// GET /billing/payments(/:id). The list newest first; the handler pages it
export function paymentsOf(subscription: MockSubscription): SubscriptionPayment[] {
  return subscription.payments.map((made) => made.payment);
}

export function paymentOf(subscription: MockSubscription, id: string): SubscriptionPayment {
  return findPayment(subscription, id).payment;
}

// POST /billing/payments/:id/check. The API asks the gateway by the try's transaction id; the fake
// gateway keeps no table and knows no try that way (FakeGateway.find), so a started try stays
// started, as it does on a development server
export function checkPayment(subscription: MockSubscription, id: string): SubscriptionPayment {
  assertPaymentsOn(subscription);
  return findPayment(subscription, id).payment;
}
```

- **The catalog** is one list with both halves of each product: the card the website shows (`PublicPlan`) and what
  the product gives (its entitlements). The public answer leaves the entitlements out, but the mock needs them to
  answer `GET /billing/plan` after a plan changes. Starter has only the POS, so a test on Starter sees every other
  lock. "One more branch" has no yearly price, so the plans page's rule (an add-on with no price for the interval is
  left out) is reached too.
- **The coupons** give one of each answer the plans page shows: half off, a free first month (a total of ৳0, which
  needs no gateway), one that ended in April, and one for another plan. Their dates are fixed on purpose: EID2026
  must stay ended whatever day the tests run.
- **The quote uses the contracts' rules**, not a copy of them: `billingChangeOf()`, `billingLinesOf()`,
  `judgePlanCoupon()`, `unusedCredit()` and `billingChargeOf()`. So the mock's prices, start dates and refusals are
  the API's (`priceChoice()` mirrors `billing-quote.ts`). A hand-written price table would drift the first time a
  rule changes in 24d.
- **`seed()`** builds the subscription from the preset the first time a workspace's plan is read. A paid preset gets
  the payment that bought its days, already applied, so an upgrade has unused days to take off and the payments
  table is never empty for a paid plan. `next: true` adds a renewal that waits, and moves the access to its end at
  once, as 24b's decision 52 does on the real server.
- **`entitlementsOf()`** combines the plan and the add-ons with the API's own `combineEntitlements()`, then lays the
  test's override on top. The override is cleared when a payment changes the plan: what was bought is what the
  workspace has from then on.
- **`usageOf()`** counts the way 24a counts: members plus open invitations, branches and registers not archived,
  invoices posted this month in the workspace's time zone. The month comes from `Intl.DateTimeFormat('en-CA')`,
  which writes `2026-12`, the same shape as an invoice's date, so `startsWith()` compares them.
- **`planRefusal()`** is the API's `EntitlementGuard` with the same lists from `gating.ts`, in the same order: only
  member routes, reads need nothing, read only first (paying opens both), then the flag. So a test of read only gets
  the API's own `423 workspace_read_only`, and the app shows the same words it shows on a real server.
- **`checkout()`** asks for the quote again, refuses a coupon that was not taken (422) and a total that is not the
  one shown (409), like the API. A total of ৳0 is paid at once and placed with the same rule as 24b's
  `placementOf()`: in the trial it waits for the trial's end. Any other total answers the fake gateway's page in the
  app, built from `BILLING_FAKE_GATEWAY_APP_PATH` and the page's own origin, as the API's `FakeGateway` builds it
  from `APP_ORIGIN`. The router's comment (part 4) promised that the mock uses the constant, so a renamed route
  fails the paying test.
- **The receipt's PDF comes 1.5 seconds after the payment** (`settleReceipts()`, like the mock's exports). That is
  long enough for the table to show "Preparing the receipt…" and look again by itself, which is the part 4 poll a
  test should see working.
- **`checkPayment()` changes nothing.** The API's `check` asks the gateway by the transaction id, and the fake
  gateway keeps no table, so it never knows a try that way (`FakeGateway.find()` answers "none"). The mock does the
  same, so a started try stays started, as on a development server.
- **What the mock does not do: the gateway's return.** SSLCommerz's page (and the test payment page) posts the
  browser to the API's return path. That is a navigation, which MSW's service worker never sees, and the page load
  that follows would start the mock afresh anyway: its data lives in the page's memory. So the round trip through
  the gateway is the real API's, tried in part 6 ("Try it"). The tests stop at the test payment page's form and check
  what it would post.

### The plan's guard before every route

```diff
@@ -12,10 +12,21 @@ const ON = {
   DELETE: http.delete,
 } satisfies Record<HttpMethod, typeof http.get>;
 
+// Step 24c: a check that runs before every route's own handler, like the API's global guards. The
+// plan's guard (subscription-data.ts → planRefusal) is set by handlers.ts, which knows the workspace
+// signed in; this file stays free of the mock's data. null = the route's handler answers
+type RouteGate = (route: RouteDef) => Response | null;
+let gate: RouteGate = () => null;
+
+export function setRouteGate(next: RouteGate): void {
+  gate = next;
+}
+
 // চুক্তির method আর path থেকেই MSW-এর handler — URL হাতে লেখা হয় না, তাই চুক্তির path বদলালে
 // mock-ও সাথে সাথে বদলায়। MSW-ও Nest-এর মতো ":id" লেখে, রূপান্তর লাগে না
 export function mock(route: RouteDef, resolver: HttpResponseResolver): HttpHandler {
-  return ON[route.method](`${API_URL}${route.path}`, resolver);
+  // Read when the request comes, not when the handler is made: the gate is set after the handlers
+  return ON[route.method](`${API_URL}${route.path}`, (info) => gate(route) ?? resolver(info));
 }
 
 // data-র টাইপ চুক্তির response থেকে (ভুল ফিল্ড = compile error), আর runtime-এ schema দিয়ে
```

`mock()` builds every handler from a route of the contracts, so it is the one place that sees each route before its
handler runs, like the API's global guards. The guard itself needs the workspace that is signed in, which only
`handlers.ts` knows, so `mock.ts` holds only a slot (`setRouteGate()`) and stays free of the mock's data. The gate is
read when a request comes, not when the handler is built: the handlers are built before `handlers.ts` sets it.

### The routes

```diff
@@ -55,7 +55,7 @@ import {
   toDocumentFile,
   toDocumentShare,
 } from './document-output-data';
-import { mock, MockProblem, problem, readBody, readQuery, reply } from './mock';
+import { mock, MockProblem, problem, readBody, readQuery, reply, setRouteGate } from './mock';
 import {
   allocateCreditNote,
   assertCreditNotePosted,
@@ -274,6 +274,18 @@ import {
   toPayout,
   voidPayout,
 } from './storefront-payout-data';
+import {
+  checkout,
+  checkPayment,
+  paymentOf,
+  paymentsOf,
+  planRefusal,
+  publicCatalog,
+  quoteFor,
+  subscriptionOf,
+  usageOf,
+  workspacePlanOf,
+} from './subscription-data';
 import {
   findProduct,
   IMPORT_DELAY_MS,
@@ -565,6 +577,19 @@ function shopOrderData(permission: PermissionKey): WorkspaceData {
   return current();
 }
 
+// Step 24c: the plan's guard runs before every route (mock.ts), as the API's EntitlementGuard runs
+// after its other guards: for the workspace signed in now, read when the request comes
+setRouteGate((route) => planRefusal(subscriptionOf(workspace.tenantId), route));
+
+// Step 24c: the pay routes and the usage ask for core.billing.manage, like the API's guard. GET
+// /billing/plan asks for nothing: every member's app reads it
+function billingSubscription() {
+  if (!me().permissions.includes('core.billing.manage')) {
+    throw new MockProblem(403, 'permission_missing');
+  }
+  return subscriptionOf(workspace.tenantId);
+}
+
 // The audit row of a move (the API's move()): the shop's number, the status before and after, and
 // the reason a member typed when cancelling
 function recordShopMove(
@@ -6989,4 +7014,109 @@ export const handlers = [
       return reply(routes.storefrontCoupons.restoreCoupon, toCoupon(data, coupon));
     }),
   ),
+
+  // --- Step 24c: the plan and paying for it (subscription-data.ts) --------------------------------
+
+  mock(routes.billing.plan, () =>
+    reply(routes.billing.plan, workspacePlanOf(subscriptionOf(workspace.tenantId), new Date())),
+  ),
+
+  mock(
+    routes.billing.usage,
+    guarded(async () => {
+      const subscription = billingSubscription();
+      await delay();
+      return reply(routes.billing.usage, usageOf(current(), subscription, new Date()));
+    }),
+  ),
+
+  // The website's plans: public, the same answer for everyone
+  mock(routes.publicPlans.plans, async () => {
+    await delay();
+    return reply(routes.publicPlans.plans, publicCatalog());
+  }),
+
+  mock(
+    routes.billingPayments.quote,
+    guarded(async ({ request }) => {
+      const subscription = billingSubscription();
+      const body = await readBody(routes.billingPayments.quote.body, request);
+      await delay();
+      return reply(routes.billingPayments.quote, quoteFor(subscription, body));
+    }),
+  ),
+
+  // The member's payment goes to the workspace's own audit log, like the API's: started, and paid
+  // at once when nothing was to pay
+  mock(
+    routes.billingPayments.checkout,
+    guarded(async ({ request }) => {
+      const subscription = billingSubscription();
+      const body = await readBody(routes.billingPayments.checkout.body, request);
+      await delay();
+      const made = checkout(subscription, body);
+      const { payment } = made;
+      const data = current();
+      record(
+        data,
+        'subscription_payment.started',
+        'subscription_payment',
+        payment.id,
+        diff(
+          {},
+          {
+            plan: payment.plan.code,
+            interval: payment.interval,
+            kind: payment.kind,
+            total: payment.total,
+          },
+        ),
+      );
+      if (payment.status === 'paid') {
+        record(
+          data,
+          'subscription_payment.paid',
+          'subscription_payment',
+          payment.id,
+          diff(
+            {},
+            {
+              receiptNo: payment.receipt?.number ?? null,
+              total: payment.total,
+              method: payment.method,
+            },
+          ),
+        );
+      }
+      return reply(routes.billingPayments.checkout, made);
+    }),
+  ),
+
+  mock(
+    routes.billingPayments.list,
+    guarded(({ request }) => {
+      const subscription = billingSubscription();
+      const query = readQuery(routes.billingPayments.list.query, request);
+      return reply(routes.billingPayments.list, pageOf(paymentsOf(subscription), query));
+    }),
+  ),
+
+  mock(
+    routes.billingPayments.get,
+    guarded(({ params }) => {
+      const subscription = billingSubscription();
+      const { paymentId } = routes.billingPayments.get.params.parse(params);
+      return reply(routes.billingPayments.get, paymentOf(subscription, paymentId));
+    }),
+  ),
+
+  mock(
+    routes.billingPayments.check,
+    guarded(async ({ params }) => {
+      const subscription = billingSubscription();
+      const { paymentId } = routes.billingPayments.check.params.parse(params);
+      await delay();
+      return reply(routes.billingPayments.check, checkPayment(subscription, paymentId));
+    }),
+  ),
 ];
```

- `setRouteGate()` reads `workspace` when each request comes, so after a switch to another workspace, or a new one
  from sign-up, the guard reads that workspace's plan.
- `billingSubscription()` asks for `core.billing.manage`, like the API's `PermissionGuard`. `GET /billing/plan` does
  not: every member's app reads it for the banner and the locks.
- `GET /public/v1/plans` answers anyone, signed in or not, as the real one does.
- The checkout writes the workspace's own audit rows, `subscription_payment.started` and, for a ৳0 payment,
  `subscription_payment.paid`, with the same fields as the API. A member's payment is the workspace's business
  (24b), so the Audit log page shows it in mock mode too.
- `delay()` on the reads that take time on a real server (the usage, the plans, the quote, the checkout, the check),
  so the pages' loading lines are seen and a test never passes only because the answer was instant.

### The test helpers

```diff
@@ -10,7 +10,9 @@ import {
   MOCK_NO_SHOP_ORDERS_KEY,
   MOCK_NO_SHOP_PAYOUTS_KEY,
   MOCK_NO_VAT_MONTH_KEY,
+  MOCK_PLAN_KEY,
   MOCK_ROLE_KEY,
+  type MockPlan,
   type MockRole,
   OWNER,
   WORKSPACES,
@@ -245,6 +247,7 @@ const MODULE_OF_LINK: Record<string, string | null> = {
   'Scheduled emails': 'Reports',
   Team: 'Setup',
   Roles: 'Setup',
+  'Plan and billing': 'Setup',
   'Approval levels': 'Setup',
   'Custom fields': 'Setup',
   'POS registers': 'Setup',
@@ -358,6 +361,18 @@ export async function actAs(page: Page, role: MockRole): Promise<void> {
   );
 }
 
+// Step 24c: the workspace's plan for this test (fixtures.ts → MOCK_PLAN_KEY), left before the app
+// starts like a role. Without it every workspace is in its trial with 12 days left (no banner,
+// nothing locked), as the tests of the earlier steps expect
+export async function withPlan(page: Page, plan: MockPlan): Promise<void> {
+  await page.addInitScript(
+    ([key, value]) => {
+      localStorage.setItem(key, value);
+    },
+    [MOCK_PLAN_KEY, JSON.stringify(plan)] as const,
+  );
+}
+
 // A real PNG of one grey colour, for a photo or picture upload (step 26g; shared with 26h's
 // pictures). The mock decodes it in the browser like the
 // image job does with sharp, so its size decides: 200 pixels or more on each side is a photo the
```

`withPlan()` writes the preset with `addInitScript`, so it is in place before the app's first request, and stays for
every reload in the test. "Plan and billing" goes into `MODULE_OF_LINK`, so `openFromNav()` opens Setup first.

### The tests

```ts
import type { Page } from '@playwright/test';

import { mockPaymentId } from '../src/mocks/fixtures.js';
import {
  actAs,
  expect,
  expectNoSideScroll,
  listItem,
  openFromNav,
  openModule,
  pinAnswered,
  readOnlyItem,
  test,
  toastShown,
  waitForCopy,
  withPlan,
} from './helpers.js';

// Step 24c: the workspace's plan on the screen. The mock's plan comes from withPlan()
// (src/mocks/subscription-data.ts): its catalog has Free (৳0), Starter (৳1,500 a month or ৳15,000
// a year, the POS only), Growth (৳3,500 or ৳35,000, everything, highlighted), Enterprise ("Talk to
// us") and two add-ons; its coupons are LAUNCH50 (half the first payment), FIRSTMONTH (a free
// first month), EID2026 (ended in April) and GROWTH1000 (Growth only). The real gateway is not
// here: SSLCommerz's page posts the browser to the API, which MSW never sees, so a test stops at
// the test payment page's form. The round trip through it is the real API's (24c.6).

const PLAN_REGION = { name: 'Plan' } as const;

// A day as the app writes it ("15 Dec 2026"), for sentences that name one
const DAY = String.raw`\d{1,2} [A-Z][a-z]{2} \d{4}`;

async function openPlans(page: Page): Promise<void> {
  await openFromNav(page, 'Plan and billing');
  await page
    .getByRole('link', { name: /^(Choose a plan|Change plan|Pay for the next period)$/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a plan' })).toBeVisible();
}

// The price card on the right (under the plans on a phone): a card is a section with no name of
// its own, so it is found by its title
function quote(page: Page) {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'What you pay' }) });
}

async function applyCoupon(page: Page, code: string): Promise<void> {
  await page.getByLabel('Coupon').fill(code);
  await page.getByRole('button', { name: 'Apply' }).click();
}

test('the trial’s banner counts its last days and leads to the plans', async ({ page }) => {
  // 4.5 days: the banner counts whole days, rounded up
  await withPlan(page, { periodKind: 'trial', endsInDays: 4.5 });
  await page.goto('/');
  const banner = page.getByRole('region', PLAN_REGION);
  await expect(banner).toContainText(new RegExp(`Your free trial ends in 5 days, on ${DAY}\\.`));
  await pinAnswered(page);
  await banner.getByRole('link', { name: 'Choose a plan' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a plan' })).toBeVisible();
  // The banner stays on every page until the plan is paid
  await expect(banner).toBeVisible();
  await expectNoSideScroll(page);
});

test('no banner while the trial has more than 7 days, or when the next period is paid', async ({
  page,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 2, next: true });
  await page.goto('/');
  await openFromNav(page, 'Plan and billing');
  // The paid period waiting is on the plan card, so nobody is asked to pay twice
  await expect(
    page.getByText(new RegExp(`Then Starter, By the month, from ${DAY}\\. Already paid\\.`)),
  ).toBeVisible();
  await expect(page.getByRole('region', PLAN_REGION)).toHaveCount(0);
});

test('someone who cannot pay is told to ask an owner, with no link', async ({ page }) => {
  await withPlan(page, { periodKind: 'trial', endsInDays: 2 });
  await actAs(page, { name: 'Sales officer', permissions: ['sales.customer.manage'] });
  await page.goto('/');
  const banner = page.getByRole('region', PLAN_REGION);
  await expect(banner).toContainText('Your free trial ends in 2 days');
  await expect(banner).toContainText('Ask a workspace owner to choose a plan.');
  await expect(banner.getByRole('link')).toHaveCount(0);
});

test('a plan that ended asks to pay, and the days start at once', async ({ page }) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: -2 });
  await page.goto('/');
  const banner = page.getByRole('region', PLAN_REGION);
  await expect(banner).toContainText(
    new RegExp(`Your plan ended on ${DAY}\\. Pay by ${DAY} to keep working`),
  );
  await pinAnswered(page);
  await banner.getByRole('link', { name: 'Pay now' }).click();
  // The plan it had is chosen first, and nothing is left to wait for
  await expect(page.getByRole('radio', { name: 'Choose Starter' })).toBeChecked();
  await expect(quote(page)).toContainText('Starts now.');
  await expect(quote(page).getByRole('button', { name: 'Pay ৳1,500' })).toBeEnabled();
});

test('a read-only workspace refuses new work with the API’s words', async ({ page }) => {
  // No branch limit, so the button is not held back by Starter's one branch: the API refuses
  await withPlan(page, {
    periodKind: 'paid',
    planCode: 'starter',
    endsInDays: -10,
    limits: { 'limit.branches': null },
  });
  await page.goto('/');
  await expect(page.getByRole('region', PLAN_REGION)).toContainText(
    new RegExp(`This workspace is read only since ${DAY}\\.`),
  );
  await openFromNav(page, 'Branches');
  await page.getByRole('button', { name: 'Add branch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add branch' });
  await dialog.getByLabel('Code').fill('MYM');
  await dialog.getByLabel('Name').fill('Mymensingh sales office');
  await dialog.getByRole('button', { name: 'Add branch' }).click();
  await expect(
    dialog.getByText('This workspace is read only because its plan has ended.'),
  ).toBeVisible();
});

test('a plan without purchase locks its links and pages, and keeps what was started', async ({
  page,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 200 });
  await page.goto('/');
  await pinAnswered(page);
  await openModule(page, 'Buy');
  await expect(
    page
      .getByRole('navigation')
      .getByRole('link', { name: /^Purchase orders\s*, not in your plan$/ }),
  ).toBeVisible();

  await openFromNav(page, 'Purchase orders');
  await expect(
    page.getByText(
      'Purchase: requisitions, orders and bills is not in your plan. What was started here can still be opened and finished.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'See plans' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New purchase order' })).toHaveCount(0);

  // A page that only sets the feature up has nothing to do without it
  await openFromNav(page, 'Approval levels');
  await expect(page.getByText('Approvals is not in your plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('without the POS in the plan, the counter opens no register', async ({ page }) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: 200, features: [] });
  await page.goto('/');
  await waitForCopy(page);
  await pinAnswered(page);
  await openModule(page, 'Sell');
  await page
    .getByRole('navigation')
    .getByRole('link', { name: /^POS\b/ })
    .first()
    .click();
  await expect(page.getByText('The point of sale is not in your plan')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use this register' })).toHaveCount(0);
});

test('at the plan’s limit, the button waits and the line says why', async ({ page }) => {
  // The garments workspace has three active branches
  await withPlan(page, {
    periodKind: 'paid',
    planCode: 'starter',
    endsInDays: 200,
    limits: { 'limit.branches': 3 },
  });
  await page.goto('/');
  await openFromNav(page, 'Branches');
  await expect(page.getByText('3 of 3 branches')).toBeVisible();
  await expect(page.getByText('Full. Archive a branch to add another.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add branch' })).toBeDisabled();

  // Archiving one frees a place at once
  await listItem(page, /Chattogram depot/).click();
  await page
    .getByRole('dialog', { name: 'Edit CTG' })
    .getByRole('button', { name: 'Archive' })
    .click();
  await toastShown(page, 'Chattogram depot archived');
  await expect(page.getByText('2 of 3 branches')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add branch' })).toBeEnabled();
});

test('the plans page prices each choice and opens the test payment page', async ({ page }) => {
  await page.goto('/');
  await openFromNav(page, 'Plan and billing');
  await expect(page.getByText('Free trial', { exact: true })).toBeVisible();
  await expect(page.getByText('No payments yet')).toBeVisible();
  await expectNoSideScroll(page);

  await page.getByRole('link', { name: 'Choose a plan' }).click();
  // Nothing named at sign-up and no plan yet: the highlighted one is chosen first. In the trial
  // the paid days start when the trial ends (24b B1)
  await expect(page.getByRole('radio', { name: 'Choose Growth' })).toBeChecked();
  await expect(quote(page)).toContainText(new RegExp(`Starts when the trial ends, on ${DAY}\\.`));
  await expect(quote(page).getByRole('button', { name: 'Pay ৳3,500' })).toBeVisible();
  // "Talk to us" and the Free plan can't be chosen here
  await expect(page.getByRole('radio', { name: 'Choose Enterprise' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Choose Free' })).toHaveCount(0);

  await page.getByText('By the year', { exact: true }).click();
  await expect(quote(page).getByRole('button', { name: 'Pay ৳35,000' })).toBeVisible();
  await page.getByText('Starter', { exact: true }).click();
  await expect(quote(page).getByRole('button', { name: 'Pay ৳15,000' })).toBeVisible();

  // A coupon that has ended: the price stays without it, and Pay waits until it is removed
  await applyCoupon(page, 'eid2026');
  await expect(quote(page).getByText('This coupon can’t be used today.')).toBeVisible();
  await expect(quote(page).getByRole('button', { name: /^Pay / })).toBeDisabled();
  await page.getByRole('button', { name: 'Remove the coupon' }).click();

  await applyCoupon(page, 'LAUNCH50');
  // The coupon is a line of the quote, with what it takes off
  await expect(quote(page).getByText('Coupon LAUNCH50')).toBeVisible();
  await expect(quote(page).getByText('−৳7,500')).toBeVisible();
  await expectNoSideScroll(page);
  await quote(page).getByRole('button', { name: 'Pay ৳7,500' }).click();

  // The API's fake gateway answers the app's own test page; the mock does the same
  await expect(page).toHaveURL(/\/billing\/test-payment\?tranId=[A-Z0-9]{20}&amount=7500/);
  await expect(page.getByRole('heading', { name: 'Test payment' })).toBeVisible();
  const tranId = new URL(page.url()).searchParams.get('tranId') ?? '';
  // One real form to the API's return path, as SSLCommerz's page posts; each button is its answer
  const form = page.locator('form');
  await expect(form).toHaveAttribute(
    'action',
    'http://localhost:3000/public/v1/billing/sslcommerz/return',
  );
  await expect(form.locator('input[name="tran_id"]')).toHaveValue(tranId);
  await expect(page.getByRole('button', { name: 'Pay ৳7,500' })).toHaveAttribute(
    'value',
    // The address says 7500.0000; the router reads it as a number, so the page sends 7500, which
    // the API compares as money (compareMoney), not as text
    `FAKE_${tranId}_7500`,
  );
  await expect(page.getByRole('button', { name: 'Fail the payment' })).toHaveAttribute(
    'value',
    `FAKE_${tranId}_FAILED`,
  );
  await expect(page.getByRole('button', { name: 'Cancel the payment' })).toHaveAttribute(
    'value',
    `FAKE_${tranId}_CANCELLED`,
  );
});

test('a free first month changes the plan with no gateway', async ({ page }) => {
  await page.goto('/');
  await openPlans(page);
  await page.getByText('Starter', { exact: true }).click();
  await applyCoupon(page, 'FIRSTMONTH');
  await expect(quote(page).getByText('Coupon FIRSTMONTH')).toBeVisible();
  await expect(quote(page).getByText('−৳1,500')).toBeVisible();
  await quote(page).getByRole('button', { name: 'Change the plan' }).click();

  await toastShown(page, new RegExp(`Your plan is changed\\. Starter starts ${DAY}\\.`));
  await expect(page).toHaveURL(/\/billing\?payment=/);
  await expect(
    page.getByText(
      'Paid. Receipt OMN-2026-27-00001 was emailed to you and every owner of the workspace.',
    ),
  ).toBeVisible();
  // Paid in the trial: the trial's days run on, and Starter waits for them (24b B1). The trial
  // still ends on the day Starter starts, though the access now runs to Starter's end (decision 52)
  const next = page.getByText(
    new RegExp(`Then Starter, By the month, from ${DAY}\\. Already paid\\.`),
  );
  await expect(next).toBeVisible();
  const starts = new RegExp(`from (${DAY})`).exec((await next.textContent()) ?? '')?.[1] ?? '';
  await expect(page.getByText(`The trial ends on ${starts}.`)).toBeVisible();
  const row = readOnlyItem(page, /Starter · By the month/);
  await expect(row).toContainText('Paid');
  await expect(row).toContainText(new RegExp(`Starts ${DAY}`));
  // The receipt's PDF comes from the worker a moment later; the table looks again by itself
  await expect(row.getByRole('link', { name: 'Download OMN-2026-27-00001' })).toBeVisible();
});

test('back from the gateway, each answer has its notice', async ({ page }) => {
  await withPlan(page, {
    periodKind: 'paid',
    planCode: 'starter',
    endsInDays: 20,
    tries: ['failed', 'started'],
  });
  await page.goto(`/billing?payment=${mockPaymentId(0)}`);
  await expect(page.getByText('The payment did not go through.')).toBeVisible();
  await expect(readOnlyItem(page, /Starter · By the month/).first()).toContainText('Failed');

  // "Try again" opens the plans with the choice of the try that failed
  await pinAnswered(page);
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page).toHaveURL(new RegExp(`/billing/plans\\?from=${mockPaymentId(0)}`));
  await expect(page.getByRole('radio', { name: 'Choose Starter' })).toBeChecked();

  // Still started: the page asks the gateway once, and says it is checking. The fake gateway knows
  // no try by its transaction id, so it stays started, as on a development server
  const check = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url().endsWith(`/${mockPaymentId(1)}/check`),
  );
  await page.goto(`/billing?payment=${mockPaymentId(1)}`);
  await check;
  await expect(
    page.getByRole('status').filter({ hasText: 'Checking the payment with SSLCommerz…' }),
  ).toBeVisible();

  // Another workspace's payment, or an id typed by hand
  await page.goto('/billing?payment=0b9e6f52-7d1a-4c3e-9f8b-2a6d4e1c5b70');
  await expect(page.getByText('This payment is not in this workspace.')).toBeVisible();
});

test('a server with no SSLCommerz store shows no Pay', async ({ page }) => {
  await withPlan(page, { periodKind: 'trial', paymentsOff: true });
  await page.goto('/');
  await openPlans(page);
  await expect(quote(page)).toContainText('Paying is not open yet');
  await expect(quote(page).getByRole('button', { name: /^Pay / })).toHaveCount(0);
});

test('a form on the device saves nothing while the kept plan is read only', async ({
  page,
  context,
}) => {
  await withPlan(page, { periodKind: 'paid', planCode: 'starter', endsInDays: -10 });
  await page.goto('/');
  await waitForCopy(page);
  await expect(page.getByRole('region', PLAN_REGION)).toBeVisible();
  await context.setOffline(true);
  await openFromNav(page, 'Customers');
  await page.getByRole('button', { name: 'Add customer' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New customer' })).toBeVisible();
  await expect(
    page.getByText("This workspace is read only, so this device can't save new work."),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save on this device' })).toHaveCount(0);
  await context.setOffline(false);
});

test('sign-up sends the plan the website’s button named', async ({ page }) => {
  await page.goto('/');
  await waitForCopy(page);
  await page
    .getByRole('button', { name: /Farhana Rahman/ })
    .or(page.getByRole('button', { name: 'Account' }))
    .filter({ visible: true })
    .click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('link', { name: 'Create a workspace' }).click();
  await expect(page).toHaveURL(/\/sign-up$/);
  // The website's button opens /sign-up?plan=growth. A reload would start the mock signed in
  // again, so the address changes in the page, the way the router's own history does
  await page.evaluate(() => {
    // The router's own entry state is kept (the DOM types it as any)
    const state: unknown = window.history.state;
    window.history.replaceState(state, '', '/sign-up?plan=growth');
    window.dispatchEvent(new PopStateEvent('popstate', { state }));
  });
  await expect(page).toHaveURL(/\/sign-up\?plan=growth$/);

  await page.getByLabel('Company name').fill('Karim Knitwear Ltd.');
  await page.getByLabel('Full name').fill('Karim Uddin');
  await page.getByLabel('Work email').fill('karim@karimknitwear.com');
  await page.getByLabel('Password').fill('Ashulia-knit-2026');
  const sent = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/auth/sign-up'),
  );
  await page.getByRole('button', { name: 'Create workspace' }).click();
  // unknown, not the any Playwright types it as: only its shape is checked
  const body: unknown = (await sent).postDataJSON();
  expect(body).toMatchObject({ plan: 'growth' });
});
```

- **The banner**: 4.5 days left says "5 days" (whole days, rounded up), and its link opens the plans. A plan paid two
  days before its end with the next period waiting has no banner, and the plan card says the next period is paid.
  Someone without `core.billing.manage` reads "Ask a workspace owner…" and gets no link. A plan that ended asks to
  pay, and the plans page starts on the plan the workspace had, starting now.
- **Read only** is checked through the API's answer, not a disabled button (C11): the branch dialog sends, the mock's
  guard answers 423, and the dialog shows the words from `errors.workspace_read_only`. The test lifts Starter's
  branch limit first; without that, the limit line would disable the button before the API was ever asked.
- **The locks**: a link's accessible name ends with ", not in your plan". The browser puts a space before the comma,
  because the label and the hidden words are two separate boxes in the link, so the test allows it. The purchase
  orders page says
  what can still be finished and hides "New purchase order", the approval levels page is the locked state, and the
  POS shows its own locked state in the place of the register chooser.
- **The limit line**: three active branches on a limit of three disable "Add branch" with the line that says why,
  and archiving one frees the place at once (the line counts the page's own list).
- **The plans page**: the highlighted plan is chosen first in the trial and starts at the trial's end; "Talk to us"
  and Free can't be chosen; the year and Starter change the price; an ended coupon is refused with its words and
  Pay waits; LAUNCH50 takes half off. Pay ends on the test payment page, and the test checks what its form would
  post: the API's return path, the transaction, and each button's `val_id`.
- **A free first month** goes through the whole page with no gateway: the toast, the paid notice with its receipt
  number, the next period on the plan card, the "Starts …" pill, and the receipt's link once the pretend worker has
  drawn it. It also checks the first fix below: the trial still ends on the day Starter starts.
- **Back from the gateway**: a failed try's notice and "Try again" (the plans page starts on that try's plan), a
  started try that asks `check` once and says it is checking, and a payment of another workspace.
- **No store on the server** shows "Paying is not open yet" and no Pay. **The device**: offline, with the kept plan
  read only, the new customer form has no save button (C11). **Sign-up** sends the plan of `/sign-up?plan=growth`
  (C15). The mock starts signed in on every page load, so the test changes the address inside the page with the
  History API, which the router listens to, instead of loading it.
- Not tested in the browser: "Check again" after a minute of asking (it needs 15 answers 4 seconds apart; a fake
  clock does not move the mock's network delays), and `409 billing_quote_changed` (the mock's prices never move
  between the quote and the checkout). Both are in part 4's code and the API's own tests.

### Two fixes from the tests

```diff
@@ -1060,14 +1060,24 @@ const billingPlansRoute = createRoute({
 // with only the try's id and amount, and posts the answer to the API's return path itself.
 // The path is BILLING_FAKE_GATEWAY_APP_PATH (the API builds the page's address from it), written
 // out: that constant lives in billing-payments.ts, whose schemas would join the first page load.
-// the mock mode's checkout answers a url built from the constant, so the e2e test of paying (24c.5)
-// fails if the two ever differ
+// The mock mode's checkout answers a url built from the constant, so the e2e test of paying (24c.5)
+// fails if the two ever differ.
+// Step 24c.5: the router reads every search value as JSON first, so amount=7500 arrives as the
+// number 7500 (and it keeps a value this function leaves out). A number is kept as it came: made
+// text here, the router would write the address again as amount=%227500%22. The page reads both
+// values as text
+function isSearchValue(value: unknown): value is string | number {
+  return typeof value === 'string' || typeof value === 'number';
+}
+
 const billingTestPaymentRoute = createRoute({
   getParentRoute: () => rootRoute,
   path: '/billing/test-payment',
-  validateSearch: (search: Record<string, unknown>): { tranId?: string; amount?: string } => ({
-    ...(typeof search.tranId === 'string' && { tranId: search.tranId }),
-    ...(typeof search.amount === 'string' && { amount: search.amount }),
+  validateSearch: (
+    search: Record<string, unknown>,
+  ): { tranId?: string | number; amount?: string | number } => ({
+    ...(isSearchValue(search.tranId) && { tranId: search.tranId }),
+    ...(isSearchValue(search.amount) && { amount: search.amount }),
   }),
   component: lazyRouteComponent(
     () => import('./routes/billing-test-payment'),
```

```diff
@@ -25,7 +25,10 @@ const AMOUNT = /^\d{1,12}(?:\.\d{1,4})?$/;
 
 export function BillingTestPaymentPage() {
   const { t, format } = useLocale();
-  const { tranId = '', amount = '' } = useSearch({ from: '/billing/test-payment' });
+  const search = useSearch({ from: '/billing/test-payment' });
+  // Text, whatever the router made of it: amount=7500 is the number 7500 (router.tsx)
+  const tranId = String(search.tranId ?? '');
+  const amount = String(search.amount ?? '');
   const valid = billingTranIdSchema.safeParse(tranId).success && AMOUNT.test(amount);
 
   // Not for search engines: the page is reached only from a checkout, and its address changes with
```

**The test payment page broke on every real amount.** The router reads each search value as JSON first, so
`amount=7500.0000` arrives as the number 7500. Part 4's `validateSearch` kept only strings, but the router also keeps
the values it leaves out (its search is not strict), so the number still reached the page, and `moneyDecimals()`
failed on `amount.split`. The page showed the router's error instead of the form. Now `validateSearch` keeps a
number as it came, and the page turns both values into text. Turning them into text inside `validateSearch` was
tried first: the router then writes the address again as `amount=%227500%22`, because it writes a string that looks
like a number with quotes. The page sends `7500` in the `val_id`, not `7500.0000`; the API compares the amounts with
`compareMoney()`, so both mean the same.

```diff
@@ -287,6 +287,10 @@ function CurrentPlanCard({ plan }: { plan: PlanView | null }) {
   const name =
     answer.plan === null ? t('billing.current.trial') : localizedIn(answer.plan.name, language);
   const { accessEndsAt, graceEndsAt, nextPeriod } = answer;
+  // Step 24c.5: when a paid period waits, the days running now end when it starts. accessEndsAt is
+  // the end of the waiting period by then (24b decision 52), so a trial would say it ends a month
+  // late, after the plan that follows it has begun
+  const runningEndsAt = nextPeriod?.startsAt ?? accessEndsAt;
 
   // One sentence for the dates, by the status worked out now (the banner's own rule)
   let until: string;
@@ -296,12 +300,12 @@ function CurrentPlanCard({ plan }: { plan: PlanView | null }) {
     });
   } else if (status === 'past_due' && accessEndsAt !== null && graceEndsAt !== null) {
     until = t('billing.current.ended', { date: day(accessEndsAt), readOnlyDate: day(graceEndsAt) });
-  } else if (accessEndsAt === null) {
+  } else if (runningEndsAt === null) {
     until = t('billing.current.free');
   } else if (answer.periodKind === 'trial') {
-    until = t('billing.current.trialEnds', { date: day(accessEndsAt) });
+    until = t('billing.current.trialEnds', { date: day(runningEndsAt) });
   } else {
-    until = t('billing.current.paidUntil', { date: day(accessEndsAt) });
+    until = t('billing.current.paidUntil', { date: day(runningEndsAt) });
   }
 
   return (
```

**A paid trial said it ended a month late.** When a payment waits for the trial's end, 24b's decision 52 moves the
access to the end of the paid period at once (so the hourly jobs never see the days run out). The plan card read
`accessEndsAt` for "The trial ends on …", so it named a day a month after Starter had begun, right above "Then
Starter … from 15 Dec 2026". When a period waits, the days running now end when it starts, so the card uses
`nextPeriod.startsAt`. The same holds for "Paid until …" before a renewal that waits.

### The first page load's budget

```diff
@@ -52,7 +52,10 @@ const INITIAL_BUDGET = 265 * 1024;
 // listing's editor went from 149.8 to 150.8 KB without changing; the orders' own pages are 95–109 KB.
 // Cost floor: 160 KB (you chose this). The product costs route and the override fields grew the
 // route table, and the listing's editor went to 155.1 KB without changing.
-const CHUNK_BUDGET = 160 * 1024;
+// Step 24c: 165 KB (you chose this). The billing routes grew the route table, and the listing's
+// editor reached 160.0 KB in 24c.4 without changing; in 24c.5 the billing pages' new file names
+// (each chunk names the files it loads) moved it 8 bytes over.
+const CHUNK_BUDGET = 165 * 1024;
 // Step 19a: everything the service worker downloads the first time, gz (the fonts do not shrink).
 // 1.3 MB at 19a. It is downloaded once per device; a new version downloads only the files that
 // changed.
```

The first load is 260.0 of 265 KB (part 4 left it at 259.9; the router's search fix is in it). A lazy chunk failed
instead: the listing editor (`storefront-listing`) went from 160.0 to 160.008 KB, 8 bytes over, though nothing in
it changed. Each chunk names the files it loads, and those names carry a hash of their content, so a change to the
billing pages moved the gzip size of a chunk that never imports them. The budget goes to 165 KB (your choice on
2026-12-03, the same +5 as before). The real fix, loading each module's routes with its own pages, is still a step
of its own.

### Checks for this part

- `pnpm --filter @omnivo/app typecheck` (the app, its scripts, `e2e/` and the service worker).
- `cd apps/app && npx vitest run`: 304 tests (29 files); this part adds no unit test.
- `pnpm exec eslint` and `pnpm exec prettier --check` on every changed file.
- `cd apps/app && pnpm exec playwright test -c e2e/playwright.config.ts billing --workers=2`: 28 tests (14 in each
  of the two projects). With the suites closest to it (navigation, branches, team, POS): 50 tests.
- `cd apps/app && npx vite build && pnpm test:bundle-size`: first load **260.0 / 265 KB**, lazy chunks under
  165 KB (`storefront-listing` 160.0, `storefront-appearance` 159.5, `app-shell` 159.1).
- Break it on purpose: in `billing.tsx`, put `accessEndsAt` back in "The trial ends on …"; "a free first month…"
  fails on `The trial ends on 15 Dec 2026.`. In `planRefusal()`, return `null` for every route; "a read-only
  workspace…" fails, because the branch is saved. Put both back.

<!-- PART 24c.6 -->

## Part 6: Run it and check it

Every check ran once on the whole repo, in the order CI runs them, after part 5 and this part's two small changes
(next section). All of them pass. Two things need a word:

- **The unit tests:** on the first run one test in `packages/contracts` (a schema test in `purchase-orders.spec.ts`
  that takes milliseconds) hit its timeout at 123 seconds, because the real-API run of "Try it" below was building
  and running beside it on the same machine. Run again alone, all 1,959 pass.
- **Playwright (app):** 529 passed, 3 skipped on purpose and 12 failed on the first run, after 1.9 hours on a busy
  machine. Most were a 30-second test timeout; two POS shift tests on the phone found a toast ("Shift POS1-S0001 is
  open") still showing when they expected it gone. None is a billing test. Run again one at a time, by file and line,
  all 12 pass on the computer and on the phone (24 of 24).

### Two small changes

```diff
@@ -8387,12 +8387,10 @@ export const en = {
       back: 'Plan and billing',
       intervalLabel: 'Pay',
       perMonth: '{{amount}} a month',
-      perYear: '{{amount}} a year',
       // The yearly price as a month, to compare with the monthly one
       yearAsMonth: '{{amount}} a month, paid yearly',
       currentPlan: 'Your plan',
       choose: 'Choose {{name}}',
-      chosen: 'Chosen',
       noYearPrice: 'Only by the month',
       noMonthPrice: 'Only by the year',
       // A plan the team sets up with each company (contactSales)
@@ -8413,14 +8411,12 @@ export const en = {
         quantity: 'How many: {{name}}',
         add: 'Add',
         remove: 'Remove {{name}}',
-        freePlan: 'Add-ons come with a paid plan.',
       },
       coupon: {
         label: 'Coupon',
         placeholder: 'LAUNCH50',
         apply: 'Apply',
         remove: 'Remove the coupon',
-        applied: '{{code}} takes {{amount}} off',
       },
       // The price card (POST /billing/quote, 300 ms after the last change: decision C4)
       quote: {
```

```diff
@@ -7714,11 +7714,9 @@ export const bn: Messages = {
       back: 'Plan and billing',
       intervalLabel: 'টাকা দিন',
       perMonth: 'মাসে {{amount}}',
-      perYear: 'বছরে {{amount}}',
       yearAsMonth: 'মাসে {{amount}}, বছরে একবারে',
       currentPlan: 'আপনার plan',
       choose: '{{name}} বেছে নিন',
-      chosen: 'বেছে নেওয়া হয়েছে',
       noYearPrice: 'শুধু মাসিক',
       noMonthPrice: 'শুধু বার্ষিক',
       talkToUs: 'যোগাযোগ করুন',
@@ -7738,14 +7736,12 @@ export const bn: Messages = {
         quantity: 'কয়টা: {{name}}',
         add: 'যোগ করুন',
         remove: '{{name}} সরান',
-        freePlan: 'অ্যাড-অন শুধু টাকার plan-এর সাথে নেওয়া যায়।',
       },
       coupon: {
         label: 'কুপন',
         placeholder: 'LAUNCH50',
         apply: 'লাগান',
         remove: 'কুপন সরান',
-        applied: '{{code}}-এ {{amount}} কম',
       },
       quote: {
         title: 'আপনি যা দেবেন',
```

**Four words nobody shows.** Part 3 wrote the words before part 4 drew the screens, and four of them lost their place
on the way. `perYear` ("৳20,000 a year"): a yearly card shows the year's price at the KPI size and "৳1,667 a month,
paid yearly" under it, which compares better with the monthly cards. `chosen`: the chosen card is a radio button with
the brand border, and the radio says "checked" to a screen reader, so a "Chosen" label would say it twice.
`addons.freePlan`: a ৳0 plan is never chosen (C3), so the add-ons never sit under one. `coupon.applied`: the coupon
is a line in the price card ("Coupon LAUNCH50 −৳7,500"), next to the total it changes, not a sentence under the
box. Nothing checks for unused words, so they would have stayed in both files for good; a key that comes back later
is one line in each.

```diff
@@ -56,7 +56,7 @@ import {
   startsLater,
 } from '../lib/billing';
 import { useCan } from '../lib/permissions';
-import { usePlanView } from '../lib/plan';
+import { planQuery, usePlanView } from '../lib/plan';
 import {
   FEATURE_WORDS,
   LIMIT_WORDS,
@@ -269,15 +269,23 @@ function PaymentReturn({ paymentId }: { paymentId: string }) {
 function CurrentPlanCard({ plan }: { plan: PlanView | null }) {
   const { t, format, language } = useLocale();
   const timeZone = useTimeZone();
+  const tenantId = useTenantId();
+  // Step 24c.6: the shell's own query (the same key, so no second request), read here only to
+  // tell "still on its way" from "failed". Without it a failed answer on a device that keeps no
+  // copy said "Reading your plan…" for ever
+  const live = useQuery({ ...planQuery(tenantId), enabled: tenantId !== '' });
   const day = (iso: string) => format.date(planDay(iso, timeZone));
   if (plan === null) {
-    // Nothing known yet: the shell's query is still on its way (or failed)
     return (
       <Card>
         <CardHeader title={t('billing.current.title')} />
-        <p role="status" className="px-5 pt-3 pb-5 text-body-sm text-ink-3">
-          {t('billing.current.loading')}
-        </p>
+        {live.isError ? (
+          <p className="px-5 pt-3 pb-5 text-body-sm text-crit">{t('billing.current.loadFailed')}</p>
+        ) : (
+          <p role="status" className="px-5 pt-3 pb-5 text-body-sm text-ink-3">
+            {t('billing.current.loading')}
+          </p>
+        )}
       </Card>
     );
   }
```

**The plan card could wait for ever.** The fifth unused word, `current.loadFailed`, pointed at a real gap. The card
reads the plan through `usePlanView()`, which returns `null` until either the answer or the device's copy is there.
When `GET /billing/plan` failed (the API was down, or the session ended) on a device that keeps no copy yet, the
card said "Reading your plan…" for ever, while the usage card beside it said its load failed. The card now asks the
same query for its state. It is the same key as the shell's (`planQuery`), so TanStack Query sends no second request;
the card only reads `isError` from it. A failed answer shows the `crit` line, like the usage card's. While a copy is
kept, the card still shows the kept plan: the failure only matters when there is nothing to show.

### The bundle

`pnpm test:bundle-size` passed: the first load is **259.9 KB** gzipped of its 265 KB budget (part 5 left it at
260.0; the four words were in the first load, because every page's words are). The billing pages are their own
chunks: Plan and billing 105.8 KB, the plans page 88.8 KB and the test payment page 20.9 KB, each with what it shares
with other pages. The closest lazy chunks to the 165 KB budget are the listing editor (160.0), Shop appearance
(159.5) and the shell (159.1). The files the service worker keeps are 1,712.9 KB of 2,048 KB.

### Try it

24c has no migration and no new name in `.env`. It needs what 24b's "Try it" set up: the three `BILLING_STORE_*`
lines in `.env` (the fake gateway takes any value), and a published release with paid plans in the Admin console.
The steps below use 24b's example release (`growth` at ৳2,000 a month, `starter` at ৳800, the add-on `extra_users`)
and its coupon `LAUNCH20` (20% off a first payment); use your own codes and prices. Every step below was run on the
real API, the worker and the app's production build, on throwaway containers with the fake gateway (with a release
of its own: Growth at ৳2,500 and the coupon LAUNCH50).

1. Start everything:

   ```bash
   pnpm install
   pnpm dev               # the API, the worker and the apps
   ```

2. 24b's workspace has paid already, so sign up a new one from a plan link, the way the website sends people:
   `http://localhost:5173/sign-up?plan=growth`. Confirm the email (Mailpit, `http://localhost:8025`) and finish the
   setup wizard. Keep its id from `pnpm db:psql`:

   ```sql
   SELECT id, slug FROM tenants ORDER BY created_at DESC LIMIT 1;
   ```

3. The commands below change the trial's dates as the superuser. The API keeps a copy of the plan in Redis for 5
   minutes, so after each change, drop that copy (or wait 5 minutes), then reload the page:

   ```bash
   docker compose -f infra/docker/docker-compose.yml exec cache valkey-cli DEL t:<the workspace id>:plan
   ```

The banner and read only:

- [ ] A new workspace has 14 days of trial, so there is no banner. Bring the end close, in `pnpm db:psql`:

      ```sql
      UPDATE tenant_subscriptions SET access_ends_at = now() + interval '2 days',
        grace_ends_at = now() + interval '9 days' WHERE tenant_id = '<the workspace id>';
      ```

      Drop the copy and reload. Over every page: "Your free trial ends in 2 days, on …" in the `warn`
      colours, with "Choose a plan" on the right (3 days or less is `warn`; 4 to 7 days is `brand`).
- [ ] Make it read only (the trial ended 10 days ago, its 7 grace days 3 days ago):

      ```sql
      UPDATE tenant_subscriptions SET access_ends_at = now() - interval '10 days',
        grace_ends_at = now() - interval '3 days' WHERE tenant_id = '<the workspace id>';
      ```

      Drop the copy and reload. The banner is `crit`: "This workspace is read only since …". Setup → Branches → Add
      branch, type a code and a name, and save: the dialog says "This workspace is read only because its plan has
      ended." (the API's `423`; the button itself is not held back, C11). Put the 2 days back with the first
      `UPDATE`, and drop the copy again.

Choosing a plan and paying:

- [ ] Click "Choose a plan" in the banner. The plans page starts on Growth (the plan from the sign-up link). A ৳0
      plan has no radio and says the workspace moves there by itself; a `contactSales` plan says "Talk to us". The
      price card says ৳2,000 and "Starts when the trial ends, on …" with the month's dates.
- [ ] Pick Starter and click "Pay ৳800". The browser goes to the test payment page (`/billing/test-payment`, no menu
      and no sign-in): the amount, the transaction id and three buttons. Click "Fail the payment". The browser comes
      back to `/billing?payment=<id>` (the form posted to the API's return path, which answered `303`), with "The
      payment did not go through." and "Try again".
- [ ] Click "Try again": the plans page starts on Starter, from that payment (decision 81). Pick Growth, type
      `launch20` in Coupon and click Apply. The price card has "Coupon LAUNCH20 −৳400" and "Pay ৳1,600".
- [ ] Pay, then "Pay ৳1,600" on the test payment page. Back on Plan and billing: "Paid. Receipt OMN-2026-27-… was
      emailed to you and every owner of the workspace." The plan card still says Free trial, with "Then Growth, By
      the month, from … Already paid." under the trial's end; the banner is gone (a period waits, C7).
- [ ] The Payments table has two rows, newest first: Growth with Paid and a `brand` "Starts …" pill, and Starter with
      Failed. The receipt column says "Preparing the receipt…" for a few seconds, then "Download OMN-…", which opens the PDF.
      Mailpit has the receipt's email with the PDF attached.
- [ ] Open "Choose a plan" again: the price card says "A paid period already waits to start. You can buy the next
      one after it begins." and Pay is disabled (`409 billing_period_ahead`, 24b's B3).

The plan that runs:

- [ ] Start the paid month now, as the worker's sweep would at the trial's end. Move its first day to a minute ago,
      in `pnpm db:psql`:

      ```sql
      UPDATE subscription_payments SET starts_at = now() - interval '1 minute'
      WHERE id = '<the id from the address>';
      ```

      Open "Choose a plan" (its quote starts the waiting period, 24b's decision 59), then Plan and billing: the card
      says Growth, Active and "Paid until …".
- [ ] A feature Growth does not have keeps its link in the menu with a small lock, and its pages say so. In the
      throwaway run Growth had no approvals: Setup → Approval levels was "Approval levels, not in your plan" to a
      screen reader, and its page showed "Approvals is not in your plan" and no Save. In your release, look for the
      features you left out of Growth.
- [ ] Phone width (390px in the browser's device toolbar): Plan and billing and the plans page do not scroll
      sideways; the price card sits under the plans.
- [ ] Offline (the browser's Network tab, Offline): the banner and the locks stay (they come from the device's sealed
      copy), and Plan and billing says "Needs a connection".

## What comes next

- **24c.7 (on request):** the docs. `CLAUDE.md`: the design system's new parts (the plan banner, Plan and billing, the
  plans page and its price card, the test payment page, the payment pills, the lock on a menu link, the limit line
  and the locked state) and a 24c line under "A workspace's plan"; `docs/system-design.bn.md` §13.4 (the plan in the
  device's sealed copy, `nextPeriod`); `docs/build-plan.bn.md` step ২৪ (24c done; section ৯'s line stays open until
  24d).
- **On the servers:** nothing new. 24c has no migration and no new name in `.env`; the only API change (`interval`
  and `nextPeriod` in `GET /billing/plan`) adds fields, and the old app ignores them. The test payment page is in
  every build (C6), but only the fake gateway sends anyone there: production runs `sslcommerz`, so its users never
  see it. The demo keeps the fake gateway, so the demo's owners can pay on it end to end.
- **Points left for a decision:**
  - **A real payment on the SSLCommerz sandbox (24b's B12):** still not done. With the screens it is now one click
    path: once the team has a sandbox store, pay one plan from the plans page and come back to Plan and billing.
  - **Omnivo's own details on the receipt (24b's B11):** `OMNIVO_SELLER` still has placeholders.
  - **The header's button while a paid period waits in the trial:** it still says "Choose a plan" (C1: a trial
    chooses), and the plans page then says a paid period already waits, with Pay disabled. If you prefer, it can
    say "Change plan" or be hidden while `nextPeriod` is set.
  - **Team's limit line (decision 83):** it is left out when the members fill more than one page, because the page
    does not know the whole count. The usage card on Plan and billing always has it. A count from the API would
    fix it, in a later step.
  - **Lazy chunks near their budget:** the listing editor (160.0 KB), Shop appearance (159.5) and the shell (159.1)
    of 165 KB. Loading each module's routes with its own pages is still a step of its own.
- **24d:** the Admin console's Workspaces, Payments and Coupons pages, a bank transfer typed by Finance, a longer
  trial or grace, and the reminder emails.
