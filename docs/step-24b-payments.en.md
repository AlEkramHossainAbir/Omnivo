# Step 24b: Billing, part 2 — paying for a plan

> The implementation guide for "Phase 8 → Step 24", the second part, of [build-plan.bn.md](build-plan.bn.md).
> Step 24 has four parts:
>
> - **24a:** each workspace's subscription and what it gives, the trial and read only
>   ([step-24a-entitlements.en.md](step-24a-entitlements.en.md)).
> - **24b (this guide):** paying: Omnivo's own SSLCommerz page, the gateway's notice handled once, the receipt,
>   changing the plan, add-ons, and the platform's coupons at checkout. In the database and the API, with tests.
> - **24c:** the app's screens: Plan and billing, the trial and read-only banners, the locked pages, the test payment
>   page, and the plan in the device's copy.
> - **24d:** the Admin console's Workspaces, Payments and Coupons pages, a bank transfer typed by Finance, a longer
>   trial or grace, and the reminder emails.

> Every file in this guide was placed in a separate copy of the repo (on top of commit `290db75`, "24a payment wip",
> which is 24a) and checked on 2026-12-02: `pnpm dedupe --check`, `pnpm build`, `pnpm format`, the three ESLint runs,
> `pnpm typecheck`, `pnpm test` (1,924, of them 783 in `packages/contracts`, 321 in `apps/api`, 281 in `apps/app`, 274
> in `apps/shop`, 119 in `packages/sync`, 44 in `packages/auth`, 30 in `apps/admin`, 29 in `apps/website`, 22 in
> `packages/ui` and 21 in `packages/i18n`), `pnpm test:integration` on Testcontainers (1,061 in 61 files, and 1,062
> after part 6's fix), `pnpm test:tenant-leak` (220 in 31 files), `pnpm boundaries`, `pnpm test:openapi`, `pnpm
> test:bundle-size` (first load 257.2 KB gz of 260), the app's Playwright suite on a computer and on a phone (488
> passed and 3 skipped on purpose on the first run; the 25 that failed on a busy machine are not 24b's and passed
> when run again, part 6), the PWA tests (4), the shop's Playwright suite (50 passed, 2 skipped), the Admin
> console's (44) and the website's (30 passed, 2 skipped). Paying ran end to end on the fake gateway (B12): a real
> payment on the SSLCommerz sandbox is still to do. Not run: a real deploy. 24b has no screen, so "Try it" (part 6)
> pays with `curl`.

## Goal

💳 **A workspace can pay.** After 24a every workspace has a plan, a trial and an end date, but nobody can pay to move
that date. After 24b a member with `core.billing.manage` asks what a plan costs, opens Omnivo's own SSLCommerz page,
pays with bKash, Nagad or a card, and the workspace gets its days at once (or when the days it already has end). A
bigger plan starts now and the unused days of the old one are money off; a smaller one waits for the paid days to
end. Add-ons ride along with the plan, a coupon from the Omnivo team takes money off, and every payment gets a
receipt by email.

24b has no screen (that is 24c). "Try it" (part 6) pays with `curl` and the fake gateway.

## Decisions

Step 24's decisions 1–14 are in [step-24a-entitlements.en.md](step-24a-entitlements.en.md#decisions). These were
agreed for 24b before the code was written (2026-12-01):

- **B1.** Paying during the trial keeps the trial's days: the plan starts when the trial ends.
- **B2.** The "bigger" plan is the one that costs more a month. The same plan by the year instead of the month is an
  upgrade too (it starts now, with the credit).
- **B3.** Only one paid period may wait ahead. Buying another one is refused (`billing_period_ahead`).
- **B4.** A total the credit leaves between ৳0.01 and ৳9.99 is charged ৳10 (SSLCommerz's smallest payment). A total
  of ৳0 needs no gateway: the payment is paid at once.
- **B5.** Add-ons end with the plan's days. More add-ons in the middle of a period cost the share of the days left;
  fewer add-ons start when the paid days end.
- **B6.** A coupon's uses are counted when the payment is paid. Two people taking the last use at the same moment
  both keep it, because both have paid by then. A "first N months" coupon on a yearly payment gives N/12 of its
  discount.
- **B7.** Receipt numbers count per fiscal year with no gap (`OMN-2026-27-00001`). The PDF is in the workspace's
  language; the email goes to the person who paid and to every owner, with the PDF.
- **B8.** A started try nobody came back from is asked about once more after 30 minutes, then it is expired.
- **B9.** No refunds in 24b. A wrong payment is put right by Finance by hand (24d).
- **B10.** The fake gateway's page is in the app (24c). In 24b, "Try it" pays with `curl` and a fake `val_id`.
- **B11.** Omnivo's name, address and phone on the receipt are a constant with placeholders, filled in later.
- **B12.** There is no SSLCommerz sandbox account yet. Everything is checked on the fake gateway; a payment on the
  real sandbox is still to do.

My own decisions while writing the code continue 24a's numbers, from 39, and are named where they apply.

<!-- PART 24b.1 -->

## Part 1: The contracts

Everything starts in `packages/contracts`. This part teaches a route two new things (a form body and a 303 answer),
adds one money helper, and adds the billing payments file: what a person picks, what the API answers, the routes, and
the rules of what a payment buys and when it starts. It also adds the error codes and lets a read-only workspace
pay.

### Two new things a route can say

```diff
@@ -1,4 +1,4 @@
-import type { z } from 'zod';
+import { z } from 'zod';
 
 import type { PermissionKey } from './permissions.js';
 import type { StaffPermission } from './platform.js';
@@ -13,11 +13,19 @@ interface RouteBase {
   path: `/${string}`;
   // OpenAPI-র এক লাইনের বিবরণ
   summary: string;
-  status: 200 | 201 | 204;
+  // Step 24b: 303 = the answer sends the browser on (a payment gateway's return, which posts a
+  // form from the gateway's page and must end on the app). Its response is redirectSchema: the API
+  // writes the url into the Location header and sends no body
+  status: 200 | 201 | 204 | 303;
   params?: z.ZodObject;
   // querystring-এর সব মান string হয়ে আসে — সংখ্যা হলে z.coerce লাগবে
   query?: z.ZodObject;
   body?: z.ZodType;
+  // Step 24b: how the body comes. 'json' (left out) for every route the apps call. 'form' only
+  // for a payment gateway's posts (SSLCommerz posts application/x-www-form-urlencoded), and only
+  // on a 'public' route. The API refuses a form body on every other route (415), so a form on
+  // another site can never post to a route that expects the app's JSON
+  bodyType?: 'json' | 'form';
   // JSON যেমন তারের উপর যায় ঠিক তেমন (transform ছাড়া); 204 হলে z.void()
   response: z.ZodType;
 }
@@ -57,6 +65,11 @@ export function defineRoute<const R extends RouteDef>(route: R): R {
   return route;
 }
 
+// Step 24b: the response of a 303 route. The handler returns where the browser goes next; it is
+// parsed like every response, so a handler can't send someone to an address that is not a URL
+export const redirectSchema = z.object({ url: z.url() });
+export type Redirect = z.infer<typeof redirectSchema>;
+
 type Part = 'params' | 'query' | 'body';
 
 // সার্ভার যা পায়: parse-এর পরের মান (trim/lowercase/default বসানো) — z.output।
```

Until now every route took JSON and answered 200, 201 or 204. SSLCommerz does neither of those things: it sends the
person's browser back with a form post (`application/x-www-form-urlencoded`), and its own server posts the same kind
of form to our notice address (its IPN). After the return, the browser must end on the app's Plan and billing page,
so that answer is a redirect, not JSON.

**`status: 303` (decision 39).** "See other" tells the browser to go to `Location` with a GET. A 302 would also work
in browsers, but its meaning for a POST is unclear (an old browser may post again); 303 always means "now GET this".
The response of such a route is `redirectSchema`, `{ url }`. The API (part 3) writes that url into `Location` and
sends no body. Because the url still goes through the contract like every answer, a handler cannot send someone to
something that is not a URL.

**`bodyType: 'form'` (decision 39).** Left out, a body is JSON, as before, so no existing route changes. `'form'` is
for a gateway's post only, and only on a `'public'` route (a spec checks it). The API (part 3) refuses a form body on
every other route with 415 `unsupported_media_type`. This matters for safety: a browser lets any web page post a form
to any address without asking first (no CORS preflight). If every route took forms, a page on another site could post
to a public route of ours. With the type in the contract, only the two gateway routes take them.

`import type { z }` becomes `import { z }`, because `redirectSchema` is a value now.

```diff
@@ -83,23 +83,37 @@ function operation(tag: string, name: string, route: RouteDef) {
     ...(route.body && {
       requestBody: {
         required: true,
-        content: { 'application/json': { schema: jsonSchema(route.body, 'input') } },
+        // Step 24b: a payment gateway's post is a form, not JSON (http.ts bodyType)
+        content: {
+          [route.bodyType === 'form' ? 'application/x-www-form-urlencoded' : 'application/json']: {
+            schema: jsonSchema(route.body, 'input'),
+          },
+        },
       },
     }),
     responses: {
-      [String(route.status)]:
-        route.status === 204
-          ? { description: 'No content' }
-          : {
-              description: 'Success',
-              content: { 'application/json': { schema: jsonSchema(route.response, 'output') } },
-            },
+      [String(route.status)]: successResponse(route),
       // প্রতিটা error একই আকারে — তাই প্রতি status আলাদা করে না লিখে একটা default
       default: { $ref: '#/components/responses/Problem' },
     },
   };
 }
 
+// The answer a route gives when it works. A 303 has no body: the browser follows Location
+function successResponse(route: RouteDef) {
+  if (route.status === 204) return { description: 'No content' };
+  if (route.status === 303) {
+    return {
+      description: 'See other: the browser goes on to Location',
+      headers: { Location: { schema: { type: 'string', format: 'uri' } } },
+    };
+  }
+  return {
+    description: 'Success',
+    content: { 'application/json': { schema: jsonSchema(route.response, 'output') } },
+  };
+}
+
 export interface OpenApiOptions {
   version: string;
   // চলমান API যে ঠিকানায় আছে; commit করা ফাইলে থাকে না, কারণ সেটা পরিবেশ-নির্ভর
```

The OpenAPI file must say the same: a form body is `application/x-www-form-urlencoded`, and a 303 has no body, only a
`Location` header. `successResponse()` keeps the three cases in one place, instead of a nested `? :` inside the
operation.

### Money given back is cut down

```diff
@@ -133,6 +133,16 @@ export function prorateMoney(value: string, part: string, whole: string): string
   return fromUnits(divideRounded(toUnits(value) * toUnits(part), wholeUnits * PAISA) * PAISA);
 }
 
+// Step 24b: the same share, but cut DOWN to the paisa, never rounded up: the unused days of a plan
+// given back as money off (billing-payments.ts). Omnivo never gives back more than was paid, so
+// ৳1,000 with 1 of 3 days left is ৳333.33, not ৳333.34. Value, part and whole are never negative
+export function prorateMoneyDown(value: string, part: string, whole: string): string {
+  const wholeUnits = toUnits(whole);
+  if (wholeUnits <= 0n) throw new Error(`Cannot share a value over "${whole}"`);
+  // BigInt division cuts toward zero, which is down for amounts that are not negative
+  return fromUnits(((toUnits(value) * toUnits(part)) / (wholeUnits * PAISA)) * PAISA);
+}
+
 // A value cut into `count` pieces that add up to it exactly: ৳100 over 3 serial numbers is 33.33,
 // 33.33 and 33.34. The last piece takes what rounding left over.
 export function splitMoney(value: string, count: number): string[] {
```

`prorateMoney()` rounds a share half away from zero. That is right for a cost, but not for money Omnivo gives back.
When a workspace upgrades, the unused days of its old plan become credit (decision 9). If that credit were rounded up,
three upgrades could give back a paisa more than was ever paid. `prorateMoneyDown()` is the same sum with BigInt's
own division, which cuts toward zero, and that is "down" for an amount that is never negative.

### The billing payments file

```ts
import { z } from 'zod';

import { signedUrlSchema } from './attachments.js';
import type { SubscriptionPeriodKind, SubscriptionStatus } from './billing.js';
import { type ErrorCode, errorCode } from './errors.js';
import { defineRoute, redirectSchema } from './http.js';
import {
  compareMoney,
  isZeroMoney,
  multiplyMoney,
  percentOfMoney,
  prorateMoney,
  prorateMoneyDown,
  subtractMoney,
  sumMoney,
} from './money.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { planCodeSchema } from './plan-code.js';
import {
  localizedTextSchema,
  PLAN_INTERVALS,
  PLAN_PRODUCT_TYPES,
  type PlanInterval,
  type PlanProductType,
} from './plans.js';

// Step 24b: paying for a plan. A member with core.billing.manage picks a plan, its add-ons and a
// coupon; the API works out what that costs (the quote), opens Omnivo's own SSLCommerz page, and
// once the gateway says the money arrived, the subscription gets its new days.
//
// Its own file, not billing.ts: billing.ts is read by every member's app (GET /billing/plan), and
// a contracts file's top-level zod calls are never tree-shaken (24a.5's lesson). Only the Plan and
// billing page (24c) needs this one.
//
// Nothing is charged by itself (decision 2): every period is paid for by a person, before it
// starts or when it starts. The rules of what a payment buys and when it starts are the pure
// functions at the end of this file, so the API and the tests share one copy.

// ---------------------------------------------------------------------------------------------
// The numbers

// SSLCommerz takes no payment under ৳10. A payment the credit leaves between ৳0.01 and ৳9.99 is
// charged ৳10 (24b decision B4); one of ৳0 needs no gateway at all
export const BILLING_MIN_CHARGE = '10.0000';
// A started try nobody came back from is asked about once more after this, then expired (B8)
export const BILLING_PAYMENT_EXPIRE_MINUTES = 30;
// "5 more users" × 100 is already 500 more: a bigger number is a typo, not a purchase
export const BILLING_ADDON_MAX_QUANTITY = 100;
// More different add-ons than the console will ever sell at once
export const BILLING_MAX_ADDONS = 10;
// The most months a "first few months" coupon can cover: three years
export const PLAN_COUPON_MAX_MONTHS = 36;

// Where the gateway sends the browser back (its success, fail and cancel URLs all go here) and
// where its own server posts the outcome (SSLCommerz's IPN). On the API's own address: Omnivo's
// store is not a shop, and the app is static files that can't take a POST
export const BILLING_RETURN_PATH = '/public/v1/billing/sslcommerz/return';
export const BILLING_NOTICE_PATH = '/public/v1/billing/sslcommerz/notice';
// The app's Plan and billing page (24c). The return path ends there: ?payment=<id>
export const BILLING_APP_PATH = '/billing';
// The fake gateway's page in the app (24c), in place of SSLCommerz's in development and CI (B10)
export const BILLING_FAKE_GATEWAY_APP_PATH = '/billing/test-payment';

// ---------------------------------------------------------------------------------------------
// The words

// A payment's life:
// - started: the gateway's page is open; nobody came back from it yet
// - not_opened: the gateway did not open a page (it refused Omnivo's store, or did not answer)
// - paid: the money arrived. Final
// - failed / cancelled: the bank refused it, or the person pressed Cancel. A later paid answer for
//   the same try still wins (SSLCommerz sometimes says failed first)
// - expired: started, and the gateway still knew no payment for it after
//   BILLING_PAYMENT_EXPIRE_MINUTES (B8)
export const SUBSCRIPTION_PAYMENT_STATUSES = [
  'started',
  'not_opened',
  'paid',
  'failed',
  'cancelled',
  'expired',
] as const;
export type SubscriptionPaymentStatus = (typeof SUBSCRIPTION_PAYMENT_STATUSES)[number];

// What a payment does to the subscription (decision 9, 24b decisions B1–B5):
// - start: no paid days are running (the trial, the Free plan, or paid days that ended). Starts
//   now, or when the trial ends while it still runs (B1)
// - renew: the same plan, interval and add-ons again. Starts when the paid days end
// - upgrade: a bigger plan, or the same plan by the year instead of the month. Starts now; the
//   unused days of the old one are money off (credit)
// - downgrade: a smaller plan, by the month instead of the year, or fewer add-ons. Starts when the
//   paid days end
// - addons: the same plan with more add-ons. Starts now and ends with the plan's days (B5): only
//   the share of the days left is paid
export const SUBSCRIPTION_CHANGE_KINDS = [
  'start',
  'renew',
  'upgrade',
  'downgrade',
  'addons',
] as const;
export type SubscriptionChangeKind = (typeof SUBSCRIPTION_CHANGE_KINDS)[number];

// How it was paid: through SSLCommerz, not at all (a total of ৳0: a coupon or the credit covered
// it, or a ৳0 plan), or by a bank transfer that Finance typed in the console (24d)
export const SUBSCRIPTION_PAYMENT_METHODS = ['sslcommerz', 'none', 'bank_transfer'] as const;
export type SubscriptionPaymentMethod = (typeof SUBSCRIPTION_PAYMENT_METHODS)[number];

// The platform's coupons (decision 11). The console makes them in 24d; 24b takes them at checkout
// - percent: that much off what the period costs. amount: that many taka off, never more than it
// - first_payment: only on the workspace's first paid payment
// - first_months: on the first N months it pays for (B6): every monthly payment until N months had
//   it, and a yearly payment gets the share of the discount those months are of the year
export const PLAN_COUPON_KINDS = ['percent', 'amount'] as const;
export type PlanCouponKind = (typeof PLAN_COUPON_KINDS)[number];
export const PLAN_COUPON_DURATIONS = ['first_payment', 'first_months'] as const;
export type PlanCouponDuration = (typeof PLAN_COUPON_DURATIONS)[number];

// Like a shop's coupon code: letters, digits and hyphens, upper case, so "launch50" works too
export const PLAN_COUPON_CODE_MAX = 20;
export const planCouponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{2,19}$/, errorCode('billing_coupon_format'));

// Why a coupon was not taken. Error codes, so the app's words for them live in errors.*. A quote
// answers the reason and still shows the prices; a checkout with it is refused
export const BILLING_COUPON_PROBLEMS = [
  'billing_coupon_unknown',
  'billing_coupon_not_active',
  'billing_coupon_used_up',
  'billing_coupon_not_for_plan',
  'billing_coupon_used_before',
  'billing_coupon_not_for_addons',
] as const satisfies readonly ErrorCode[];
export type BillingCouponProblem = (typeof BILLING_COUPON_PROBLEMS)[number];

// The transaction id the API gives each try and SSLCommerz sends back: 20 random upper-case
// letters and digits, as the shop's (storefront.ts), so the fake gateway's val_id reads both
export const billingTranIdSchema = z.string().regex(/^[A-Z0-9]{20}$/);

// ---------------------------------------------------------------------------------------------
// What the person picks

export const billingAddonChoiceSchema = z.object({
  code: planCodeSchema,
  quantity: z.number().int().min(1).max(BILLING_ADDON_MAX_QUANTITY),
});

export const billingChoiceSchema = z.object({
  planCode: planCodeSchema,
  interval: z.enum(PLAN_INTERVALS),
  // The add-ons and modules to have from now on, with how many of each: the whole list, not what
  // to add. Leaving one out removes it when the paid days end (B5)
  addons: z
    .array(billingAddonChoiceSchema)
    .max(BILLING_MAX_ADDONS)
    .default([])
    .refine(
      (list) => new Set(list.map((addon) => addon.code)).size === list.length,
      errorCode('billing_addon_twice'),
    ),
  couponCode: planCouponCodeSchema.nullable().default(null),
});
export type BillingChoice = z.output<typeof billingChoiceSchema>;

// The checkout sends the total the person saw. When a release, a coupon's last use or the clock
// changed it since, the API refuses (billing_quote_changed) instead of charging another amount
export const billingCheckoutInputSchema = billingChoiceSchema.extend({
  total: z.string().regex(/^\d{1,15}(?:\.\d{1,4})?$/, errorCode('money_format')),
});
export type BillingCheckoutInput = z.output<typeof billingCheckoutInputSchema>;

// ---------------------------------------------------------------------------------------------
// The answers

// One thing bought. amount = quantity × unitPrice, or (prorated) its share of the days left
export const billingLineSchema = z.object({
  code: z.string(),
  type: z.enum(PLAN_PRODUCT_TYPES),
  name: localizedTextSchema,
  interval: z.enum(PLAN_INTERVALS),
  quantity: z.number().int().min(1),
  unitPrice: z.string(),
  amount: z.string(),
  prorated: z.boolean(),
});
export type BillingLine = z.infer<typeof billingLineSchema>;

export const billingQuoteSchema = z.object({
  // The release the prices come from: the newest one
  release: z.number().int().min(1),
  kind: z.enum(SUBSCRIPTION_CHANGE_KINDS),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  lines: z.array(billingLineSchema).min(1),
  subtotal: z.string(),
  coupon: z.object({ code: z.string(), discount: z.string() }).nullable(),
  // A coupon that was typed and not taken, and why; the prices are then without it
  couponProblem: z.enum(BILLING_COUPON_PROBLEMS).nullable(),
  // The unused days of the plan being replaced, taken off (an upgrade only)
  credit: z.string(),
  total: z.string(),
  // The total was raised to BILLING_MIN_CHARGE (B4)
  minimumCharge: z.boolean(),
});
export type BillingQuote = z.infer<typeof billingQuoteSchema>;

const personRefSchema = z.object({ id: z.uuid(), name: z.string() });

export const subscriptionPaymentSchema = z.object({
  id: z.uuid(),
  status: z.enum(SUBSCRIPTION_PAYMENT_STATUSES),
  kind: z.enum(SUBSCRIPTION_CHANGE_KINDS),
  method: z.enum(SUBSCRIPTION_PAYMENT_METHODS),
  release: z.number().int().min(1),
  plan: z.object({ code: z.string(), name: localizedTextSchema }),
  interval: z.enum(PLAN_INTERVALS),
  lines: z.array(billingLineSchema),
  subtotal: z.string(),
  discount: z.string(),
  couponCode: z.string().nullable(),
  credit: z.string(),
  total: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
  // When its days began to count. null while they wait for the paid days before them to end, and
  // on a payment that was never paid
  appliedAt: z.iso.datetime().nullable(),
  // The gateway's name for how it was paid ("BKASH-BKash", "VISA-Dutch Bangla")
  paidWith: z.string().nullable(),
  // From the moment it is paid. download is null until the worker has drawn the PDF
  receipt: z.object({ number: z.string(), download: signedUrlSchema.nullable() }).nullable(),
  createdAt: z.iso.datetime(),
  // null once that person's account is gone, and on a payment Finance typed (24d)
  createdBy: personRefSchema.nullable(),
});
export type SubscriptionPayment = z.infer<typeof subscriptionPaymentSchema>;

export const subscriptionPaymentPageSchema = pageOf(subscriptionPaymentSchema);
export type SubscriptionPaymentPage = z.infer<typeof subscriptionPaymentPageSchema>;

// url: the gateway's page to open. null when nothing was to pay (the payment is paid already), or
// when the gateway opened no page (status not_opened; the person tries again)
export const billingCheckoutSchema = z.object({
  payment: subscriptionPaymentSchema,
  url: z.url().nullable(),
});
export type BillingCheckout = z.infer<typeof billingCheckoutSchema>;

// What SSLCommerz posts to both paths, as form fields with its own names. Only the two ids are
// read: everything else in the post is what a browser (or a stranger) sent, so the API asks the
// gateway itself, as the shop does (shopGatewayPostSchema). On the return path a missing or
// broken tran_id still sends the browser to the Plan and billing page (the API answers 303 to
// anything), so the id is only checked there, not here
export const billingGatewayPostSchema = z.object({
  tran_id: z.string().max(64).optional(),
  val_id: z
    .string()
    .max(64)
    .optional()
    .transform((value) => (value === undefined || value.trim() === '' ? null : value.trim())),
});

export const billingNoticeAnswerSchema = z.object({ received: z.literal(true) });

const paymentParamsSchema = z.object({ paymentId: z.uuid() });

export const billingPaymentRoutes = {
  quote: defineRoute({
    method: 'POST',
    path: '/billing/quote',
    summary: 'What a plan, its add-ons and a coupon would cost now, and when the days start',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    body: billingChoiceSchema,
    response: billingQuoteSchema,
  }),
  checkout: defineRoute({
    method: 'POST',
    path: '/billing/checkout',
    summary: "Start a payment: opens Omnivo's SSLCommerz page for the quoted total",
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 201,
    body: billingCheckoutInputSchema,
    response: billingCheckoutSchema,
  }),
  list: defineRoute({
    method: 'GET',
    path: '/billing/payments',
    summary: "The workspace's payments for its plan, newest first",
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    query: pageQuerySchema,
    response: subscriptionPaymentPageSchema,
  }),
  get: defineRoute({
    method: 'GET',
    path: '/billing/payments/:paymentId',
    summary: 'One payment, with its receipt once paid',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    params: paymentParamsSchema,
    response: subscriptionPaymentSchema,
  }),
  // The return page asks this when the payment is still started: the gateway is asked again by
  // the try's transaction id (a browser that came back without the gateway's post, a notice that
  // never came)
  check: defineRoute({
    method: 'POST',
    path: '/billing/payments/:paymentId/check',
    summary: 'Ask the gateway again about a payment that is still started',
    auth: 'bearer',
    permission: 'core.billing.manage',
    status: 200,
    params: paymentParamsSchema,
    response: subscriptionPaymentSchema,
  }),
  // SSLCommerz posts the browser here, then the API sends it on to the Plan and billing page
  gatewayReturn: defineRoute({
    method: 'POST',
    path: BILLING_RETURN_PATH,
    summary: "SSLCommerz's return: settles the try, then sends the browser to the app",
    auth: 'public',
    status: 303,
    bodyType: 'form',
    body: billingGatewayPostSchema,
    response: redirectSchema,
  }),
  // SSLCommerz's own server (its IPN). Answered 200 whatever the try, so the gateway stops asking;
  // a notice that comes twice changes nothing the second time
  gatewayNotice: defineRoute({
    method: 'POST',
    path: BILLING_NOTICE_PATH,
    summary: "SSLCommerz's server-to-server notice (IPN) for a payment",
    auth: 'public',
    status: 200,
    bodyType: 'form',
    body: billingGatewayPostSchema,
    response: billingNoticeAnswerSchema,
  }),
};

// ---------------------------------------------------------------------------------------------
// The rules (pure: the API reads the rows, these decide)

// interval later than `at`, in UTC calendar months. A day the month does not have is its last day:
// 31 Jan + 1 month = 28 Feb (29 in a leap year), so a period never runs into the next month.
// UTC and not the workspace's time zone: the end is an instant, and the app shows it in the
// workspace's own time
export function addPeriod(at: Date, interval: PlanInterval): Date {
  const months = interval === 'month' ? 1 : 12;
  const result = new Date(at.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

// What a product costs a month: its month price, else its year price ÷ 12. Only to say which of
// two plans is the bigger one (B2). null = it has no price
export function monthlyRankOf(
  prices: readonly { interval: PlanInterval; amount: string }[],
): string | null {
  const month = prices.find((price) => price.interval === 'month');
  if (month !== undefined) return month.amount;
  const year = prices.find((price) => price.interval === 'year');
  return year === undefined ? null : prorateMoney(year.amount, '1', '12');
}

// The subscription as the rules need it
export interface BillingCurrent {
  periodKind: SubscriptionPeriodKind;
  status: SubscriptionStatus;
  planCode: string | null;
  // The interval paid for; null in the trial and on a free plan
  interval: PlanInterval | null;
  // monthlyRankOf the plan now (from what it was bought at); null in the trial
  planRank: string | null;
  addons: ReadonlyMap<string, number>;
  periodStartedAt: Date;
  accessEndsAt: Date | null;
  // A paid period already waits to start (B3)
  hasNextPeriod: boolean;
}

export interface BillingTarget {
  planCode: string;
  interval: PlanInterval;
  planRank: string;
  addons: ReadonlyMap<string, number>;
}

export type BillingChange =
  | { ok: true; kind: SubscriptionChangeKind; startsAt: Date; endsAt: Date }
  | { ok: false; problem: 'billing_period_ahead' | 'billing_nothing_to_buy' };

function addonsChange(
  from: ReadonlyMap<string, number>,
  to: ReadonlyMap<string, number>,
): 'same' | 'more' | 'fewer' {
  let more = false;
  for (const [code, quantity] of from) {
    if ((to.get(code) ?? 0) < quantity) return 'fewer';
  }
  for (const [code, quantity] of to) {
    if (quantity > (from.get(code) ?? 0)) more = true;
  }
  return more ? 'more' : 'same';
}

// What a payment for `target` does, and when its days start (decision 9, B1–B5)
export function billingChangeOf(
  current: BillingCurrent,
  target: BillingTarget,
  now: Date,
): BillingChange {
  // B3: one paid period ahead at most. Anything bought now would have to fit around it
  if (current.hasNextPeriod) return { ok: false, problem: 'billing_period_ahead' };

  const fromNow = (kind: SubscriptionChangeKind): BillingChange => ({
    ok: true,
    kind,
    startsAt: now,
    endsAt: addPeriod(now, target.interval),
  });

  // The Free plan never ends; choosing it again buys nothing
  if (current.periodKind === 'free') {
    if (current.planCode === target.planCode && target.addons.size === 0) {
      return { ok: false, problem: 'billing_nothing_to_buy' };
    }
    return fromNow('start');
  }

  const end = current.accessEndsAt;
  const running = end !== null && now < end;
  // B1: paying during the trial keeps the trial's days; the plan starts when they end
  if (current.periodKind === 'trial') {
    return running
      ? { ok: true, kind: 'start', startsAt: end, endsAt: addPeriod(end, target.interval) }
      : fromNow('start');
  }
  // Paid days that ended (the grace days, or read only): nothing is left to wait for
  if (!running || current.planRank === null || current.interval === null) return fromNow('start');

  const atEnd = (kind: SubscriptionChangeKind): BillingChange => ({
    ok: true,
    kind,
    startsAt: end,
    endsAt: addPeriod(end, target.interval),
  });

  // B2: the bigger plan is the one that costs more a month
  const rank = compareMoney(target.planRank, current.planRank);
  if (rank > 0) return fromNow('upgrade');
  if (rank < 0) return atEnd('downgrade');
  if (target.interval !== current.interval) {
    return target.interval === 'year' ? fromNow('upgrade') : atEnd('downgrade');
  }
  // Another plan at the same price: it may lack something the workspace uses now, so it waits
  // for the paid days to end, like a smaller one
  if (target.planCode !== current.planCode) return atEnd('downgrade');

  switch (addonsChange(current.addons, target.addons)) {
    case 'fewer':
      return atEnd('downgrade');
    // B5: more add-ons start now and end with the plan's days
    case 'more':
      return { ok: true, kind: 'addons', startsAt: now, endsAt: end };
    case 'same':
      return atEnd('renew');
  }
}

// One product to put on the bill, with its price for the interval bought
export interface BillingItem {
  code: string;
  type: PlanProductType;
  name: { en: string; bn: string | null };
  quantity: number;
  unitPrice: string;
}

// The lines of a payment. An 'addons' payment buys only what is more than today's, for the share
// of the days left (B5); every other kind buys a whole period of everything
export function billingLinesOf(
  items: readonly BillingItem[],
  interval: PlanInterval,
  kind: SubscriptionChangeKind,
  current: {
    addons: ReadonlyMap<string, number>;
    periodStartedAt: Date;
    accessEndsAt: Date | null;
  },
  now: Date,
): BillingLine[] {
  if (kind !== 'addons') {
    return items.map((item) => ({
      code: item.code,
      type: item.type,
      name: item.name,
      interval,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      amount: multiplyMoney(String(item.quantity), item.unitPrice),
      prorated: false,
    }));
  }
  const end = current.accessEndsAt;
  if (end === null) throw new Error('An add-on payment needs paid days that end');
  const whole = end.getTime() - current.periodStartedAt.getTime();
  const left = Math.max(0, end.getTime() - now.getTime());
  const lines: BillingLine[] = [];
  for (const item of items) {
    if (item.type === 'plan') continue;
    const more = item.quantity - (current.addons.get(item.code) ?? 0);
    if (more <= 0) continue;
    const full = multiplyMoney(String(more), item.unitPrice);
    lines.push({
      code: item.code,
      type: item.type,
      name: item.name,
      interval,
      quantity: more,
      unitPrice: item.unitPrice,
      amount: prorateMoney(full, String(left), String(whole)),
      prorated: true,
    });
  }
  return lines;
}

// One stretch of paid days and what was paid for it (after its coupon, before any credit it took)
export interface PaidSegment {
  value: string;
  startsAt: Date;
  endsAt: Date;
}

// The money the unused days are worth (decision 9): each stretch's value × the part of it still
// ahead, cut down to the paisa. A stretch that has not started yet counts whole; one that ended
// counts nothing
export function unusedCredit(segments: readonly PaidSegment[], now: Date): string {
  const parts = segments.map((segment) => {
    const whole = segment.endsAt.getTime() - segment.startsAt.getTime();
    if (whole <= 0) return '0';
    const from = Math.max(now.getTime(), segment.startsAt.getTime());
    const left = Math.max(0, segment.endsAt.getTime() - from);
    return prorateMoneyDown(segment.value, String(left), String(whole));
  });
  return sumMoney(parts);
}

// A coupon as the rules need it. planCodes empty = every plan
export interface PlanCouponRule {
  code: string;
  kind: PlanCouponKind;
  // A percent (1 to 100) or an amount in taka
  value: string;
  startsAt: Date | null;
  endsAt: Date | null;
  maxUses: number | null;
  uses: number;
  planCodes: readonly string[];
  duration: PlanCouponDuration;
  // first_months only
  months: number | null;
}

export interface PlanCouponCheck {
  planCode: string;
  interval: PlanInterval;
  kind: SubscriptionChangeKind;
  // What the lines cost before the coupon
  subtotal: string;
  now: Date;
  // The workspace has a paid payment already
  paidBefore: boolean;
  // How many months this coupon already took off for this workspace
  monthsUsed: number;
}

export type PlanCouponResult =
  { ok: true; discount: string; months: number } | { ok: false; problem: BillingCouponProblem };

// Whether a coupon is taken, and how much it takes off (decision 11, B6). The use count is checked
// here and counted again when the payment is paid; two people taking the last use at once both
// keep it, because both have paid by then
export function judgePlanCoupon(
  rule: PlanCouponRule | undefined,
  check: PlanCouponCheck,
): PlanCouponResult {
  if (rule === undefined) return { ok: false, problem: 'billing_coupon_unknown' };
  const at = check.now.getTime();
  if (
    (rule.startsAt !== null && at < rule.startsAt.getTime()) ||
    (rule.endsAt !== null && at >= rule.endsAt.getTime())
  ) {
    return { ok: false, problem: 'billing_coupon_not_active' };
  }
  if (rule.maxUses !== null && rule.uses >= rule.maxUses) {
    return { ok: false, problem: 'billing_coupon_used_up' };
  }
  if (rule.planCodes.length > 0 && !rule.planCodes.includes(check.planCode)) {
    return { ok: false, problem: 'billing_coupon_not_for_plan' };
  }
  // A top-up of add-ons is not a period of the plan: neither "first payment" nor a month
  if (check.kind === 'addons') return { ok: false, problem: 'billing_coupon_not_for_addons' };

  const full =
    rule.kind === 'percent'
      ? percentOfMoney(check.subtotal, rule.value)
      : compareMoney(rule.value, check.subtotal) > 0
        ? check.subtotal
        : rule.value;

  if (rule.duration === 'first_payment') {
    if (check.paidBefore) return { ok: false, problem: 'billing_coupon_used_before' };
    return { ok: true, discount: full, months: 0 };
  }
  const left = (rule.months ?? 0) - check.monthsUsed;
  if (left <= 0) return { ok: false, problem: 'billing_coupon_used_before' };
  if (check.interval === 'month') return { ok: true, discount: full, months: 1 };
  // A year with 3 months of the coupon left gets 3/12 of its discount
  const months = Math.min(left, 12);
  return { ok: true, discount: prorateMoney(full, String(months), '12'), months };
}

export interface BillingCharge {
  // The credit taken: never more than what is left to pay
  credit: string;
  total: string;
  minimumCharge: boolean;
}

// What is charged: the lines, less the coupon, less the unused days. A credit bigger than the
// price is not paid back (the rest is lost); a total under SSLCommerz's ৳10 is raised to ৳10 (B4)
export function billingChargeOf(subtotal: string, discount: string, credit: string): BillingCharge {
  const value = subtractMoney(subtotal, discount);
  const used = compareMoney(credit, value) > 0 ? value : credit;
  const total = subtractMoney(value, used);
  if (!isZeroMoney(total) && compareMoney(total, BILLING_MIN_CHARGE) < 0) {
    return { credit: used, total: BILLING_MIN_CHARGE, minimumCharge: true };
  }
  return { credit: used, total, minimumCharge: false };
}
```

**Its own file (decision 41).** `billing.ts` is read by every member's app (`GET /billing/plan`, for the banners in
24c). 24a.5 found that a contracts file's top-level zod calls are never tree-shaken, so a schema here would grow every
first load. Only the Plan and billing page needs this file.

**The numbers.** `BILLING_MIN_CHARGE` is B4. It has four decimals, `'10.0000'`, because every money helper answers
with four, so the two compare as equal strings. `BILLING_PAYMENT_EXPIRE_MINUTES` is B8. The add-on limits stop a
typo (a quantity of 5000) from becoming a real bill. `PLAN_COUPON_MAX_MONTHS` is the database's check in part 2.

**The paths (decision 40).** SSLCommerz is given two addresses: where to send the browser back and where its server
posts the outcome. Both are on the API's own address, not the app's. The app is static files behind Caddy, which can't
take a POST, and Omnivo's store is not a shop, so the shop's server is not in the way either. The return ends on the
app at `BILLING_APP_PATH` (`/billing`, 24c's page), with `?payment=<id>`. `BILLING_FAKE_GATEWAY_APP_PATH` is where
the fake gateway opens its page in development (B10).

**The statuses.** The same words as the shop's tries (27d), plus `expired` for B8. `failed` and `cancelled` are not
final: SSLCommerz sometimes says failed first and paid a moment later for the same try, so a later paid answer wins.
Only `paid` is final.

**The change kinds.** One word for each row of decision 9's table: `start` (no paid days are running), `renew`,
`upgrade`, `downgrade`, and `addons` (more add-ons in the middle of a period). The kind tells the app what to say ("starts
on 1 Jan 2027") and tells the API which dates and which lines to use.

**The methods.** `none` is a payment of ৳0: a 100% coupon, a credit that covers everything, or a ৳0 plan. It is still
a row, so the workspace's history shows every change, and the coupon's use is counted. `bank_transfer` is 24d's.

**Coupons.** Two kinds (percent or taka off) and two durations (decision 11, B6). The code is upper-cased like a
shop's coupon, so "launch50" typed on a phone still finds `LAUNCH50`. `BILLING_COUPON_PROBLEMS` is a list of error
codes, checked with `satisfies readonly ErrorCode[]`: the app finds the words for each one in `errors.*`, and a typo in
the list is a type error.

**The transaction id.** The shop's format (20 upper-case letters and digits), so the fake gateway's `val_id`
(`readFakeValId()` in `storefront.ts`) reads both kinds of try.

**What the person picks.** `billingChoiceSchema` is the whole wish: the plan, the interval, the full list of add-ons
(not "add two"), and a coupon. The full list makes "fewer add-ons" possible without a second route: leaving one out of
the list removes it when the paid days end (B5). The refine refuses the same add-on twice, because the API would
otherwise have to guess whether `users_5 × 1` and `users_5 × 2` mean 2 or 3.

**The checkout repeats the total (decision 46).** Between the quote and the button, a release can be published, a
coupon's last use can go, or the clock can move past the trial's end. The API works the total out again and refuses
with 409 `billing_quote_changed` when it differs. The person then sees the new total before paying it; nobody is
charged an amount they did not see.

**The answers.** A line keeps its unit price and its amount, and `prorated` says when the amount is only a share of the
days (an add-on bought in the middle of a period). The quote names the release the prices came from. `couponProblem`
is not an error: the quote still answers the prices without the coupon, so the page can show "this coupon has ended"
under the box and the total next to it. A payment keeps everything the quote said, so its receipt never changes when
a release does. `appliedAt` is null while the payment's days wait for the paid days before them (B1, a renew, a
downgrade). The receipt's `download` is null until the worker has drawn the PDF (decision 47): there is no separate
PDF route, because a paid payment never changes, so the PDF is drawn once.

**The gateway's post.** Only `tran_id` and `val_id` are read, as in the shop. Everything else SSLCommerz posts (the
status, the amount, the card) is what a browser sent, and anyone can send anything; the API asks the gateway itself.
`tran_id` is only a string up to 64 characters here, not the 20-character format: on the return path a broken post
must still send the browser to the Plan and billing page with a 303, not leave the person on a JSON 400. The API
checks the format itself.

**The routes.** The quote, the checkout, the list, one payment and "check again" are member routes with
`core.billing.manage`. "Check again" is for the return page when the payment is still `started`: the browser may have
come back without the gateway's post (the Back button), or the notice may never come (a sandbox can't reach
`localhost`). The return and the notice are `'public'` with `bodyType: 'form'`. The notice answers `{ received: true }`
with 200 for every try it knows, so SSLCommerz stops posting it again.

**The rules.** These are pure functions: they take dates and amounts and answer, and the API (part 3) reads the rows
and calls them. The tests can then check every case of decision 9 without a database.

- `addPeriod()` adds calendar months in UTC (decision 43). A day the next month lacks becomes its last day: a period
  bought on 31 January ends on 28 February, never on 3 March. UTC, not the workspace's time zone, because the end is
  an instant; the app shows it in the workspace's time.
- `monthlyRankOf()` is B2's "costs more a month". A plan sold only by the year is ranked by a twelfth of its year price.
- `billingChangeOf()` is decision 9's table. In order: a waiting period refuses everything (B3); the Free plan starts
  at once, and the same Free plan again buys nothing; a running trial starts the plan at its end (B1); paid days that
  ended start at once (there is nothing to wait for, and the missed days are not charged back); then a running paid
  period compares the ranks, then the intervals, then the add-ons. Two different plans at the same price wait for the
  end like a downgrade (decision 42): the new one may lack something the workspace uses today, and switching at the
  end gives the owner the rest of the period to get ready. One add-on more and another one fewer is also a downgrade
  at the end: "fewer" wins, because removing something now would take away what was paid for.
- `billingLinesOf()` makes the lines. Every kind but `addons` buys a whole period of everything. `addons` buys only the
  extra quantity, for the share of the days left (B5), rounded like a cost, because it is one.
- `unusedCredit()` adds up the stretches of paid days (decision 44): the plan's period and any add-ons bought later,
  each with its own start. Each stretch's value is what was paid for it after its coupon and before any credit it
  took, so a credit is never counted twice. A stretch that has not started yet counts whole.
- `judgePlanCoupon()` checks a coupon in a fixed order, so the reason given is the most useful one: unknown, not
  active, used up, not for this plan, then the duration. Add-on top-ups take no coupon (decision 45): they are not a
  period of the plan, so "first payment" and "first months" mean nothing for them. "Paid before" means any earlier
  paid payment of the workspace, whatever it bought. An amount coupon never takes off more than the price.
- `billingChargeOf()` is the last step: the coupon first, then the credit, never more credit than is left to pay (the
  rest is lost, not paid back), and B4's ৳10.

### The error codes and their words

```diff
@@ -919,6 +919,31 @@ export const ERROR_CODES = [
   // Step 24a.3: the shop's checkout, while the workspace is read only or its plan has no online
   // shop (422; the shop's own routes know only their few statuses). Browsing still works
   'shop_not_taking_orders',
+  // Step 24b: paying for the plan. The server has no BILLING_STORE_* (503); the plan, an add-on or
+  // its price for that interval is not in the newest release, or is "contact sales" (422); an
+  // add-on on a ৳0 plan, which never ends, so its add-on would have no end either (422)
+  'billing_payments_off',
+  'billing_plan_unavailable',
+  'billing_addons_free_plan',
+  // The same add-on twice in the list (a field error)
+  'billing_addon_twice',
+  // A paid period already waits to start (409, B3); the choice is what the workspace has (409);
+  // the total changed since the quote (409): the page asks for a new quote and shows it
+  'billing_period_ahead',
+  'billing_nothing_to_buy',
+  'billing_quote_changed',
+  // The platform's coupons (BILLING_COUPON_PROBLEMS): the code's shape, no such code (or archived),
+  // before its first day or after its last, every use taken, not for this plan, the workspace had
+  // its first payment or its months already, an add-on top-up
+  'billing_coupon_format',
+  'billing_coupon_unknown',
+  'billing_coupon_not_active',
+  'billing_coupon_used_up',
+  'billing_coupon_not_for_plan',
+  'billing_coupon_used_before',
+  'billing_coupon_not_for_addons',
+  // A form body on a route that takes JSON, or the other way round (415, http.ts bodyType)
+  'unsupported_media_type',
 ] as const;
 
 export type ErrorCode = (typeof ERROR_CODES)[number];
```

```diff
@@ -9384,6 +9384,26 @@ export const en = {
       'This workspace is read only because its plan has ended. You can still read and export. The owner can pay on Plan and billing to open it again.',
     // The shopper reads this, not the owner: it says nothing about plans or payments
     shop_not_taking_orders: 'This shop is not taking orders right now. Please try again later.',
+    // Step 24b: paying for the plan
+    billing_payments_off:
+      'Paying online is not set up on this server yet. Ask whoever runs the server, or pay by bank transfer.',
+    billing_plan_unavailable:
+      'This plan or add-on can’t be bought now. Reload the page to see the plans on sale today.',
+    billing_addons_free_plan: 'Add-ons come with a paid plan. Choose a paid plan first.',
+    billing_addon_twice: 'This add-on is in the list twice. Change its number instead.',
+    billing_period_ahead:
+      'A paid period already waits to start. You can buy the next one after it begins.',
+    billing_nothing_to_buy: 'You have this plan already. Choose another plan or add-on.',
+    billing_quote_changed:
+      'The price changed while you were deciding. Check the new total, then pay.',
+    billing_coupon_format: 'A coupon code has 3 to 20 letters, digits or hyphens.',
+    billing_coupon_unknown: 'No coupon has this code. Check its spelling.',
+    billing_coupon_not_active: 'This coupon can’t be used today.',
+    billing_coupon_used_up: 'This coupon has been used as many times as it allows.',
+    billing_coupon_not_for_plan: 'This coupon is not for this plan.',
+    billing_coupon_used_before: 'Your workspace has already used what this coupon gives.',
+    billing_coupon_not_for_addons: 'Coupons take money off a plan, not off add-ons bought later.',
+    unsupported_media_type: 'This address takes another kind of request.',
   } satisfies Record<ErrorCode, string>,
   ui: {
     dataTable: {
```

```diff
@@ -8678,6 +8678,26 @@ export const bn: Messages = {
     workspace_read_only:
       'Plan শেষ হয়ে গেছে, তাই এই ওয়ার্কস্পেস এখন শুধু পড়া যায়। পড়া আর export চলবে। মালিক Plan and billing থেকে টাকা দিলে আবার খুলবে।',
     shop_not_taking_orders: 'এই শপ এখন অর্ডার নিচ্ছে না। একটু পরে আবার চেষ্টা করুন।',
+    // Step 24b
+    billing_payments_off:
+      'এই সার্ভারে অনলাইনে টাকা দেওয়া এখনো চালু হয়নি। যিনি সার্ভার চালান তাঁকে বলুন, বা bank transfer করুন।',
+    billing_plan_unavailable:
+      'এই plan বা add-on এখন কেনা যাচ্ছে না। আজকের plan-গুলো দেখতে পেজ রিলোড করুন।',
+    billing_addons_free_plan:
+      'Add-on শুধু টাকার plan-এর সাথে নেওয়া যায়। আগে একটা টাকার plan বেছে নিন।',
+    billing_addon_twice: 'এই add-on তালিকায় দুবার আছে। দুবার না রেখে সংখ্যাটা বদলান।',
+    billing_period_ahead:
+      'টাকা দেওয়া একটা মেয়াদ শুরুর অপেক্ষায় আছে। সেটা শুরু হলে পরেরটা কিনতে পারবেন।',
+    billing_nothing_to_buy: 'এই plan আপনার আগে থেকেই আছে। অন্য plan বা add-on বেছে নিন।',
+    billing_quote_changed: 'আপনি ভাবার মধ্যে দাম বদলে গেছে। নতুন মোট দেখে তারপর টাকা দিন।',
+    billing_coupon_format: 'কুপন কোডে ৩ থেকে ২০টা অক্ষর, সংখ্যা বা হাইফেন থাকে।',
+    billing_coupon_unknown: 'এই কোডের কোনো কুপন নেই। বানান দেখে নিন।',
+    billing_coupon_not_active: 'এই কুপন আজ ব্যবহার করা যাবে না।',
+    billing_coupon_used_up: 'এই কুপন যতবার চলে ততবার ব্যবহার হয়ে গেছে।',
+    billing_coupon_not_for_plan: 'এই কুপন এই plan-এর জন্য নয়।',
+    billing_coupon_used_before: 'এই কুপন যা দেয় আপনার ওয়ার্কস্পেস তা আগেই নিয়েছে।',
+    billing_coupon_not_for_addons: 'কুপন plan-এর দাম থেকে কাটে, পরে কেনা add-on থেকে নয়।',
+    unsupported_media_type: 'এই ঠিকানা অন্য ধরনের request নেয়।',
   },
   ui: {
     dataTable: {
```

`billing_payments_off` is 503 when the server has no store (part 3), like `admin_console_off`, and its words point to
the bank transfer, which still works. `billing_addons_free_plan` exists because a ৳0 plan never ends: an add-on on it
would have no end date either, and when its days ran out the workspace would drop into grace and read only instead
of staying on Free. `billing_quote_changed` has no amount in its words: the page asks for a new quote and shows it. The
words say what to do, as CLAUDE.md asks.

### A read-only workspace can pay, and the routes are served

```diff
@@ -1,5 +1,6 @@
 import { approvalRuleRoutes } from './approvals.js';
 import { authRoutes } from './auth.js';
+import { billingPaymentRoutes } from './billing-payments.js';
 import { deviceRoutes } from './devices.js';
 import { documentOutputRoutes } from './document-output.js';
 import type { RouteDef } from './http.js';
@@ -84,7 +85,9 @@ export const PLAN_GATED_ROUTES = {
 // - taking a person or a device out: the owner of a closed workspace must still be able to stop
 //   someone who left, or a lost phone, from reading the books
 // - the sync push: it decides per command (the POS's commands are always taken, the rest wait)
-// - 24b adds the routes that pay, so a read-only workspace can open itself again
+// - paying (24b): the quote, the checkout and asking about a payment again, so a read-only
+//   workspace can open itself again. The gateway's return and notice are 'public' routes, which
+//   the guard never closes
 export const READ_ONLY_ALLOWED_ROUTES: readonly RouteDef[] = [
   authRoutes.switchTenant,
   meRoutes.updatePreferences,
@@ -98,6 +101,9 @@ export const READ_ONLY_ALLOWED_ROUTES: readonly RouteDef[] = [
   deviceRoutes.revoke,
   syncRoutes.registerDevice,
   syncRoutes.push,
+  billingPaymentRoutes.quote,
+  billingPaymentRoutes.checkout,
+  billingPaymentRoutes.check,
 ];
 
 // The flag a route needs, by the route object the API's @Endpoint holds
```

```diff
@@ -7,6 +7,7 @@ import { attachmentRoutes } from './attachments.js';
 import { auditRoutes } from './audit.js';
 import { authRoutes } from './auth.js';
 import { billingRoutes } from './billing.js';
+import { billingPaymentRoutes } from './billing-payments.js';
 import { billRoutes } from './bills.js';
 import { branchRoutes } from './branches.js';
 import { defineRoute } from './http.js';
@@ -188,6 +189,8 @@ type Routes = Readonly<{
   staffTeam: typeof staffTeamRoutes;
   platformAudit: typeof platformAuditRoutes;
   billing: typeof billingRoutes;
+  // Step 24b: paying for the plan, and SSLCommerz's return and notice
+  billingPayments: typeof billingPaymentRoutes;
 }>;
 
 // API-র প্রতিটা endpoint এখানে। নতুন মডিউল = এখানে এক লাইন; API-র টেস্ট দেখে যে Nest-এর রুট আর
@@ -284,4 +287,5 @@ export const routes: Routes = {
   staffTeam: staffTeamRoutes,
   platformAudit: platformAuditRoutes,
   billing: billingRoutes,
+  billingPayments: billingPaymentRoutes,
 };
```

```diff
@@ -6,6 +6,7 @@ export * from './attachments.js';
 export * from './audit.js';
 export * from './auth.js';
 export * from './billing.js';
+export * from './billing-payments.js';
 export * from './bills.js';
 export * from './branches.js';
 export * from './credit-notes.js';
```

24a left a note here: a read-only workspace must be able to pay, or it could never open itself again (decision 8).
The quote, the checkout and "check again" are writes, so they join `READ_ONLY_ALLOWED_ROUTES`. The return and the
notice are `'public'`, and the guard never closes a public route. The list and one payment are GETs, which always run.

`routes.ts` adds the group, so the API's route test and the OpenAPI file see it. Until part 3 serves the routes, the
API's `contract.spec.ts` fails; that is expected.

### Tests

```ts
import { describe, expect, it } from 'vitest';

import {
  addPeriod,
  BILLING_MIN_CHARGE,
  billingChangeOf,
  billingChargeOf,
  billingChoiceSchema,
  type BillingCurrent,
  type BillingItem,
  billingLinesOf,
  type BillingTarget,
  judgePlanCoupon,
  monthlyRankOf,
  type PlanCouponCheck,
  type PlanCouponRule,
  unusedCredit,
} from './billing-payments.js';
import { redirectSchema, type RouteDef } from './http.js';
import { routes } from './routes.js';

const at = (iso: string) => new Date(iso);
const NOW = at('2026-12-10T06:00:00.000Z');

describe('addPeriod', () => {
  it('adds a calendar month or year in UTC', () => {
    expect(addPeriod(at('2026-12-10T06:00:00.000Z'), 'month').toISOString()).toBe(
      '2027-01-10T06:00:00.000Z',
    );
    expect(addPeriod(at('2026-12-10T06:00:00.000Z'), 'year').toISOString()).toBe(
      '2027-12-10T06:00:00.000Z',
    );
  });

  it('ends on the last day of a shorter month, never in the next one', () => {
    expect(addPeriod(at('2027-01-31T18:00:00.000Z'), 'month').toISOString()).toBe(
      '2027-02-28T18:00:00.000Z',
    );
    expect(addPeriod(at('2028-01-31T18:00:00.000Z'), 'month').toISOString()).toBe(
      '2028-02-29T18:00:00.000Z',
    );
    // 29 Feb of a leap year + a year: 28 Feb
    expect(addPeriod(at('2028-02-29T00:00:00.000Z'), 'year').toISOString()).toBe(
      '2029-02-28T00:00:00.000Z',
    );
  });
});

describe('monthlyRankOf', () => {
  it('takes the month price, else a twelfth of the year price', () => {
    expect(
      monthlyRankOf([
        { interval: 'year', amount: '12000.0000' },
        { interval: 'month', amount: '1200.0000' },
      ]),
    ).toBe('1200.0000');
    expect(monthlyRankOf([{ interval: 'year', amount: '10000.0000' }])).toBe('833.3300');
    expect(monthlyRankOf([])).toBeNull();
  });
});

const PAID_END = at('2027-01-01T00:00:00.000Z');

function paid(overrides: Partial<BillingCurrent> = {}): BillingCurrent {
  return {
    periodKind: 'paid',
    status: 'active',
    planCode: 'growth',
    interval: 'month',
    planRank: '1500.0000',
    addons: new Map(),
    periodStartedAt: at('2026-12-01T00:00:00.000Z'),
    accessEndsAt: PAID_END,
    hasNextPeriod: false,
    ...overrides,
  };
}

function target(overrides: Partial<BillingTarget> = {}): BillingTarget {
  return {
    planCode: 'growth',
    interval: 'month',
    planRank: '1500.0000',
    addons: new Map(),
    ...overrides,
  };
}

describe('billingChangeOf', () => {
  it('starts a trial’s plan when the trial ends (B1)', () => {
    const trialEnd = at('2026-12-20T00:00:00.000Z');
    const change = billingChangeOf(
      paid({
        periodKind: 'trial',
        status: 'trialing',
        planCode: null,
        interval: null,
        planRank: null,
        accessEndsAt: trialEnd,
      }),
      target(),
      NOW,
    );
    expect(change).toEqual({
      ok: true,
      kind: 'start',
      startsAt: trialEnd,
      endsAt: at('2027-01-20T00:00:00.000Z'),
    });
  });

  it('starts at once after a trial or paid days that ended', () => {
    const ended = at('2026-12-05T00:00:00.000Z');
    for (const periodKind of ['trial', 'paid'] as const) {
      const change = billingChangeOf(
        paid({ periodKind, status: 'past_due', accessEndsAt: ended }),
        target(),
        NOW,
      );
      expect(change).toMatchObject({ ok: true, kind: 'start', startsAt: NOW });
    }
  });

  it('starts at once from the Free plan, and refuses the same Free plan again', () => {
    const free = paid({
      periodKind: 'free',
      planCode: 'free',
      interval: null,
      planRank: '0.0000',
      accessEndsAt: null,
    });
    expect(billingChangeOf(free, target(), NOW)).toMatchObject({
      ok: true,
      kind: 'start',
      startsAt: NOW,
    });
    expect(billingChangeOf(free, target({ planCode: 'free', planRank: '0.0000' }), NOW)).toEqual({
      ok: false,
      problem: 'billing_nothing_to_buy',
    });
  });

  it('upgrades now to a bigger plan, or to the year (B2)', () => {
    expect(
      billingChangeOf(paid(), target({ planCode: 'pro', planRank: '3000.0000' }), NOW),
    ).toEqual({
      ok: true,
      kind: 'upgrade',
      startsAt: NOW,
      endsAt: at('2027-01-10T06:00:00.000Z'),
    });
    expect(billingChangeOf(paid(), target({ interval: 'year' }), NOW)).toMatchObject({
      kind: 'upgrade',
      startsAt: NOW,
    });
  });

  it('waits for the paid days to end before a smaller plan, the month or another plan at the same price', () => {
    for (const choice of [
      target({ planCode: 'starter', planRank: '500.0000' }),
      target({ planCode: 'other', planRank: '1500.0000' }),
    ]) {
      expect(billingChangeOf(paid(), choice, NOW)).toEqual({
        ok: true,
        kind: 'downgrade',
        startsAt: PAID_END,
        endsAt: at('2027-02-01T00:00:00.000Z'),
      });
    }
    expect(billingChangeOf(paid({ interval: 'year' }), target(), NOW)).toMatchObject({
      kind: 'downgrade',
      startsAt: PAID_END,
    });
  });

  it('renews the same choice when the paid days end', () => {
    const current = paid({ addons: new Map([['users_5', 2]]) });
    expect(
      billingChangeOf(current, target({ addons: new Map([['users_5', 2]]) }), NOW),
    ).toMatchObject({
      kind: 'renew',
      startsAt: PAID_END,
    });
  });

  it('adds more add-ons now until the plan’s end, and fewer ones at the end (B5)', () => {
    const current = paid({ addons: new Map([['users_5', 1]]) });
    expect(billingChangeOf(current, target({ addons: new Map([['users_5', 3]]) }), NOW)).toEqual({
      ok: true,
      kind: 'addons',
      startsAt: NOW,
      endsAt: PAID_END,
    });
    // One more of something and one less of another: a smaller set, at the end
    const two = paid({
      addons: new Map([
        ['users_5', 1],
        ['branch_1', 1],
      ]),
    });
    expect(billingChangeOf(two, target({ addons: new Map([['users_5', 2]]) }), NOW)).toMatchObject({
      kind: 'downgrade',
      startsAt: PAID_END,
    });
  });

  it('refuses anything while a paid period waits (B3)', () => {
    expect(
      billingChangeOf(paid({ hasNextPeriod: true }), target({ planRank: '9000.0000' }), NOW),
    ).toEqual({
      ok: false,
      problem: 'billing_period_ahead',
    });
  });
});

const ITEMS: BillingItem[] = [
  {
    code: 'growth',
    type: 'plan',
    name: { en: 'Growth', bn: null },
    quantity: 1,
    unitPrice: '1500.0000',
  },
  {
    code: 'users_5',
    type: 'addon',
    name: { en: '5 more users', bn: null },
    quantity: 3,
    unitPrice: '300.0000',
  },
];

describe('billingLinesOf', () => {
  it('buys a whole period of everything', () => {
    const lines = billingLinesOf(
      ITEMS,
      'month',
      'renew',
      { addons: new Map(), periodStartedAt: NOW, accessEndsAt: PAID_END },
      NOW,
    );
    expect(lines.map((line) => [line.code, line.amount, line.prorated])).toEqual([
      ['growth', '1500.0000', false],
      ['users_5', '900.0000', false],
    ]);
  });

  it('buys only the extra add-ons, for the share of the days left', () => {
    // 30 days paid, 15 left; 1 add-on had, 3 wanted: 2 × ৳300 × 15/30 = ৳300
    const lines = billingLinesOf(
      ITEMS,
      'month',
      'addons',
      {
        addons: new Map([['users_5', 1]]),
        periodStartedAt: at('2026-12-01T00:00:00.000Z'),
        accessEndsAt: at('2026-12-31T00:00:00.000Z'),
      },
      at('2026-12-16T00:00:00.000Z'),
    );
    expect(lines).toEqual([
      {
        code: 'users_5',
        type: 'addon',
        name: { en: '5 more users', bn: null },
        interval: 'month',
        quantity: 2,
        unitPrice: '300.0000',
        amount: '300.0000',
        prorated: true,
      },
    ]);
  });
});

describe('unusedCredit', () => {
  it('gives back the days ahead, cut down to the paisa', () => {
    // ৳1,000 for 3 days, 1 day left: ৳333.33, never .34
    const segment = {
      value: '1000.0000',
      startsAt: at('2026-12-01T00:00:00.000Z'),
      endsAt: at('2026-12-04T00:00:00.000Z'),
    };
    expect(unusedCredit([segment], at('2026-12-03T00:00:00.000Z'))).toBe('333.3300');
    expect(unusedCredit([segment], at('2026-12-04T00:00:00.000Z'))).toBe('0.0000');
    // Not started yet: all of it
    expect(unusedCredit([segment], at('2026-11-30T00:00:00.000Z'))).toBe('1000.0000');
  });

  it('adds the stretches up (a plan and add-ons bought later)', () => {
    expect(
      unusedCredit(
        [
          {
            value: '1000.0000',
            startsAt: at('2026-12-01T00:00:00.000Z'),
            endsAt: at('2026-12-11T00:00:00.000Z'),
          },
          {
            value: '100.0000',
            startsAt: at('2026-12-06T00:00:00.000Z'),
            endsAt: at('2026-12-11T00:00:00.000Z'),
          },
        ],
        at('2026-12-06T00:00:00.000Z'),
      ),
    ).toBe('600.0000');
  });
});

const COUPON: PlanCouponRule = {
  code: 'LAUNCH50',
  kind: 'percent',
  value: '50',
  startsAt: at('2026-12-01T00:00:00.000Z'),
  endsAt: at('2027-01-01T00:00:00.000Z'),
  maxUses: 10,
  uses: 3,
  planCodes: [],
  duration: 'first_payment',
  months: null,
};

const CHECK: PlanCouponCheck = {
  planCode: 'growth',
  interval: 'month',
  kind: 'start',
  subtotal: '1500.0000',
  now: NOW,
  paidBefore: false,
  monthsUsed: 0,
};

describe('judgePlanCoupon', () => {
  it('takes a percent or an amount off, never more than the price', () => {
    expect(judgePlanCoupon(COUPON, CHECK)).toEqual({ ok: true, discount: '750.0000', months: 0 });
    expect(judgePlanCoupon({ ...COUPON, kind: 'amount', value: '2000' }, CHECK)).toEqual({
      ok: true,
      discount: '1500.0000',
      months: 0,
    });
  });

  it('says why a coupon is not taken', () => {
    expect(judgePlanCoupon(undefined, CHECK)).toEqual({
      ok: false,
      problem: 'billing_coupon_unknown',
    });
    expect(judgePlanCoupon(COUPON, { ...CHECK, now: at('2027-01-01T00:00:00.000Z') })).toEqual({
      ok: false,
      problem: 'billing_coupon_not_active',
    });
    expect(judgePlanCoupon({ ...COUPON, uses: 10 }, CHECK)).toEqual({
      ok: false,
      problem: 'billing_coupon_used_up',
    });
    expect(judgePlanCoupon({ ...COUPON, planCodes: ['pro'] }, CHECK)).toEqual({
      ok: false,
      problem: 'billing_coupon_not_for_plan',
    });
    expect(judgePlanCoupon(COUPON, { ...CHECK, kind: 'addons' })).toEqual({
      ok: false,
      problem: 'billing_coupon_not_for_addons',
    });
    expect(judgePlanCoupon(COUPON, { ...CHECK, paidBefore: true })).toEqual({
      ok: false,
      problem: 'billing_coupon_used_before',
    });
  });

  it('gives the first months, and a year their share of the year (B6)', () => {
    const months = { ...COUPON, duration: 'first_months' as const, months: 3 };
    expect(judgePlanCoupon(months, { ...CHECK, paidBefore: true, monthsUsed: 2 })).toEqual({
      ok: true,
      discount: '750.0000',
      months: 1,
    });
    expect(judgePlanCoupon(months, { ...CHECK, monthsUsed: 3 })).toEqual({
      ok: false,
      problem: 'billing_coupon_used_before',
    });
    // ৳15,000 a year, 50% = ৳7,500; 3 of 12 months = ৳1,875
    expect(judgePlanCoupon(months, { ...CHECK, interval: 'year', subtotal: '15000.0000' })).toEqual(
      { ok: true, discount: '1875.0000', months: 3 },
    );
  });
});

describe('billingChargeOf', () => {
  it('takes the coupon, then the credit', () => {
    expect(billingChargeOf('3000.0000', '500.0000', '1000.0000')).toEqual({
      credit: '1000.0000',
      total: '1500.0000',
      minimumCharge: false,
    });
  });

  it('never pays a credit back, and nothing to pay is ৳0', () => {
    expect(billingChargeOf('1500.0000', '0.0000', '2000.0000')).toEqual({
      credit: '1500.0000',
      total: '0.0000',
      minimumCharge: false,
    });
  });

  it('raises a total under ৳10 to ৳10 (B4)', () => {
    expect(billingChargeOf('1500.0000', '0.0000', '1495.5000')).toEqual({
      credit: '1495.5000',
      total: BILLING_MIN_CHARGE,
      minimumCharge: true,
    });
  });
});

describe('billingChoiceSchema', () => {
  it('upper-cases the coupon and refuses an add-on twice', () => {
    const parsed = billingChoiceSchema.parse({
      planCode: 'Growth',
      interval: 'month',
      couponCode: ' launch50 ',
    });
    expect(parsed).toEqual({
      planCode: 'growth',
      interval: 'month',
      addons: [],
      couponCode: 'LAUNCH50',
    });
    const twice = billingChoiceSchema.safeParse({
      planCode: 'growth',
      interval: 'month',
      addons: [
        { code: 'users_5', quantity: 1 },
        { code: 'users_5', quantity: 2 },
      ],
    });
    expect(twice.success).toBe(false);
    expect(twice.error?.issues[0]?.message).toBe('billing_addon_twice');
  });
});

describe('form and redirect routes', () => {
  const all: RouteDef[] = Object.values(routes).flatMap(
    (group: Readonly<Record<string, RouteDef>>) => Object.values(group),
  );

  it('takes a form body only on a public route', () => {
    const forms = all.filter((route) => route.bodyType === 'form');
    expect(forms.length).toBeGreaterThan(0);
    for (const route of forms) expect(route.auth).toBe('public');
  });

  it('answers 303 only with a redirect', () => {
    for (const route of all.filter((route) => route.status === 303)) {
      expect(route.response).toBe(redirectSchema);
    }
  });
});
```

```diff
@@ -14,6 +14,7 @@ import {
   percentOfMoney,
   percentOfWhole,
   prorateMoney,
+  prorateMoneyDown,
   splitMoney,
   spreadMoney,
   subtractMoney,
@@ -76,6 +77,16 @@ describe('money', () => {
     expect(() => prorateMoney('100', '1', '0')).toThrow();
   });
 
+  it('shares a value cut down to the paisa, for money given back', () => {
+    // 2 of 3 days of ৳100: 66.67 rounded, 66.66 cut down
+    expect(prorateMoneyDown('100', '2', '3')).toBe('66.6600');
+    expect(prorateMoneyDown('100', '3', '3')).toBe('100.0000');
+    expect(prorateMoneyDown('100', '0', '3')).toBe('0.0000');
+    // Milliseconds as the part and the whole: a year's price, half a day of 365 left
+    expect(prorateMoneyDown('15000', '43200000', '31536000000')).toBe('20.5400');
+    expect(() => prorateMoneyDown('100', '1', '0')).toThrow();
+  });
+
   it('splits a value into pieces that add up to it exactly', () => {
     expect(splitMoney('100', 3)).toEqual(['33.3300', '33.3300', '33.3400']);
     expect(splitMoney('-0.05', 2)).toEqual(['-0.0300', '-0.0200']);
```

The dates are fixed instants, never `new Date()`, so the tests do not depend on the day they run. Each row of
decision 9's table has a case, and so does each reason a coupon is refused. The last two tests read every route:
a form body only on a public route, and a 303 only with `redirectSchema`. A later route that breaks either rule fails
here, not in production.

`prorateMoneyDown`'s test also uses milliseconds as the part and the whole, because that is how part 3 calls it: half
a day of a ৳15,000 year is ৳20.547…, given back as ৳20.54.

### Checks for this part

```bash
pnpm --filter @omnivo/contracts build
pnpm --filter @omnivo/contracts typecheck
pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/contracts gen:openapi
pnpm --filter @omnivo/i18n typecheck
pnpm exec eslint packages/contracts/src packages/i18n/src
```

`gen:openapi` writes `packages/contracts/openapi.json` again (the new routes); commit it with the code. Build the
contracts before the i18n type check: i18n reads the error codes from the contracts' `dist/`.

<!-- PART 24b.2 -->

## Part 2: The database

Four new tables and three new columns on `tenant_subscriptions`. As in 24a, two migrations: drizzle-kit writes the
tables from the schema files (0096), and a hand-written one (0097) adds what drizzle cannot write: row-level
security, the grants, and the triggers that hold the rules a `CHECK` cannot.

| Table | Whose | Who writes it | What it holds |
|---|---|---|---|
| `subscription_payments` | a workspace's (RLS) | `omnivo_platform` | every try to pay, kept for ever |
| `tenant_subscription_items` | a workspace's (RLS) | `omnivo_platform` | the add-ons and modules it has now |
| `plan_coupons` | the platform's | `omnivo_platform` | the Omnivo team's coupons |
| `subscription_receipt_counters` | the platform's | `omnivo_platform` | the last receipt number of each fiscal year |

`omnivo_app` (the ERP's role) may read the first two, for its own workspace only, and nothing else. Like the
subscription in 24a: a bug in a workspace's own route can never mark its own payment paid or give itself an add-on.

### The payments, the coupons and the receipt counter

```ts
import {
  BILLING_MAX_ADDONS,
  BILLING_MIN_CHARGE,
  type BillingLine,
  PLAN_COUPON_CODE_MAX,
  PLAN_COUPON_DURATIONS,
  PLAN_COUPON_KINDS,
  PLAN_COUPON_MAX_MONTHS,
  PLAN_INTERVALS,
  PLAN_NAME_MAX,
  type PlanEntitlement,
  SUBSCRIPTION_CHANGE_KINDS,
  SUBSCRIPTION_PAYMENT_METHODS,
  SUBSCRIPTION_PAYMENT_STATUSES,
} from '@omnivo/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { planPrices, planProducts, planReleases } from './plans.js';
import { tenants } from './tenants.js';

// Step 24b: paying for a plan. Three tables of the platform's and one of each workspace's:
// - subscription_payments: every try to pay, one row each, kept for ever (the workspace's own)
// - plan_coupons: the Omnivo team's coupons (the platform's)
// - subscription_receipt_counters: the receipt numbers, per fiscal year (the platform's)
// The add-ons a workspace has now are in subscriptions.ts, next to the subscription itself.
//
// Only omnivo_platform writes any of them (0097). The ERP's role reads a workspace's payments for
// its Plan and billing page, and nothing else: a bug in a workspace's own route can never mark a
// payment paid or give itself a coupon.

// The contracts' lists as SQL. sql.raw is safe: code writes them, never a person
function sqlList(values: readonly string[]): SQL {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}
function sqlNumber(value: number | string): SQL {
  return sql.raw(String(value));
}

// What one line of a payment keeps: the line the person was shown (BillingLine), and what applying
// it needs, so the payment can start its days without reading a release again (the newest one may
// have changed the product by then, and a waiting period starts weeks later). The entitlements are
// the product's rows in the release the payment was quoted from (decision 3)
export type SubscriptionPaymentLine = BillingLine & {
  productId: string;
  priceId: string;
  entitlements: PlanEntitlement[];
};

// The platform's coupons (decision 11, B6). The Admin console makes and changes them (24d); 24b's
// quote and checkout read them, and a paid payment counts its use
export const planCoupons = pgTable(
  'plan_coupons',
  {
    id: baseColumns().id,
    // Upper case, as planCouponCodeSchema leaves it, so the unique key below is case-blind
    code: text('code').notNull(),
    kind: text('kind', { enum: PLAN_COUPON_KINDS }).notNull(),
    // A whole percent (1 to 100) or an amount in taka (the check below)
    value: numeric('value', { precision: 19, scale: 4 }).notNull(),
    duration: text('duration', { enum: PLAN_COUPON_DURATIONS }).notNull(),
    // first_months only: how many months it covers
    months: smallint('months'),
    // The plans it is for. Empty = every plan. Codes, not ids: the console's form and
    // judgePlanCoupon() both speak codes, and a plan's code is fixed once released (0091)
    planCodes: text('plan_codes')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    // The days it is taken, either end open. ends_at is the first moment it is not
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    // NULL = no limit
    maxUses: integer('max_uses'),
    // Counted when a payment with it is paid, under this row's lock (B6). It may pass max_uses:
    // two people who took the last use at once have both paid, and both keep it
    uses: integer('uses').notNull().default(0),
    // An archived coupon is taken by nobody (the API answers billing_coupon_unknown). Never
    // deleted: a paid payment names it
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    unique('plan_coupons_code_key').on(table.code),
    check(
      'plan_coupons_code_check',
      sql`${table.code} ~ ${sql.raw(`'^[A-Z0-9][A-Z0-9-]{2,${String(PLAN_COUPON_CODE_MAX - 1)}}$'`)}`,
    ),
    check(
      'plan_coupons_values_check',
      sql`${table.kind} IN (${sqlList(PLAN_COUPON_KINDS)})
        AND ${table.duration} IN (${sqlList(PLAN_COUPON_DURATIONS)})`,
    ),
    // A percent is whole, like a shop coupon's; 100 makes the period free. An amount is to the
    // paisa and under the money columns' top
    check(
      'plan_coupons_value_check',
      sql`(${table.kind} = 'percent' AND ${table.value} BETWEEN 1 AND 100
          AND ${table.value} = round(${table.value}))
        OR (${table.kind} = 'amount' AND ${table.value} > 0 AND ${table.value} < 1000000000000
          AND ${table.value} = round(${table.value}, 2))`,
    ),
    // Months come with first_months and only with it. Each "IS NULL" is true or false, so the
    // check cannot pass a row by giving NULL
    check(
      'plan_coupons_months_check',
      sql`(${table.duration} = 'first_months') = (${table.months} IS NOT NULL)
        AND (${table.months} IS NULL OR ${table.months} BETWEEN 1 AND ${sqlNumber(PLAN_COUPON_MAX_MONTHS)})`,
    ),
    // Every code in the list has a plan code's format: an array's items cannot be checked one by
    // one in a CHECK, but the list joined by commas can be matched as a whole. NULL items would
    // vanish from the join, so the count must match too
    check(
      'plan_coupons_plan_codes_check',
      sql`cardinality(${table.planCodes}) <= 20
        AND array_position(${table.planCodes}, NULL) IS NULL
        AND (cardinality(${table.planCodes}) = 0
          OR array_to_string(${table.planCodes}, ',') ~ '^[a-z][a-z0-9_]{1,39}(,[a-z][a-z0-9_]{1,39})*$')`,
    ),
    check(
      'plan_coupons_dates_check',
      sql`${table.startsAt} IS NULL OR ${table.endsAt} IS NULL OR ${table.endsAt} > ${table.startsAt}`,
    ),
    check(
      'plan_coupons_uses_check',
      sql`${table.uses} >= 0 AND (${table.maxUses} IS NULL OR ${table.maxUses} >= 1)`,
    ),
  ],
);

// The receipt numbers (B7): OMN-2026-27-00001, counted per fiscal year (July to June), with no
// gap. The settle takes the next number with one INSERT … ON CONFLICT DO UPDATE … RETURNING in the
// transaction that marks the payment paid: the row stays locked until that commits, and a
// rollback gives the number back. No tenant_id: the numbers are Omnivo's, across every workspace
export const subscriptionReceiptCounters = pgTable(
  'subscription_receipt_counters',
  {
    // '2026-27'
    fiscalYear: text('fiscal_year').primaryKey(),
    lastNumber: integer('last_number').notNull(),
  },
  (table) => [
    check(
      'subscription_receipt_counters_year_check',
      sql`${table.fiscalYear} ~ '^[0-9]{4}-[0-9]{2}$'`,
    ),
    check('subscription_receipt_counters_number_check', sql`${table.lastNumber} >= 1`),
  ],
);

// One try to pay for a plan: what it buys, from which release, for how much, and what came of it.
// The checkout makes it (started, or paid at once when the total is ৳0); the gateway's answer,
// the 30-minute sweep and (24d) Finance's bank transfer move it. Never deleted, and what it buys
// never changes (0097's guard): it is the record of what the workspace was charged
export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    id: baseColumns().id,
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id),
    status: text('status', { enum: SUBSCRIPTION_PAYMENT_STATUSES }).notNull().default('started'),
    kind: text('kind', { enum: SUBSCRIPTION_CHANGE_KINDS }).notNull(),
    method: text('method', { enum: SUBSCRIPTION_PAYMENT_METHODS }).notNull(),
    // Our id for the try, sent to SSLCommerz (billingTranIdSchema). Only a gateway payment has one
    tranId: text('tran_id'),
    // The release the prices came from
    releaseNumber: integer('release_number').notNull(),
    // The plan of the period bought (on an add-ons payment, the plan the workspace has), and copies
    // of its code and names: omnivo_app reads this row for the page and has no right on plan_*
    planProductId: uuid('plan_product_id').notNull(),
    planPriceId: uuid('plan_price_id').notNull(),
    planCode: text('plan_code').notNull(),
    planNameEn: text('plan_name_en').notNull(),
    planNameBn: text('plan_name_bn'),
    interval: text('interval', { enum: PLAN_INTERVALS }).notNull(),
    // What the plan costs a month (monthlyRankOf) as bought. The subscription takes it when the
    // payment is applied, so the next payment's "bigger or smaller" compares with what was paid,
    // not with a newer release's price (B2)
    planRank: numeric('plan_rank', { precision: 19, scale: 4 }).notNull(),
    lines: jsonb('lines').$type<SubscriptionPaymentLine[]>().notNull(),
    // The money, as billingChargeOf() left it: subtotal − discount − credit = total, or ৳10 when
    // that is under ৳10 (B4)
    subtotal: numeric('subtotal', { precision: 19, scale: 4 }).notNull(),
    discount: numeric('discount', { precision: 19, scale: 4 }).notNull().default('0'),
    credit: numeric('credit', { precision: 19, scale: 4 }).notNull().default('0'),
    total: numeric('total', { precision: 19, scale: 4 }).notNull(),
    // The coupon taken, a copy of its code for the page and the receipt, and how many of a
    // first_months coupon's months this payment used (0 for first_payment)
    couponId: uuid('coupon_id').references(() => planCoupons.id),
    couponCode: text('coupon_code'),
    couponMonths: smallint('coupon_months').notNull().default(0),
    // The days it buys. The API may move them until the payment is applied (a try paid after
    // the subscription moved on); never after
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    // When the money arrived, and when its days began to count (at once, or when the paid days
    // before them ended)
    paidAt: timestamp('paid_at', { withTimezone: true }),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    // From the gateway's own answer, never from the browser's post, and only on a paid gateway
    // payment, as storefront_payments
    valId: text('val_id'),
    cardType: text('card_type'),
    bankTranId: text('bank_tran_id'),
    storeAmount: numeric('store_amount', { precision: 19, scale: 4 }),
    // Given in the transaction that marks it paid (B7); the PDF's storage key once the worker drew it
    receiptNo: text('receipt_no'),
    receiptFileKey: text('receipt_file_key'),
    createdAt: baseColumns().createdAt,
    // The member who started it; NULL on a bank transfer Finance typed (24d). No foreign key, like
    // every created_by: the payment outlives the account
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
  },
  (table) => [
    // The subscription's waiting period names a payment of its own workspace (subscriptions.ts)
    unique('subscription_payments_tenant_id_key').on(table.tenantId, table.id),
    // The Plan and billing page's list, newest first
    index('subscription_payments_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
    // The gateway's return and notice name the try by tran_id alone, before anyone knows the
    // workspace, so these are unique across all of them
    uniqueIndex('subscription_payments_tran_id_idx')
      .on(table.tranId)
      .where(sql`${table.tranId} IS NOT NULL`),
    // One validation is one payment: a val_id that paid one try cannot pay a second
    uniqueIndex('subscription_payments_val_id_idx')
      .on(table.valId)
      .where(sql`${table.valId} IS NOT NULL`),
    unique('subscription_payments_receipt_no_key').on(table.receiptNo),
    // The 30-minute sweep (B8) looks across every workspace for tries still started
    index('subscription_payments_started_idx')
      .on(table.createdAt)
      .where(sql`${table.status} = 'started'`),
    // The plan and the price paid: one of the plan's own prices, as tenant_subscriptions
    foreignKey({
      name: 'subscription_payments_plan_product_fk',
      columns: [table.planProductId],
      foreignColumns: [planProducts.id],
    }),
    foreignKey({
      name: 'subscription_payments_plan_price_fk',
      columns: [table.planProductId, table.planPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    foreignKey({
      name: 'subscription_payments_release_fk',
      columns: [table.releaseNumber],
      foreignColumns: [planReleases.number],
    }),
    check(
      'subscription_payments_values_check',
      sql`${table.status} IN (${sqlList(SUBSCRIPTION_PAYMENT_STATUSES)})
        AND ${table.kind} IN (${sqlList(SUBSCRIPTION_CHANGE_KINDS)})
        AND ${table.method} IN (${sqlList(SUBSCRIPTION_PAYMENT_METHODS)})
        AND ${table.interval} IN (${sqlList(PLAN_INTERVALS)})`,
    ),
    check(
      'subscription_payments_plan_check',
      sql`${table.planCode} ~ '^[a-z][a-z0-9_]{1,39}$'
        AND char_length(${table.planNameEn}) BETWEEN 1 AND ${sqlNumber(PLAN_NAME_MAX)}
        AND (${table.planNameBn} IS NULL OR char_length(${table.planNameBn}) BETWEEN 1 AND ${sqlNumber(PLAN_NAME_MAX)})`,
    ),
    // The plan line and at most BILLING_MAX_ADDONS add-ons; an add-ons payment has at least one
    check(
      'subscription_payments_lines_check',
      sql`jsonb_typeof(${table.lines}) = 'array'
        AND jsonb_array_length(${table.lines}) BETWEEN 1 AND ${sqlNumber(BILLING_MAX_ADDONS + 1)}`,
    ),
    // Every amount to the paisa and never below zero. The coupon takes no more than the lines
    // cost, the credit no more than is left, and the total is what is left, or the ৳10 minimum
    // when that is between ৳0.01 and ৳9.99 (B4)
    check(
      'subscription_payments_money_check',
      sql`${table.subtotal} >= 0 AND ${table.subtotal} < 1000000000000
        AND ${table.subtotal} = round(${table.subtotal}, 2)
        AND ${table.discount} >= 0 AND ${table.discount} = round(${table.discount}, 2)
        AND ${table.credit} >= 0 AND ${table.credit} = round(${table.credit}, 2)
        AND ${table.discount} + ${table.credit} <= ${table.subtotal}
        AND ${table.planRank} >= 0 AND ${table.planRank} < 1000000000000
        AND (${table.total} = ${table.subtotal} - ${table.discount} - ${table.credit}
          OR (${table.total} = ${sqlNumber(BILLING_MIN_CHARGE)}
            AND ${table.subtotal} - ${table.discount} - ${table.credit} > 0
            AND ${table.subtotal} - ${table.discount} - ${table.credit} < ${sqlNumber(BILLING_MIN_CHARGE)}))`,
    ),
    // How it is paid follows from the total: ৳0 needs no gateway (and is paid at once); a bank
    // transfer is typed when the money is already in (24d). Only a gateway payment has a tran_id
    check(
      'subscription_payments_method_check',
      sql`(${table.method} = 'none') = (${table.total} = 0)
        AND (${table.method} = 'sslcommerz') = (${table.tranId} IS NOT NULL)
        AND (${table.method} = 'sslcommerz' OR ${table.status} = 'paid')
        AND (${table.tranId} IS NULL OR ${table.tranId} ~ '^[A-Z0-9]{20}$')`,
    ),
    // The credit is an upgrade's only (the unused days of the plan it replaces), and a coupon is
    // never on an add-ons payment (judgePlanCoupon). Without a coupon, nothing came off for one
    check(
      'subscription_payments_coupon_check',
      sql`(${table.kind} = 'upgrade' OR ${table.credit} = 0)
        AND (${table.couponId} IS NULL) = (${table.couponCode} IS NULL)
        AND (${table.couponId} IS NOT NULL OR (${table.discount} = 0 AND ${table.couponMonths} = 0))
        AND (${table.kind} <> 'addons' OR ${table.couponId} IS NULL)
        AND ${table.couponMonths} BETWEEN 0 AND 12`,
    ),
    check('subscription_payments_dates_check', sql`${table.endsAt} > ${table.startsAt}`),
    // Each status with its columns. Paid has its day and its receipt number, and only a paid
    // payment is ever applied. A paid gateway payment has the gateway's validation and payout;
    // nothing else has any of the gateway's answer. The PDF comes after the number
    check(
      'subscription_payments_status_check',
      sql`(${table.status} = 'paid') = (${table.paidAt} IS NOT NULL)
        AND (${table.status} = 'paid') = (${table.receiptNo} IS NOT NULL)
        AND (${table.appliedAt} IS NULL OR ${table.status} = 'paid')
        AND (${table.receiptFileKey} IS NULL OR ${table.receiptNo} IS NOT NULL)
        AND ((${table.status} = 'paid' AND ${table.method} = 'sslcommerz')
          = (${table.valId} IS NOT NULL AND ${table.storeAmount} IS NOT NULL))
        AND (${table.valId} IS NOT NULL
          OR num_nonnulls(${table.storeAmount}, ${table.cardType}, ${table.bankTranId}) = 0)`,
    ),
    check(
      'subscription_payments_gateway_check',
      sql`(${table.storeAmount} IS NULL OR (${table.storeAmount} >= 0
          AND ${table.storeAmount} <= ${table.total}
          AND ${table.storeAmount} = round(${table.storeAmount}, 2)))
        AND (${table.valId} IS NULL OR char_length(${table.valId}) BETWEEN 1 AND 64)
        AND (${table.cardType} IS NULL OR char_length(${table.cardType}) BETWEEN 1 AND 100)
        AND (${table.bankTranId} IS NULL OR char_length(${table.bankTranId}) BETWEEN 1 AND 100)`,
    ),
    check(
      'subscription_payments_receipt_check',
      sql`(${table.receiptNo} IS NULL OR ${table.receiptNo} ~ '^OMN-[0-9]{4}-[0-9]{2}-[0-9]{5,}$')
        AND (${table.receiptFileKey} IS NULL OR char_length(${table.receiptFileKey}) BETWEEN 1 AND 300)`,
    ),
  ],
);
```

**`SubscriptionPaymentLine`.** A payment keeps its lines as JSON: the line the person was shown (`BillingLine` from
part 1) plus the product's id, the price's id and the product's entitlements in the release the payment was quoted
from. Why so much: a payment for the next period may be applied weeks after it was paid (a renewal starts when the
paid days end). By then the newest release may have changed the product, or dropped it. With the copy, applying the
payment reads nothing but the payment, and the workspace gets exactly what it paid for (decision 3). Mine 48.

**`plan_coupons`, and no table of redemptions (mine 49).** The handoff of part 1 planned a separate table of who
used which coupon. It is not needed: a payment already names its coupon (`coupon_id`) and how many of a "first N
months" coupon's months it used (`coupon_months`). So "how many months did this workspace already get" is the sum
of `coupon_months` over its paid payments with that coupon, and "has it paid before" is "does it have a paid
payment". One table less is one copy less that could disagree. The coupon only counts its uses (`uses`), because the
console (24d) lists that number for every coupon, and because the use is counted under the coupon row's lock when a
payment is paid (B6).

Some details of the coupon's checks:

- `code_check`: upper case only. `planCouponCodeSchema` (part 1) already makes "launch50" into "LAUNCH50", so the
  unique key on `code` is case-blind in practice: two coupons can never be told apart only by case.
- `value_check`: a percent is whole, from 1 to 100, like a shop coupon's. 100 makes the period free, which is a real
  use ("first month free"). An amount is to the paisa.
- `months_check`: `months` comes with `first_months` and only with it, at most 36 (`PLAN_COUPON_MAX_MONTHS`). Each
  side is `(x) = (y IS NOT NULL)`, which is always true or false, never `NULL` (24a.2's trap: a check that gives
  `NULL` lets the row through).
- `plan_codes_check`: the plans a coupon is for, as codes. An empty list means every plan. A `CHECK` cannot look at
  an array's items one by one, but it can match the whole list joined by commas against a pattern that repeats the
  plan code's pattern. `array_to_string` silently drops `NULL` items, so `array_position(…, NULL) IS NULL` refuses
  them first; otherwise `{growth, NULL}` would pass as `growth`. Codes, not ids: the console's form and
  `judgePlanCoupon()` both speak codes, and a plan's code is fixed once it was released (0091).
- `uses` has no upper bound. It may pass `max_uses`: two people who took the last use at the same moment have both
  paid, and both keep it (B6).

**`subscription_receipt_counters`.** One row per fiscal year (`2026-27`), with the last number given. No `tenant_id`:
the numbers are Omnivo's, across every workspace (`OMN-2026-27-00001`). The settle (part 3) takes the next number
with one statement, `INSERT … ON CONFLICT (fiscal_year) DO UPDATE SET last_number = last_number + 1 RETURNING
last_number`, inside the transaction that marks the payment paid. The first receipt of a year makes the row; every
later one waits for the row's lock until the one before it commits. A rollback gives the number back. That is how
the numbers have no gap (B7), with no sequence (a sequence never gives a number back, so a failed settle would leave
a gap).

**`subscription_payments`.** One row per try to pay. The columns, in groups:

- **What it buys:** `kind` (start, renew, upgrade, downgrade or add-ons, part 1's `SUBSCRIPTION_CHANGE_KINDS`), the
  release the prices came from, the plan with its price and copies of its code and names (like the subscription:
  `omnivo_app` reads this row for the Plan and billing page and has no right on any `plan_*` table), the interval,
  the lines, and the days (`starts_at`, `ends_at`).
- **`plan_rank` (mine 50).** What the plan costs a month as bought (`monthlyRankOf()` of part 1). It is copied onto
  the subscription when the payment is applied. The next payment's "bigger or smaller" (B2) then compares with what
  was really paid, not with a newer release's price for the same plan: if the team raises Growth's price, a
  workspace on the old price must not find that the same plan is now an "upgrade".
- **The money:** `subtotal`, `discount`, `credit` and `total`, as `billingChargeOf()` left them, plus the coupon's id,
  a copy of its code (for the page and the receipt) and `coupon_months`.
- **How it went:** `status`, `paid_at`, `applied_at` (when its days began to count), and the gateway's answer, as in
  the shop's `storefront_payments`: `val_id`, `card_type` ("BKASH-BKash"), `bank_tran_id` and `store_amount`.
- **The receipt:** `receipt_no`, given in the transaction that marks it paid, and `receipt_file_key`, the PDF's place
  in the storage once the worker drew it (decision 47).

The keys and indexes:

- `(tenant_id, id)` is unique, so the subscription's waiting period can point at a payment **of its own workspace**
  with a two-column key (below).
- `tran_id` and `val_id` are unique across **all** workspaces, not per workspace as in the shop. The shop's host
  names the workspace before the gateway's post is read; Omnivo's own return and notice (part 1's
  `BILLING_RETURN_PATH`) have nothing but the `tran_id`, so it must name one payment in the whole database. The
  `val_id` key makes sure one validation can pay one try only, which stops a replayed answer from paying a second
  try.
- `started_idx` is partial (`WHERE status = 'started'`): the 30-minute sweep (B8) looks across every workspace for
  tries still started, and there are only ever a few.
- `(plan_product_id, plan_price_id)` points at `plan_prices (product_id, id)`, as on the subscription: the price must
  be the plan's own.

The checks, each holding one rule:

- `money_check`: every amount to the paisa and never below zero, the coupon and the credit together never more than
  the lines cost, and `total = subtotal − discount − credit`, **or** exactly ৳10 when that difference is between
  ৳0.01 and ৳9.99 (B4). So a total of ৳10 for ৳12 left is refused, and so is ৳9.
- `method_check`: how it is paid follows from the total. `none` exactly when the total is ৳0. Only a gateway payment
  has a `tran_id`, and it always has one, in the shape the API makes (20 upper-case letters and digits). A payment
  that does not go through the gateway (`none`, or a bank transfer typed by Finance in 24d) is `paid` from its first
  moment: nothing is waiting for an answer.
- `coupon_check`: the credit belongs to an upgrade only (the unused days of the plan it replaces). A coupon is never
  on an add-ons payment (`billing_coupon_not_for_addons`). Without a coupon, the discount and `coupon_months` are 0.
- `status_check`: `paid` exactly when `paid_at` and `receipt_no` are there; only a paid payment is applied; the PDF
  comes after the number; a paid gateway payment has the gateway's `val_id` and `store_amount`, and no other payment
  has any of the gateway's answer.
- `gateway_check`: what the gateway pays out is never more than the total, and its words have a length a page can
  show. The API cuts a longer card name before it writes it, as the shop does, so a payment is never left unrecorded
  for a long name.

### The subscription's new columns and its add-ons

```diff
@@ -1,4 +1,10 @@
-import { PLAN_NAME_MAX, SUBSCRIPTION_PERIOD_KINDS, type PlanEntitlement } from '@omnivo/contracts';
+import {
+  BILLING_ADDON_MAX_QUANTITY,
+  PLAN_INTERVALS,
+  PLAN_NAME_MAX,
+  SUBSCRIPTION_PERIOD_KINDS,
+  type PlanEntitlement,
+} from '@omnivo/contracts';
 import { sql } from 'drizzle-orm';
 import {
   check,
@@ -6,13 +12,16 @@ import {
   index,
   integer,
   jsonb,
+  numeric,
   pgTable,
+  primaryKey,
   text,
   timestamp,
   uuid,
 } from 'drizzle-orm/pg-core';
 import { baseColumns } from '../base-columns.js';
 import { planPrices, planProducts, planReleases } from './plans.js';
+import { subscriptionPayments } from './subscription-payments.js';
 import { tenants } from './tenants.js';
 
 // Step 24a: what each workspace has bought and until when (decisions 3, 4 and 6).
@@ -65,6 +74,14 @@ export const tenantSubscriptions = pgTable(
     graceEndsAt: timestamp('grace_ends_at', { withTimezone: true }),
     // The plan the website's button named at sign-up (?plan=growth). It gives nothing (decision 7)
     chosenPlanCode: text('chosen_plan_code'),
+    // Step 24b. The interval paid for and what the plan cost a month as bought (the payment's
+    // plan_rank): the next payment's "bigger or smaller" (B2) compares with these, not with a
+    // newer release. Both only on a paid period (the check below)
+    interval: text('interval', { enum: PLAN_INTERVALS }),
+    planRank: numeric('plan_rank', { precision: 19, scale: 4 }),
+    // A paid period that waits for this one to end (B3: one at most): a renewal, a downgrade, or
+    // a plan bought in the trial (B1). The sweep starts it when its day comes
+    nextPaymentId: uuid('next_payment_id'),
     createdAt: baseColumns().createdAt,
     updatedAt: baseColumns().updatedAt,
     // A staff member (24d), or NULL when the system changed it (the sweep, a payment). No foreign
@@ -85,6 +102,17 @@ export const tenantSubscriptions = pgTable(
       columns: [table.releaseNumber],
       foreignColumns: [planReleases.number],
     }),
+    // The waiting payment is one of this workspace's own: (tenant_id, next_payment_id) →
+    // subscription_payments (tenant_id, id). NULL skips it (MATCH SIMPLE)
+    foreignKey({
+      name: 'tenant_subscriptions_next_payment_fk',
+      columns: [table.tenantId, table.nextPaymentId],
+      foreignColumns: [subscriptionPayments.tenantId, subscriptionPayments.id],
+    }),
+    // The sweep that starts waiting periods looks only at the rows that have one
+    index('tenant_subscriptions_next_payment_idx')
+      .on(table.nextPaymentId)
+      .where(sql`${table.nextPaymentId} IS NOT NULL`),
     // The reminders (24d) and the trial-to-Free sweep look across every workspace for periods
     // that end soon or have ended. A free plan (NULL) is never in that list
     index('tenant_subscriptions_access_ends_idx')
@@ -142,5 +170,73 @@ export const tenantSubscriptions = pgTable(
       'tenant_subscriptions_entitlements_check',
       sql`jsonb_typeof(${table.entitlements}) = 'array'`,
     ),
+    // Step 24b: the interval and the rank belong to a paid period, and to it alone. A trial and a
+    // free plan have neither (a free plan's ৳0 is not a rank to compare with). A period waits
+    // only behind one that ends: never behind a free plan
+    check(
+      'tenant_subscriptions_paid_check',
+      sql`(${table.periodKind} = 'paid') = (${table.interval} IS NOT NULL)
+        AND (${table.periodKind} = 'paid') = (${table.planRank} IS NOT NULL)
+        AND (${table.interval} IS NULL OR ${table.interval} IN (${sql.raw(PLAN_INTERVALS.map((interval) => `'${interval}'`).join(', '))}))
+        AND (${table.planRank} IS NULL OR (${table.planRank} >= 0 AND ${table.planRank} < 1000000000000))
+        AND (${table.nextPaymentId} IS NULL OR ${table.periodKind} <> 'free')`,
+    ),
+  ],
+);
+
+// Step 24b: the add-ons and modules a workspace has now, one row per product, beside its plan
+// (B5). The plan's own rows stay in tenant_subscriptions.entitlements; these are added to them by
+// combineEntitlements() (24a's workspace-plan.ts reads both). Each row keeps its product's
+// entitlements as they were bought, like the plan (decision 3).
+//
+// Written only by omnivo_platform, when a payment is applied: an add-ons payment raises the
+// quantities at once, a period's payment replaces the whole list when its days start (so fewer
+// add-ons take effect at the period's end). The ERP reads it, like the subscription
+export const tenantSubscriptionItems = pgTable(
+  'tenant_subscription_items',
+  {
+    // The workspace's subscription, not only the workspace: an item without its subscription row
+    // would be an add-on to nothing
+    tenantId: uuid('tenant_id')
+      .notNull()
+      .references(() => tenantSubscriptions.tenantId),
+    productId: uuid('product_id')
+      .notNull()
+      .references(() => planProducts.id),
+    // Copies of the product's, for omnivo_app (it has no right on plan_*). The type is addon or
+    // module, never plan (the check below and 0097's guard)
+    code: text('code').notNull(),
+    type: text('type', { enum: ['addon', 'module'] }).notNull(),
+    nameEn: text('name_en').notNull(),
+    nameBn: text('name_bn'),
+    // "5 more users" × 2: each limit row adds its number this many times (combineEntitlements)
+    quantity: integer('quantity').notNull(),
+    entitlements: jsonb('entitlements').$type<PlanEntitlement[]>().notNull(),
+    createdAt: baseColumns().createdAt,
+    updatedAt: baseColumns().updatedAt,
+  },
+  (table) => [
+    primaryKey({
+      name: 'tenant_subscription_items_pkey',
+      columns: [table.tenantId, table.productId],
+    }),
+    check('tenant_subscription_items_type_check', sql`${table.type} IN ('addon', 'module')`),
+    check(
+      'tenant_subscription_items_code_check',
+      sql`${table.code} ~ ${sql.raw(`'${PLAN_CODE_PATTERN}'`)}`,
+    ),
+    check(
+      'tenant_subscription_items_name_check',
+      sql`char_length(${table.nameEn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))}
+        AND (${table.nameBn} IS NULL OR char_length(${table.nameBn}) BETWEEN 1 AND ${sql.raw(String(PLAN_NAME_MAX))})`,
+    ),
+    check(
+      'tenant_subscription_items_quantity_check',
+      sql`${table.quantity} BETWEEN 1 AND ${sql.raw(String(BILLING_ADDON_MAX_QUANTITY))}`,
+    ),
+    check(
+      'tenant_subscription_items_entitlements_check',
+      sql`jsonb_typeof(${table.entitlements}) = 'array'`,
+    ),
   ],
 );
```

```diff
@@ -61,4 +61,5 @@ export * from './storefront-shipping.js';
 export * from './storefront-payouts.js';
 export * from './platform.js';
 export * from './plans.js';
+export * from './subscription-payments.js';
 export * from './subscriptions.js';
```

**`interval` and `plan_rank`.** What part 1's `BillingCurrent` needs about the period running now: the interval paid
for and the rank as bought (mine 50). `paid_check` says both are there exactly on a paid period. A trial and a free
plan have neither; a free plan's ৳0 is not a rank to compare with, because `billingChangeOf()` never asks for it on a
free plan.

**`next_payment_id`: the period that waits (B3).** A renewal, a downgrade, or a plan bought during the trial (B1)
does not start now; it waits for the running days to end. The subscription names that payment, and `hasNextPeriod`
in `BillingCurrent` is simply "this is not `NULL`". One column, so one waiting period at most, held by the database
itself. Three rules hold it:

- The key is two columns, `(tenant_id, next_payment_id)` → `subscription_payments (tenant_id, id)`. A payment of
  another workspace cannot be named, even by a bug that has the wrong id.
- `paid_check`'s last line: a free plan never has a period waiting behind it. It never ends, so a payment bought on it
  starts at once (`billingChangeOf()` answers `start`, now).
- A trigger in 0097 (step 7 below): only a paid, whole period that has not started may wait.

The partial index `next_payment_idx` is for the sweep that starts a waiting period when its day comes (part 3): it
looks only at the few rows that have one.

**`tenant_subscription_items`.** The add-ons and modules a workspace has now, one row per product (the primary key
is the workspace and the product). Its foreign key points at `tenant_subscriptions`, not only at `tenants`: an add-on
row without its subscription row would be an add-on to nothing. It keeps copies of the product's code, type and names
(for `omnivo_app`, which has no right on `plan_*`), the quantity ("5 more users" × 2), and the product's entitlements
as they were bought. Part 3 reads these rows next to the plan's into `combineEntitlements()` (24a's
`workspace-plan.ts`), which adds each limit row's number once per quantity.

The type is `addon` or `module`, never `plan`: `combineEntitlements()` starts every limit from the plan, so a plan in
this table would be counted twice (and the function throws for two plans). The quantity's top is the contract's
`BILLING_ADDON_MAX_QUANTITY` (100).

Why this table and not a list on the subscription: an add-ons payment raises one product's quantity in the middle of
a period (B5), and a period's payment replaces the whole list when its days start. Rows with their own key make both
plain `UPDATE` and `DELETE` + `INSERT`, and the key refuses the same add-on twice.

### The migrations

drizzle-kit writes 0096 from the two schema files:

```bash
cd packages/db
pnpm generate --name=subscription-payments
pnpm generate --custom --name=subscription-payments-rules
```

The second command makes an empty 0097, which you fill with the file below. Both also write their snapshot in
`migrations/meta/` and a line in `_journal.json`; commit those with the SQL.

```sql
CREATE TABLE "plan_coupons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"kind" text NOT NULL,
	"value" numeric(19, 4) NOT NULL,
	"duration" text NOT NULL,
	"months" smallint,
	"plan_codes" text[] DEFAULT '{}'::text[] NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"max_uses" integer,
	"uses" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plan_coupons_code_key" UNIQUE("code"),
	CONSTRAINT "plan_coupons_code_check" CHECK ("plan_coupons"."code" ~ '^[A-Z0-9][A-Z0-9-]{2,19}$'),
	CONSTRAINT "plan_coupons_values_check" CHECK ("plan_coupons"."kind" IN ('percent', 'amount')
        AND "plan_coupons"."duration" IN ('first_payment', 'first_months')),
	CONSTRAINT "plan_coupons_value_check" CHECK (("plan_coupons"."kind" = 'percent' AND "plan_coupons"."value" BETWEEN 1 AND 100
          AND "plan_coupons"."value" = round("plan_coupons"."value"))
        OR ("plan_coupons"."kind" = 'amount' AND "plan_coupons"."value" > 0 AND "plan_coupons"."value" < 1000000000000
          AND "plan_coupons"."value" = round("plan_coupons"."value", 2))),
	CONSTRAINT "plan_coupons_months_check" CHECK (("plan_coupons"."duration" = 'first_months') = ("plan_coupons"."months" IS NOT NULL)
        AND ("plan_coupons"."months" IS NULL OR "plan_coupons"."months" BETWEEN 1 AND 36)),
	CONSTRAINT "plan_coupons_plan_codes_check" CHECK (cardinality("plan_coupons"."plan_codes") <= 20
        AND array_position("plan_coupons"."plan_codes", NULL) IS NULL
        AND (cardinality("plan_coupons"."plan_codes") = 0
          OR array_to_string("plan_coupons"."plan_codes", ',') ~ '^[a-z][a-z0-9_]{1,39}(,[a-z][a-z0-9_]{1,39})*$')),
	CONSTRAINT "plan_coupons_dates_check" CHECK ("plan_coupons"."starts_at" IS NULL OR "plan_coupons"."ends_at" IS NULL OR "plan_coupons"."ends_at" > "plan_coupons"."starts_at"),
	CONSTRAINT "plan_coupons_uses_check" CHECK ("plan_coupons"."uses" >= 0 AND ("plan_coupons"."max_uses" IS NULL OR "plan_coupons"."max_uses" >= 1))
);
--> statement-breakpoint
CREATE TABLE "subscription_payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"kind" text NOT NULL,
	"method" text NOT NULL,
	"tran_id" text,
	"release_number" integer NOT NULL,
	"plan_product_id" uuid NOT NULL,
	"plan_price_id" uuid NOT NULL,
	"plan_code" text NOT NULL,
	"plan_name_en" text NOT NULL,
	"plan_name_bn" text,
	"interval" text NOT NULL,
	"plan_rank" numeric(19, 4) NOT NULL,
	"lines" jsonb NOT NULL,
	"subtotal" numeric(19, 4) NOT NULL,
	"discount" numeric(19, 4) DEFAULT '0' NOT NULL,
	"credit" numeric(19, 4) DEFAULT '0' NOT NULL,
	"total" numeric(19, 4) NOT NULL,
	"coupon_id" uuid,
	"coupon_code" text,
	"coupon_months" smallint DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"applied_at" timestamp with time zone,
	"val_id" text,
	"card_type" text,
	"bank_tran_id" text,
	"store_amount" numeric(19, 4),
	"receipt_no" text,
	"receipt_file_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_payments_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "subscription_payments_receipt_no_key" UNIQUE("receipt_no"),
	CONSTRAINT "subscription_payments_values_check" CHECK ("subscription_payments"."status" IN ('started', 'not_opened', 'paid', 'failed', 'cancelled', 'expired')
        AND "subscription_payments"."kind" IN ('start', 'renew', 'upgrade', 'downgrade', 'addons')
        AND "subscription_payments"."method" IN ('sslcommerz', 'none', 'bank_transfer')
        AND "subscription_payments"."interval" IN ('month', 'year')),
	CONSTRAINT "subscription_payments_plan_check" CHECK ("subscription_payments"."plan_code" ~ '^[a-z][a-z0-9_]{1,39}$'
        AND char_length("subscription_payments"."plan_name_en") BETWEEN 1 AND 40
        AND ("subscription_payments"."plan_name_bn" IS NULL OR char_length("subscription_payments"."plan_name_bn") BETWEEN 1 AND 40)),
	CONSTRAINT "subscription_payments_lines_check" CHECK (jsonb_typeof("subscription_payments"."lines") = 'array'
        AND jsonb_array_length("subscription_payments"."lines") BETWEEN 1 AND 11),
	CONSTRAINT "subscription_payments_money_check" CHECK ("subscription_payments"."subtotal" >= 0 AND "subscription_payments"."subtotal" < 1000000000000
        AND "subscription_payments"."subtotal" = round("subscription_payments"."subtotal", 2)
        AND "subscription_payments"."discount" >= 0 AND "subscription_payments"."discount" = round("subscription_payments"."discount", 2)
        AND "subscription_payments"."credit" >= 0 AND "subscription_payments"."credit" = round("subscription_payments"."credit", 2)
        AND "subscription_payments"."discount" + "subscription_payments"."credit" <= "subscription_payments"."subtotal"
        AND "subscription_payments"."plan_rank" >= 0 AND "subscription_payments"."plan_rank" < 1000000000000
        AND ("subscription_payments"."total" = "subscription_payments"."subtotal" - "subscription_payments"."discount" - "subscription_payments"."credit"
          OR ("subscription_payments"."total" = 10.0000
            AND "subscription_payments"."subtotal" - "subscription_payments"."discount" - "subscription_payments"."credit" > 0
            AND "subscription_payments"."subtotal" - "subscription_payments"."discount" - "subscription_payments"."credit" < 10.0000))),
	CONSTRAINT "subscription_payments_method_check" CHECK (("subscription_payments"."method" = 'none') = ("subscription_payments"."total" = 0)
        AND ("subscription_payments"."method" = 'sslcommerz') = ("subscription_payments"."tran_id" IS NOT NULL)
        AND ("subscription_payments"."method" = 'sslcommerz' OR "subscription_payments"."status" = 'paid')
        AND ("subscription_payments"."tran_id" IS NULL OR "subscription_payments"."tran_id" ~ '^[A-Z0-9]{20}$')),
	CONSTRAINT "subscription_payments_coupon_check" CHECK (("subscription_payments"."kind" = 'upgrade' OR "subscription_payments"."credit" = 0)
        AND ("subscription_payments"."coupon_id" IS NULL) = ("subscription_payments"."coupon_code" IS NULL)
        AND ("subscription_payments"."coupon_id" IS NOT NULL OR ("subscription_payments"."discount" = 0 AND "subscription_payments"."coupon_months" = 0))
        AND ("subscription_payments"."kind" <> 'addons' OR "subscription_payments"."coupon_id" IS NULL)
        AND "subscription_payments"."coupon_months" BETWEEN 0 AND 12),
	CONSTRAINT "subscription_payments_dates_check" CHECK ("subscription_payments"."ends_at" > "subscription_payments"."starts_at"),
	CONSTRAINT "subscription_payments_status_check" CHECK (("subscription_payments"."status" = 'paid') = ("subscription_payments"."paid_at" IS NOT NULL)
        AND ("subscription_payments"."status" = 'paid') = ("subscription_payments"."receipt_no" IS NOT NULL)
        AND ("subscription_payments"."applied_at" IS NULL OR "subscription_payments"."status" = 'paid')
        AND ("subscription_payments"."receipt_file_key" IS NULL OR "subscription_payments"."receipt_no" IS NOT NULL)
        AND (("subscription_payments"."status" = 'paid' AND "subscription_payments"."method" = 'sslcommerz')
          = ("subscription_payments"."val_id" IS NOT NULL AND "subscription_payments"."store_amount" IS NOT NULL))
        AND ("subscription_payments"."val_id" IS NOT NULL
          OR num_nonnulls("subscription_payments"."store_amount", "subscription_payments"."card_type", "subscription_payments"."bank_tran_id") = 0)),
	CONSTRAINT "subscription_payments_gateway_check" CHECK (("subscription_payments"."store_amount" IS NULL OR ("subscription_payments"."store_amount" >= 0
          AND "subscription_payments"."store_amount" <= "subscription_payments"."total"
          AND "subscription_payments"."store_amount" = round("subscription_payments"."store_amount", 2)))
        AND ("subscription_payments"."val_id" IS NULL OR char_length("subscription_payments"."val_id") BETWEEN 1 AND 64)
        AND ("subscription_payments"."card_type" IS NULL OR char_length("subscription_payments"."card_type") BETWEEN 1 AND 100)
        AND ("subscription_payments"."bank_tran_id" IS NULL OR char_length("subscription_payments"."bank_tran_id") BETWEEN 1 AND 100)),
	CONSTRAINT "subscription_payments_receipt_check" CHECK (("subscription_payments"."receipt_no" IS NULL OR "subscription_payments"."receipt_no" ~ '^OMN-[0-9]{4}-[0-9]{2}-[0-9]{5,}$')
        AND ("subscription_payments"."receipt_file_key" IS NULL OR char_length("subscription_payments"."receipt_file_key") BETWEEN 1 AND 300))
);
--> statement-breakpoint
CREATE TABLE "subscription_receipt_counters" (
	"fiscal_year" text PRIMARY KEY NOT NULL,
	"last_number" integer NOT NULL,
	CONSTRAINT "subscription_receipt_counters_year_check" CHECK ("subscription_receipt_counters"."fiscal_year" ~ '^[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "subscription_receipt_counters_number_check" CHECK ("subscription_receipt_counters"."last_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "tenant_subscription_items" (
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"code" text NOT NULL,
	"type" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text,
	"quantity" integer NOT NULL,
	"entitlements" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_subscription_items_pkey" PRIMARY KEY("tenant_id","product_id"),
	CONSTRAINT "tenant_subscription_items_type_check" CHECK ("tenant_subscription_items"."type" IN ('addon', 'module')),
	CONSTRAINT "tenant_subscription_items_code_check" CHECK ("tenant_subscription_items"."code" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "tenant_subscription_items_name_check" CHECK (char_length("tenant_subscription_items"."name_en") BETWEEN 1 AND 40
        AND ("tenant_subscription_items"."name_bn" IS NULL OR char_length("tenant_subscription_items"."name_bn") BETWEEN 1 AND 40)),
	CONSTRAINT "tenant_subscription_items_quantity_check" CHECK ("tenant_subscription_items"."quantity" BETWEEN 1 AND 100),
	CONSTRAINT "tenant_subscription_items_entitlements_check" CHECK (jsonb_typeof("tenant_subscription_items"."entitlements") = 'array')
);
--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "interval" text;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "plan_rank" numeric(19, 4);--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD COLUMN "next_payment_id" uuid;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_coupon_id_plan_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."plan_coupons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_plan_product_fk" FOREIGN KEY ("plan_product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_plan_price_fk" FOREIGN KEY ("plan_product_id","plan_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_release_fk" FOREIGN KEY ("release_number") REFERENCES "public"."plan_releases"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscription_items" ADD CONSTRAINT "tenant_subscription_items_tenant_id_tenant_subscriptions_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant_subscriptions"("tenant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_subscription_items" ADD CONSTRAINT "tenant_subscription_items_product_id_plan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscription_payments_tenant_created_idx" ON "subscription_payments" USING btree ("tenant_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_payments_tran_id_idx" ON "subscription_payments" USING btree ("tran_id") WHERE "subscription_payments"."tran_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_payments_val_id_idx" ON "subscription_payments" USING btree ("val_id") WHERE "subscription_payments"."val_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "subscription_payments_started_idx" ON "subscription_payments" USING btree ("created_at") WHERE "subscription_payments"."status" = 'started';--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_next_payment_fk" FOREIGN KEY ("tenant_id","next_payment_id") REFERENCES "public"."subscription_payments"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_subscriptions_next_payment_idx" ON "tenant_subscriptions" USING btree ("next_payment_id") WHERE "tenant_subscriptions"."next_payment_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_subscriptions" ADD CONSTRAINT "tenant_subscriptions_paid_check" CHECK (("tenant_subscriptions"."period_kind" = 'paid') = ("tenant_subscriptions"."interval" IS NOT NULL)
        AND ("tenant_subscriptions"."period_kind" = 'paid') = ("tenant_subscriptions"."plan_rank" IS NOT NULL)
        AND ("tenant_subscriptions"."interval" IS NULL OR "tenant_subscriptions"."interval" IN ('month', 'year'))
        AND ("tenant_subscriptions"."plan_rank" IS NULL OR ("tenant_subscriptions"."plan_rank" >= 0 AND "tenant_subscriptions"."plan_rank" < 1000000000000))
        AND ("tenant_subscriptions"."next_payment_id" IS NULL OR "tenant_subscriptions"."period_kind" <> 'free'));
```

Nothing to change by hand in 0096. Two things to notice. First, the three new columns of `tenant_subscriptions` are
added with no default, so every row that exists gets `NULL`, and `paid_check` holds for all of them: 24a's code only
ever writes trial and free periods. Second, the old API keeps running while this migration runs (CLAUDE.md,
"Migrations run on production at the main deploy"). It never reads the new tables, and every row it writes still
passes the new check, so nothing changes for it.

```sql
-- Custom SQL migration file, put your code below! --
-- Step 24b: who may read and write the payments, the add-ons, the coupons and the receipt numbers.
-- 0096 made the four tables and the subscription's three new columns; this file adds row-level
-- security to the two that belong to a workspace, lets the ERP only read them, lets the platform's
-- role write all four, and adds the rules a CHECK cannot hold.
--
-- Safe while the old API still runs: the old code never reads the new tables, and the three new
-- columns of tenant_subscriptions are NULL on every row it writes (it writes only trial and free
-- periods, which tenant_subscriptions_paid_check wants without them).

-- 1) Row-level security on the two tables with a tenant_id, like every tenant table
--    (rls-coverage.tenant-leak.int.spec.ts). Both are new and empty, so FORCE needs no backfill
--    first (0095's order)
ALTER TABLE subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscription_payments
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE tenant_subscription_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscription_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_subscription_items
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- 2) The ERP may only read its own payments (the Plan and billing page) and its own add-ons (the
--    guard's entitlements), as 0095 did for the subscription. The init script's default
--    privileges gave omnivo_app every right on these four tables; a bug in a workspace's route
--    could otherwise mark its own payment paid. The coupons and the receipt counter are closed to
--    it, like every plan_* table (0091): a workspace never sees another's coupon or the number
--    of receipts Omnivo gave
REVOKE ALL ON subscription_payments, tenant_subscription_items, plan_coupons,
  subscription_receipt_counters FROM omnivo_app;
GRANT SELECT ON subscription_payments, tenant_subscription_items TO omnivo_app;

-- 3) The platform's role writes them: the checkout and the settle (as omnivo_platform inside the
--    member's transaction), the gateway's return and notice (no workspace known yet), the
--    worker's sweeps and receipt, and the console (24d).
--
--    A payment is made and then only answered: its status, the gateway's answer, the days (moved
--    only until it is applied, step 5), and the receipt. What it buys and costs is not in the
--    list, so the grant already stops a change of it; step 5's guard stops everyone else. No
--    DELETE: a try is kept for ever
GRANT SELECT, INSERT ON subscription_payments TO omnivo_platform;
GRANT UPDATE (status, starts_at, ends_at, paid_at, applied_at, val_id, card_type, bank_tran_id,
  store_amount, receipt_no, receipt_file_key, updated_at) ON subscription_payments TO omnivo_platform;

--    The add-ons are replaced whole when a period's payment starts its days (DELETE, then
--    INSERT), and raised by an add-ons payment (UPDATE of the quantity)
GRANT SELECT, INSERT, DELETE ON tenant_subscription_items TO omnivo_platform;
GRANT UPDATE (name_en, name_bn, quantity, entitlements, updated_at)
  ON tenant_subscription_items TO omnivo_platform;

--    The return and the notice know only the tran_id, and the sweeps look across every
--    workspace, so the role sees every row, as on tenant_subscriptions (0095). It still has no
--    right on any other workspace table: it can see who paid what, never their books
CREATE POLICY platform_read ON subscription_payments
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON subscription_payments
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_update ON subscription_payments
  FOR UPDATE TO omnivo_platform USING (true) WITH CHECK (true);

CREATE POLICY platform_read ON tenant_subscription_items
  FOR SELECT TO omnivo_platform USING (true);
CREATE POLICY platform_insert ON tenant_subscription_items
  FOR INSERT TO omnivo_platform WITH CHECK (true);
CREATE POLICY platform_update ON tenant_subscription_items
  FOR UPDATE TO omnivo_platform USING (true) WITH CHECK (true);
CREATE POLICY platform_delete ON tenant_subscription_items
  FOR DELETE TO omnivo_platform USING (true);

--    The coupons: made and changed by the console (24d), never deleted (a payment names one).
--    Every column may change but the id and who made it; step 8 fixes what a used one may not
GRANT SELECT, INSERT ON plan_coupons TO omnivo_platform;
GRANT UPDATE (code, kind, value, duration, months, plan_codes, starts_at, ends_at, max_uses, uses,
  archived_at, updated_at, updated_by, version) ON plan_coupons TO omnivo_platform;

--    The receipt counter: a year's row is made by its first receipt and then counted up
GRANT SELECT, INSERT, UPDATE (last_number) ON subscription_receipt_counters TO omnivo_platform;

--    The subscription's three new columns, next to 0095's list
GRANT UPDATE (interval, plan_rank, next_payment_id) ON tenant_subscriptions TO omnivo_platform;

-- 4) The plan a payment names is a plan, and plan_code is its code: 0095's guard for the
--    subscription, here for the payment, because applying the payment copies both onto the
--    subscription. Only on INSERT: step 5 fixes both once made
CREATE FUNCTION subscription_payments_plan_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plan_products p
    WHERE p.id = NEW.plan_product_id AND p.type = 'plan' AND p.code = NEW.plan_code
  ) THEN
    RAISE EXCEPTION 'payment % names product % as its plan %, which it is not',
      NEW.id, NEW.plan_product_id, NEW.plan_code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_plan_kind';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER subscription_payments_plan_guard
  BEFORE INSERT ON subscription_payments
  FOR EACH ROW EXECUTE FUNCTION subscription_payments_plan_guard();

-- 5) A payment is the record of what a workspace was charged (B9: no refunds; a mistake is put
--    right by Finance in 24d). So, for everyone, the migrator and a hand-run fix too:
--    - it is never deleted
--    - what it buys and costs never changes once made
--    - paid is final: its day, the gateway's answer and its receipt number stay. A try that did
--      not pay may still become paid (SSLCommerz sometimes says failed first, and money that
--      arrived after the 30 minutes is still money), but nothing else: only a started try moves
--      to failed, cancelled, expired or not_opened
--    - once applied, its days are fixed (until then the API may move them)
CREATE FUNCTION subscription_payments_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'subscription payment % is kept for ever', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_kept';
  END IF;

  IF (NEW.id, NEW.tenant_id, NEW.kind, NEW.method, NEW.tran_id, NEW.release_number,
      NEW.plan_product_id, NEW.plan_price_id, NEW.plan_code, NEW.plan_name_en, NEW.plan_name_bn,
      NEW.interval, NEW.plan_rank, NEW.lines, NEW.subtotal, NEW.discount, NEW.credit, NEW.total,
      NEW.coupon_id, NEW.coupon_code, NEW.coupon_months, NEW.created_at, NEW.created_by)
    IS DISTINCT FROM
     (OLD.id, OLD.tenant_id, OLD.kind, OLD.method, OLD.tran_id, OLD.release_number,
      OLD.plan_product_id, OLD.plan_price_id, OLD.plan_code, OLD.plan_name_en, OLD.plan_name_bn,
      OLD.interval, OLD.plan_rank, OLD.lines, OLD.subtotal, OLD.discount, OLD.credit, OLD.total,
      OLD.coupon_id, OLD.coupon_code, OLD.coupon_months, OLD.created_at, OLD.created_by) THEN
    RAISE EXCEPTION 'subscription payment % cannot change what it buys or costs', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_fixed';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       OLD.status = 'started'
    OR (OLD.status IN ('not_opened', 'failed', 'cancelled', 'expired') AND NEW.status = 'paid')
  ) THEN
    RAISE EXCEPTION 'subscription payment % cannot move from % to %', OLD.id, OLD.status, NEW.status
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_status_move';
  END IF;

  IF OLD.status = 'paid' AND (NEW.paid_at, NEW.val_id, NEW.card_type, NEW.bank_tran_id,
      NEW.store_amount, NEW.receipt_no)
    IS DISTINCT FROM (OLD.paid_at, OLD.val_id, OLD.card_type, OLD.bank_tran_id,
      OLD.store_amount, OLD.receipt_no) THEN
    RAISE EXCEPTION 'subscription payment % was paid, so its answer and receipt stay', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_paid_fixed';
  END IF;

  IF OLD.applied_at IS NOT NULL AND (NEW.applied_at, NEW.starts_at, NEW.ends_at)
    IS DISTINCT FROM (OLD.applied_at, OLD.starts_at, OLD.ends_at) THEN
    RAISE EXCEPTION 'subscription payment % was applied, so its days stay', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_payments_applied_fixed';
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER subscription_payments_guard
  BEFORE UPDATE OR DELETE ON subscription_payments
  FOR EACH ROW EXECUTE FUNCTION subscription_payments_guard();

-- 6) An add-on row is the add-on or module it says, with that code: combineEntitlements() starts
--    every limit from the plan, so a plan in this table would be counted twice. Like step 4, for a
--    bug that copies the wrong product
CREATE FUNCTION tenant_subscription_items_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plan_products p
    WHERE p.id = NEW.product_id AND p.type = NEW.type AND p.code = NEW.code
  ) THEN
    RAISE EXCEPTION 'workspace % names product % as its % %, which it is not',
      NEW.tenant_id, NEW.product_id, NEW.type, NEW.code
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tenant_subscription_items_product';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tenant_subscription_items_guard
  BEFORE INSERT OR UPDATE ON tenant_subscription_items
  FOR EACH ROW EXECUTE FUNCTION tenant_subscription_items_guard();

-- 7) The period that waits (B3) is a whole period that was paid and has not started: never an
--    add-ons payment (it belongs to the days running now), never a try that did not pay, never one
--    already applied. The foreign key (0096) already makes it this workspace's own. Checked only
--    when the column is set to a new payment; clearing it is always allowed
CREATE FUNCTION tenant_subscriptions_next_payment_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.next_payment_id IS NOT NULL
     AND NEW.next_payment_id IS DISTINCT FROM OLD.next_payment_id
     AND NOT EXISTS (
       SELECT 1 FROM subscription_payments p
       WHERE p.tenant_id = NEW.tenant_id AND p.id = NEW.next_payment_id
         AND p.status = 'paid' AND p.applied_at IS NULL AND p.kind <> 'addons'
     ) THEN
    RAISE EXCEPTION 'workspace % cannot wait for payment %: it is not a paid period still to start',
      NEW.tenant_id, NEW.next_payment_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tenant_subscriptions_next_payment';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER tenant_subscriptions_next_payment_guard
  BEFORE UPDATE OF next_payment_id ON tenant_subscriptions
  FOR EACH ROW EXECUTE FUNCTION tenant_subscriptions_next_payment_guard();

-- 8) A coupon's uses only go up (they are counted when a payment is paid, B6), and once a payment
--    has taken it, what it gives is fixed: the payments and their receipts show its code, and a
--    coupon whose 10% became 50% would make the console's numbers lie about the earlier ones.
--    The days, the plans, the most uses and archiving may still change (the console ends a
--    coupon early, or gives it more uses)
CREATE FUNCTION plan_coupons_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'plan coupon % is kept: payments name it', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_kept';
  END IF;
  IF NEW.uses < OLD.uses THEN
    RAISE EXCEPTION 'plan coupon % cannot count fewer uses', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_uses_down';
  END IF;
  IF OLD.uses > 0 AND (NEW.code, NEW.kind, NEW.value, NEW.duration, NEW.months)
    IS DISTINCT FROM (OLD.code, OLD.kind, OLD.value, OLD.duration, OLD.months) THEN
    RAISE EXCEPTION 'plan coupon % was used, so what it gives stays', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_coupons_used_fixed';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_coupons_guard
  BEFORE UPDATE OR DELETE ON plan_coupons
  FOR EACH ROW EXECUTE FUNCTION plan_coupons_guard();

-- 9) The receipt numbers have no gap and never repeat (B7): a year's row starts at 1 and each
--    receipt adds exactly 1. The settle's INSERT … ON CONFLICT DO UPDATE SET last_number =
--    last_number + 1 does just that; a hand-run "fix" that set it back would give a number twice
--    (the unique key on receipt_no would then refuse a payment, not the fix). Never deleted
CREATE FUNCTION subscription_receipt_counters_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'receipt counter % is kept', OLD.fiscal_year
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_receipt_counters_kept';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.last_number <> 1 THEN
    RAISE EXCEPTION 'receipt counter % starts at 1, not %', NEW.fiscal_year, NEW.last_number
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_receipt_counters_next';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.fiscal_year <> OLD.fiscal_year
      OR NEW.last_number <> OLD.last_number + 1) THEN
    RAISE EXCEPTION 'receipt counter % goes from % to % only', OLD.fiscal_year, OLD.last_number,
      OLD.last_number + 1
      USING ERRCODE = 'check_violation', CONSTRAINT = 'subscription_receipt_counters_next';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER subscription_receipt_counters_guard
  BEFORE INSERT OR UPDATE OR DELETE ON subscription_receipt_counters
  FOR EACH ROW EXECUTE FUNCTION subscription_receipt_counters_guard();
```

**1) Row-level security** on the two tables with a `tenant_id`, the same `tenant_isolation` policy as every tenant
table. The leak suite's `rls-coverage` test fails on a table that has a `tenant_id` and no forced policy. Both tables
are new and empty, so there is no backfill to do before `FORCE` (0095 had to backfill first).

**2) The ERP only reads.** The init script gives `omnivo_app` every right on every new table by default. `REVOKE
ALL` on all four, then `SELECT` on the payments (the Plan and billing page lists them) and on the add-ons (the
entitlement guard reads them). The coupons and the counter stay closed to it, like every `plan_*` table: a workspace
never sees another workspace's coupon or how many receipts Omnivo gave. With the `REVOKE` taken out on purpose, the
check script's `omnivo_app` could set its own payment's status; with it, the update is refused.

**3) The platform's role writes.** Who runs as `omnivo_platform` in 24b: the checkout and the settle (inside the
member's own transaction, which has the workspace), the gateway's return and notice (which know no workspace yet),
the worker's sweeps and receipt, and later the console. The grants are as narrow as the work:

- **Payments:** `SELECT`, `INSERT`, and `UPDATE` on only the columns that answer a try: the status, the days, the
  paid and applied times, the gateway's answer and the receipt. What a payment buys and costs is not in the list, so
  the grant already refuses a change of it. No `DELETE`.
- **Add-ons:** `SELECT`, `INSERT`, `DELETE`, and `UPDATE` of the names, the quantity and the entitlements. Not of the
  workspace, the product, its code or its type: a row never becomes another add-on; it is deleted and another made.
- **Coupons:** `SELECT`, `INSERT`, `UPDATE` of every column but the id and who made it. No `DELETE`.
- **The counter:** `SELECT`, `INSERT`, `UPDATE` of the number.
- **The subscription:** `UPDATE` of the three new columns, next to 0095's list.

The return, the notice and the sweeps work across workspaces, so the role gets policies that see every row of the
two tenant tables (`USING (true)`), as 0095 did on the subscription. Policies on one table are combined with OR, so
for this role they open the table, while `tenant_isolation` still holds for `omnivo_app`. `omnivo_platform` still has
no right on any other workspace table: it can see who paid what, never a workspace's books.

**4) The payment's plan is a plan (`subscription_payments_plan_kind`).** The same rule as 0095's for the subscription,
for the same reason: a key compares columns, not values, so it cannot say `type = 'plan'`, and `plan_code` is a copy
that must not drift from its product. Applying a payment copies both onto the subscription, where 0095's trigger
would refuse a wrong one only at that later moment; refusing it when the payment is made gives the error next to its
cause. Only on `INSERT`: step 5 fixes both once the row is made.

**5) A payment is a record (the guard).** For everyone, the migrator and a hand-run fix on the server too, because
the grants stop only `omnivo_platform`:

- **Never deleted** (`subscription_payments_kept`). B9: there are no refunds in 24b; Finance puts a wrong payment
  right with a new row (24d), and the old one stays as the record of what happened.
- **What it buys and costs never changes** (`subscription_payments_fixed`). The trigger compares the whole group of
  those columns at once, as two row values with `IS DISTINCT FROM`, which treats two `NULL`s as equal (so a missing
  Bangla name or coupon on both sides is "no change") and one `NULL` against a value as a change.
- **The status moves only forward** (`subscription_payments_status_move`). A started try may become anything. A try
  that ended without money (not opened, failed, cancelled, expired) may still become paid, and nothing else: the
  gateway sometimes says "failed" first and "paid" a moment later, and money that arrived after the 30 minutes (B8)
  is still money that must count. A paid try never moves again.
- **Paid is final** (`subscription_payments_paid_fixed`): its day, the gateway's answer and its receipt number stay.
  The PDF's key may still be written; that is the worker's job after the payment is paid.
- **Once applied, its days are fixed** (`subscription_payments_applied_fixed`, mine 51). Before that, the API may move
  `starts_at` and `ends_at`. The case: a try is started for a period that starts now, the person pays 40 minutes
  later, or the subscription moved on in between (another try was paid first). The settle then works out the days
  again when it applies the payment. Once the days count, they are history.

With the status rule taken out on purpose, the check script could move a paid payment back to failed; with it, that
is refused by name.

**6) An add-on row is the add-on it says (`tenant_subscription_items_product`).** Its product must have the row's
type and code. The type check already refuses `plan`; this trigger catches a module stored as an add-on, or a code
copied from the wrong product.

**7) Only a paid, whole period waits (`tenant_subscriptions_next_payment`).** When `next_payment_id` is set to a new
payment, that payment must be paid, not applied, and not an add-ons payment (add-ons belong to the days running now,
and start at once; B5). Clearing the column is always allowed: that is what applying the waiting period does. The
trigger looks the payment up **in the row's own workspace**, so it also answers first for another workspace's
payment; the two-column key from 0096 holds that on its own too (the check script turns the trigger off once to
prove it).

**8) A used coupon keeps what it gives (`plan_coupons_uses_down`, `plan_coupons_used_fixed`, `plan_coupons_kept`).**
The uses only go up: they are counted when a payment is paid. Once a payment has taken a coupon, its code, kind,
value, duration and months stay: the payments and their receipts show the code, and a 10% coupon that became 50%
would make the console's numbers about the earlier payments untrue. Its days, its plans, its most uses and its
archiving may still change, so the console can end a coupon early or give it more uses. A coupon is never deleted: a
payment names it.

**9) The receipt numbers (`subscription_receipt_counters_next`, `…_kept`).** A year's row starts at 1, and each
change adds exactly 1. The settle's statement does just that. A hand-run "fix" that set the number back would give
a receipt number twice (the unique key on `receipt_no` would then refuse a customer's payment, not the fix), and one
that jumped ahead would leave a gap. Note how `INSERT … ON CONFLICT DO UPDATE` meets the trigger: the `BEFORE INSERT`
trigger first sees the row with `1` (and lets it pass), then the conflict turns it into an `UPDATE`, and the `BEFORE
UPDATE` trigger sees `last_number + 1`. Both rules hold for the one statement.

### 24a's tests and the new check

`tenant_subscriptions_paid_check` refuses a paid period without its interval and rank, and 24a's test code writes
paid periods by hand. Two files change with this part, or the integration suites fail.

```diff
@@ -104,19 +104,24 @@ export async function setPlan(
       SET period_kind = 'trial', plan_product_id = NULL, plan_price_id = NULL,
           release_number = NULL, plan_code = NULL, plan_name_en = NULL, plan_name_bn = NULL,
           entitlements = '[]', access_ends_at = ${ends},
-          grace_ends_at = ${new Date(ends.getTime() + GRACE_DAYS * DAY_MS)}
+          grace_ends_at = ${new Date(ends.getTime() + GRACE_DAYS * DAY_MS)},
+          interval = NULL, plan_rank = NULL, next_payment_id = NULL
       WHERE tenant_id = ${tenantId}`;
   } else {
     const { plan } = state;
     const ends = state.kind === 'paid' ? new Date(now + (state.endsInDays ?? 30) * DAY_MS) : null;
     const grace = ends === null ? null : new Date(ends.getTime() + GRACE_DAYS * DAY_MS);
+    // 24b.2: a paid period has its interval and its monthly rank (tenant_subscriptions_paid_check);
+    // a free plan has neither. The rank's number only matters to 24b's change rules, not here
+    const paid = state.kind === 'paid';
     await sql`
       UPDATE tenant_subscriptions
       SET period_kind = ${state.kind}, plan_product_id = ${plan.productId},
           plan_price_id = ${plan.priceId}, release_number = ${plan.releaseNumber},
           plan_code = ${plan.code}, plan_name_en = 'Business', plan_name_bn = NULL,
           entitlements = ${sql.json(state.entitlements)}, access_ends_at = ${ends},
-          grace_ends_at = ${grace}
+          grace_ends_at = ${grace}, interval = ${paid ? 'month' : null},
+          plan_rank = ${paid ? '2500' : null}, next_payment_id = NULL
       WHERE tenant_id = ${tenantId}`;
   }
   await app.get(EntitlementService).invalidate([tenantId]);
```

`setPlan()` puts a workspace on a state for a test. A paid period now gets `interval = 'month'` and a rank; a trial
and a free plan get neither, and every state clears `next_payment_id`. Clearing them matters because a test may move
the same workspace from paid to free: without the three `NULL`s, the free row would keep the paid row's interval and
be refused. The rank's number is only read by 24b's change rules, which these tests do not reach.

```diff
@@ -167,35 +167,43 @@ describe('tenant_subscriptions', () => {
         'tenant_subscriptions_dates_check',
       ],
       [
-        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}'`,
+        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}'`,
         CHECK,
         'tenant_subscriptions_plan_copy_check',
       ],
       [
-        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
+        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
         CHECK,
         'tenant_subscriptions_period_check',
       ],
       [
-        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${ADDON_PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
+        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${ADDON_PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
         FOREIGN_KEY,
         'tenant_subscriptions_plan_price_fk',
       ],
       [
-        `period_kind = 'paid', plan_product_id = '${ADDON}', plan_price_id = '${ADDON_PRICE}', plan_code = 'extra_users', plan_name_en = 'Extra users', release_number = 1`,
+        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${ADDON}', plan_price_id = '${ADDON_PRICE}', plan_code = 'extra_users', plan_name_en = 'Extra users', release_number = 1`,
         CHECK,
         'tenant_subscriptions_plan_kind',
       ],
       [
-        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'starter', plan_name_en = 'Growth', release_number = 1`,
+        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'starter', plan_name_en = 'Growth', release_number = 1`,
         CHECK,
         'tenant_subscriptions_plan_kind',
       ],
       [
-        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 9`,
+        `period_kind = 'paid', interval = 'month', plan_rank = 2500, plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 9`,
         FOREIGN_KEY,
         'tenant_subscriptions_release_fk',
       ],
+      // 24b.2: a paid period comes with its interval and monthly rank, and a trial has neither.
+      // Every 'paid' case above sets both, so it still fails on its own rule
+      [
+        `period_kind = 'paid', plan_product_id = '${PRODUCT}', plan_price_id = '${PRICE}', plan_code = 'growth', plan_name_en = 'Growth', release_number = 1`,
+        CHECK,
+        'tenant_subscriptions_paid_check',
+      ],
+      [`interval = 'month'`, CHECK, 'tenant_subscriptions_paid_check'],
     ];
     for (const [set, code, constraint] of cases) {
       // The SET lists are this file's own constants, never a value from outside the test
@@ -212,7 +220,8 @@ describe('tenant_subscriptions', () => {
           UPDATE tenant_subscriptions
           SET period_kind = 'paid', plan_product_id = ${PRODUCT}, plan_price_id = ${PRICE},
               plan_code = 'growth', plan_name_en = 'Growth', release_number = 1,
-              entitlements = '[{"key":"limit.users","limit":5}]'
+              entitlements = '[{"key":"limit.users","limit":5}]', interval = 'month',
+              plan_rank = 2500
           WHERE tenant_id = ${B}`,
         { role: 'omnivo_platform' },
       ),
```

The leak test tries one broken row per rule and expects each to fail **by its own constraint's name**. When a row
breaks two checks, Postgres reports one of them, and `paid_check` comes before `plan_copy_check` (it checks them in
name order). So the six `paid` cases now also set the interval and the rank, and keep failing on the rule they are
about. Two new cases test the new rule: a paid period without them, and a trial with an interval. The right paid
period at the end sets both.

### Check part 2

```bash
pnpm --filter @omnivo/contracts build
pnpm --filter @omnivo/db typecheck
pnpm --filter @omnivo/db build
pnpm exec eslint packages/db/src
pnpm turbo typecheck
pnpm db:migrate
cd apps/api && npx vitest run src/billing src/common/tenant/rls-coverage.tenant-leak.int.spec.ts --maxWorkers=3
```

Running `pnpm generate` again must say "No schema changes": the schema files and the SQL agree. `pnpm db:migrate`
applies 0096 and 0097 to your development database; your workspaces keep their trials, with the three new columns
empty. Then, in `psql` as the superuser:

```sql
-- The ERP's role reads its payments but writes nothing (one transaction each)
BEGIN;
SET LOCAL ROLE omnivo_app;
SELECT set_config('app.tenant_id', '<a workspace id>', true);
SELECT count(*) FROM subscription_payments;
-- 0
SELECT count(*) FROM plan_coupons;
-- ERROR: permission denied for table plan_coupons
ROLLBACK;

-- The receipt numbers: 1, then 2; never back
BEGIN;
SET LOCAL ROLE omnivo_platform;
INSERT INTO subscription_receipt_counters AS c (fiscal_year, last_number) VALUES ('2099-00', 1)
  ON CONFLICT (fiscal_year) DO UPDATE SET last_number = c.last_number + 1 RETURNING last_number;
-- 1 (run it again: 2)
UPDATE subscription_receipt_counters SET last_number = 1 WHERE fiscal_year = '2099-00';
-- ERROR: receipt counter 2099-00 goes from 2 to 3 only (after two runs above)
ROLLBACK;
```

While writing this part, a longer script ran on a throwaway database (19 groups of checks): two workspaces made
before 0096 (a trial and a free plan) kept their rows with the new columns empty, and 24a's trigger still started a
new workspace's trial; `omnivo_platform` made payments with and without a workspace and read every row;
`omnivo_app` saw only its own workspace's payments and add-ons and was refused on every write and on the coupons and
the counter; every wrong payment (a total that does not add up, ৳10 where it is not due, paisa below the paisa, ৳0
through the gateway, a missing or foreign `tran_id`, credit on a renewal, a discount without a coupon, a coupon on
add-ons, a receipt before the money, a paid try without the gateway's answer, days that end before they start, an
add-on as the plan, another product's price, no lines) was refused by its own constraint's name; the ৳10 minimum, a
৳0 payment and a bank transfer were taken; the status moves (paid final, failed → paid, expired → only paid), the
unique `val_id` and receipt number, the days moving until applied and fixed after, and nobody (the superuser too)
changing what a payment bought or deleting one; the waiting period (refused for an unpaid try, an add-ons payment, an
applied one, another workspace's, and behind a free plan); the add-on rows; the coupons (each wrong value by name, a
used one's value and code fixed, uses never down, never deleted); and the receipt counter (1, 2, 3, no step back, no
jump, a year starting at 1, never deleted). It ran again twice with a rule taken out on purpose (the `REVOKE`, and the
status moves), and failed each time where it should. Part 5 turns the important ones into integration tests,
together with a real race for the last receipt number.

<!-- PART 24b.3 -->

## Part 3: The API

This part makes the routes of part 1 work. A member asks what a choice costs (the quote), starts a payment (the
checkout), and SSLCommerz sends the browser back (the return) and tells the API on its own (the notice). The API
asks the gateway itself, records the answer, gives the receipt number, and moves the subscription. A worker job
starts the paid periods that waited and gives up on the tries nobody came back from.

The receipt's PDF and its email are part 4. In this part a paid payment already has its receipt number; only the
file and the email are missing.

One decision was still open after part 2, and was agreed before this code was written:

- **Decision 52 (agreed 2026-12-02).** When a payment for a period that must wait is paid (a renewal, a downgrade, or
  a plan bought during the trial), the subscription's `access_ends_at` and `grace_ends_at` move to the end of that
  waiting period at once. The plan, its entitlements and the add-ons still change only when the period starts. The
  reason: the days are paid for. If only the sweep changed the subscription, a sweep that runs late would see the
  days running now as ended, and the workspace would show "grace" (and, from 24d, get the grace email) although it
  has paid.

The files, in the order of this part:

| File | What it does |
|---|---|
| `common/http/endpoint.ts`, `contract.interceptor.ts`, `app-error.ts` | a form only where the contract says so (415), and the 303 answer |
| `config.ts`, `payments/gateway.ts`, `payments/fake-gateway.ts` | Omnivo's own store, and where the fake gateway's page is |
| `billing/workspace-plan.ts`, `billing/free-plan-sweep.ts` | the add-ons in the entitlements; 24a's sweep leaves a waiting payment alone |
| `billing/billing-roles.ts` | one transaction, two database roles |
| `billing/billing-quote.ts` | what a choice costs, from the newest release and the workspace's rows |
| `billing/billing-settle.ts` | the receipt number, where a paid payment's days go, applying it |
| `billing/billing-payments.service.ts`, `.controller.ts`, `billing.module.ts` | the seven routes |
| `billing/billing-sweep.ts`, `worker/*` | the worker's job every 5 minutes |
| `contracts/src/audit.ts`, `en.ts`, `bn.ts` | the two audit actions |
| `.env.example`, `infra/staging/compose.yml` | the three `BILLING_STORE_*` names |

### A form only where the contract says so

```diff
@@ -44,9 +44,32 @@ const METHOD = {
 
 const PARTS = ['params', 'query', 'body'] as const;
 
+const FORM_TYPE = 'application/x-www-form-urlencoded';
+
+// Step 24b (decision 39): the body must come the way the contract says. Nest's Fastify adapter
+// reads a form (application/x-www-form-urlencoded) on every route, next to JSON, and a browser may
+// post a form to any address from any site without asking first (no CORS preflight for a form).
+// Until 24b nothing checked which of the two came: a form on another site could post to a JSON
+// route, and the schema would read its fields. Refusing a form on every JSON route shuts that
+// door; refusing JSON on a form route keeps the gateway's routes to the one shape they read. A
+// request with no Content-Type has no body: the body's schema says what is missing (400)
+function assertBodyType(route: RouteDef, request: FastifyRequest): void {
+  const header = request.headers['content-type'];
+  if (header === undefined) return;
+  const isForm = header.split(';')[0]?.trim().toLowerCase() === FORM_TYPE;
+  if (isForm !== (route.bodyType === 'form')) {
+    throw new AppError(
+      415,
+      'unsupported_media_type',
+      route.bodyType === 'form' ? 'Send this route a form.' : 'Send this route JSON.',
+    );
+  }
+}
+
 // request-এর params/query/body চুক্তির schema দিয়ে parse। সব অংশের ভুল একসাথে জমিয়ে একটাই
 // 400 — ফর্মে প্রথম ভুল ঠিক করে আবার জমা দিয়ে পরেরটা জানার দরকার পড়ে না
 function parseInput(route: RouteDef, request: FastifyRequest): Record<string, unknown> {
+  if (route.body) assertBodyType(route, request);
   const input: Record<string, unknown> = {};
   const fieldErrors: Record<string, ErrorCode[]> = {};
   for (const part of PARTS) {
```

**Why this is needed at all (mine 53).** Part 1 planned a form parser for SSLCommerz's posts. It turned out that
Nest's Fastify adapter already registers one, for `application/x-www-form-urlencoded`, on every route, next to JSON.
Adding our own made Nest fail at start ("Content type parser … already present"). So nothing new parses forms. But
it also means that before 24b every route took a form, and nothing checked which of the two came. A browser may post
a form to any address from any other site, without the CORS preflight that a JSON `fetch` needs. Such a post could
reach a route that expects the app's JSON, and the schema would happily read its fields.

`assertBodyType()` closes that: a form on a route whose contract does not say `bodyType: 'form'` is refused with 415
`unsupported_media_type`, and JSON on a form route is refused too, so the gateway's two routes read one shape only.
It runs only when the route has a body. A request with no `Content-Type` has no body, so it is let through and the
body's schema answers 400 with what is missing, as before. The type is compared without its parameters
(`; charset=utf-8`) and in lower case, because both are allowed by HTTP.

The courier's webhook (step 28a) is a JSON route. Steadfast's documentation says it posts JSON. If a real Steadfast
webhook ever came as a form, it would now get 415; this is written down as an open point in the verification note.

```diff
@@ -4,8 +4,9 @@ import type { ErrorCode } from '@omnivo/contracts';
 // Step 23b: 503 = a part of the API this server is not set up for (admin_console_off): nothing is
 // wrong with the request, and it works once the server's .env has what it needs. Step 24a: 423 =
 // the workspace is read only (workspace_read_only): its plan and grace days ended. Not 403, so a
-// client can tell "closed" from "not allowed" by the status alone
-export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 423 | 429 | 503;
+// client can tell "closed" from "not allowed" by the status alone. Step 24b: 415 = the body came
+// as a form to a route that takes JSON, or the other way round (unsupported_media_type)
+export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 415 | 422 | 423 | 429 | 503;
 
 export interface AppErrorOptions {
   // অনুবাদের ভেতরে বসানোর মান: "You need the {{permissions}} permission"
```

415 joins the statuses the API sends on purpose.

```diff
@@ -4,6 +4,8 @@ import {
   Injectable,
   type NestInterceptor,
 } from '@nestjs/common';
+import { redirectSchema } from '@omnivo/contracts';
+import type { FastifyReply } from 'fastify';
 import { map, type Observable } from 'rxjs';
 import { z } from 'zod';
 
@@ -27,6 +29,13 @@ export class ContractInterceptor implements NestInterceptor {
             `${route.method} ${route.path} returned a body that breaks its contract:\n${z.prettifyError(result.error)}`,
           );
         }
+        // Step 24b: a 303 answers with where to go, in the Location header, and no body. The
+        // handler returned { url } (redirectSchema); the browser follows it with a GET
+        if (route.status === 303) {
+          const { url } = redirectSchema.parse(result.data);
+          void context.switchToHttp().getResponse<FastifyReply>().header('location', url);
+          return undefined;
+        }
         return result.data;
       }),
     );
```

**The 303.** The handler of a 303 route returns `{ url }` (part 1's `redirectSchema`), and it is checked like every
answer. The interceptor then writes the url into the `Location` header and returns `undefined`, so Nest sends the
status with no body. `redirectSchema.parse` (and not a cast) is used because `route.response` is typed as any zod
schema here; the parse cannot fail for a value that just passed `route.response`, and it gives the type. A 303 makes
the browser follow with a GET, which is what the app's page needs after a POST from the gateway.

### Omnivo's own store

```diff
@@ -1,7 +1,9 @@
 import { hkdfSync } from 'node:crypto';
 
+import { PAYMENT_GATEWAY_MODES } from '@omnivo/contracts';
 import { z } from 'zod';
 
+import type { GatewayAccount } from './payments/gateway.js';
 import { WEBSITE_PRICING_PATHS } from './website/website-purge-job.js';
 
 // Both processes (API and worker) read the same .env, but each checks only what it uses. So the
@@ -42,8 +44,20 @@ const paymentEnvSchema = z.object({
       message: 'CREDENTIALS_KEY must be 32 bytes in base64 (openssl rand -base64 32)',
     })
     .optional(),
+  // Step 24b: Omnivo's own SSLCommerz store, where the workspaces pay for their plan (not a shop's
+  // store: those are sealed in the database, one per tenant). All three or none: without them the
+  // pay routes answer billing_payments_off (503) and nothing else changes, so a stack whose .env
+  // has no store yet runs as before. compose.yml passes an unset name as "", which counts as unset
+  BILLING_STORE_ID: z.preprocess(emptyAsUnset, z.string().min(1).max(100).optional()),
+  BILLING_STORE_PASSWORD: z.preprocess(emptyAsUnset, z.string().min(1).max(200).optional()),
+  BILLING_STORE_MODE: z.preprocess(emptyAsUnset, z.enum(PAYMENT_GATEWAY_MODES).optional()),
 });
 
+// An env line written as NAME= (or a compose ${NAME:-}) is "", which means "not set" here
+function emptyAsUnset(value: unknown): unknown {
+  return value === '' ? undefined : value;
+}
+
 // Step 28a: couriers. Both processes use it: the API books a manual parcel and answers the
 // courier's webhook and "Test connection", and the worker books an API parcel and polls.
 const shippingEnvSchema = z.object({
@@ -163,6 +177,8 @@ function paymentConfig(e: z.output<typeof paymentEnvSchema> & { NODE_ENV: string
   }
   return {
     gateway,
+    // Step 24b: the account every subscription payment is made with; null = paying is off
+    billingStore: billingStoreOf(e),
     credentialsKey:
       e.CREDENTIALS_KEY === undefined
         ? null
@@ -172,6 +188,29 @@ function paymentConfig(e: z.output<typeof paymentEnvSchema> & { NODE_ENV: string
 
 export type PaymentsConfig = ReturnType<typeof paymentConfig>;
 
+// Step 24b: Omnivo's store as a gateway account, or null when none is set. Two of the three is a
+// typo in .env, and it would only show as "payments are off" on the Plan and billing page: the
+// process refuses to start instead, and says which name is missing
+function billingStoreOf(e: z.output<typeof paymentEnvSchema>): GatewayAccount | null {
+  const {
+    BILLING_STORE_ID: storeId,
+    BILLING_STORE_PASSWORD: password,
+    BILLING_STORE_MODE: mode,
+  } = e;
+  if (storeId === undefined && password === undefined && mode === undefined) return null;
+  if (storeId === undefined || password === undefined || mode === undefined) {
+    const missing = [
+      storeId === undefined && 'BILLING_STORE_ID',
+      password === undefined && 'BILLING_STORE_PASSWORD',
+      mode === undefined && 'BILLING_STORE_MODE',
+    ].filter((name) => name !== false);
+    throw new Error(
+      `Invalid environment — Omnivo's store needs BILLING_STORE_ID, BILLING_STORE_PASSWORD and BILLING_STORE_MODE together. Missing: ${missing.join(', ')}.`,
+    );
+  }
+  return { provider: 'sslcommerz', mode, storeId, password };
+}
+
 // Step 28a: the couriers' mode and the key that seals each courier account's keys. The key is the
 // payment gateway's CREDENTIALS_KEY (decision 7): one secret that seals what the tenants typed,
 // with the table in each seal's context (payments/credentials.ts), so a key sealed for a courier
```

**Three names, all or none.** `BILLING_STORE_ID`, `BILLING_STORE_PASSWORD` and `BILLING_STORE_MODE` are Omnivo's own
SSLCommerz store, the one every workspace pays into. They are not the shops' stores: those are typed by each tenant
and sealed in the database (step 27d). Both the API and the worker read them (the worker's sweep asks the gateway),
so they are in `paymentEnvSchema`, which both processes share.

- None of the three: `billingStore` is `null`, and every pay route answers 503 `billing_payments_off`. A stack whose
  `.env` has no store yet runs as before, and the app (24c) can say "paying is not open yet".
- Two of the three: the process refuses to start and names the missing one, like the website purge's three names
  (23c). A typo here would otherwise only show as "payments are off" on a page nobody looks at until a customer
  wants to pay.
- `emptyAsUnset()`: `compose.yml` passes an unset name as `${BILLING_STORE_ID:-}`, which is an empty string. Without
  this, `""` would fail `min(1)` and stop the stack. `z.preprocess` turns `""` into `undefined` before the check.
- The mode is `sandbox` or `live` (step 27d's `PAYMENT_GATEWAY_MODES`). A sandbox store is allowed in production on
  purpose: the demo stack runs with `NODE_ENV=production` and must use the sandbox.
- The store is a `GatewayAccount`, the type every gateway call takes, so `openPage()`, `validate()` and `find()` need
  no change for it.

```diff
@@ -31,6 +31,10 @@ export interface PaymentPageRequest {
   // What the payment is for, in the gateway's own report: "Order from Nirvor Pharmacy"
   description: string;
   items: number;
+  // Step 24b: where the fake gateway's own page is (the fake gateway reads it, SSLCommerz never).
+  // Left out: the shop's page (SHOP_FAKE_GATEWAY_PATH) on the return address's host. A
+  // subscription payment returns to the API, which has no page, so it names the app's
+  fakePageUrl?: string;
 }
 
 // rejected: the gateway answered and refused (the store id or password is wrong, the store is
```

```diff
@@ -24,11 +24,15 @@ const FAKE_FEE_PERCENT = '2.5';
 // write would pay for anything.
 export class FakeGateway implements PaymentGateway {
   // On the shop's own address: the return path's origin is the shop's, so the page opens where
-  // the shopper already is, in dev on http://<shop>.localhost:4321
+  // the shopper already is, in dev on http://<shop>.localhost:4321. Step 24b: a subscription
+  // payment names its own page, in the app (fakePageUrl)
   openPage(account: GatewayAccount, request: PaymentPageRequest): Promise<PaymentPage> {
     const problem = fakeProblem(account);
     if (problem !== null) return Promise.resolve({ ok: false, problem });
-    const url = new URL(SHOP_FAKE_GATEWAY_PATH, request.returnUrl);
+    const url =
+      request.fakePageUrl === undefined
+        ? new URL(SHOP_FAKE_GATEWAY_PATH, request.returnUrl)
+        : new URL(request.fakePageUrl);
     url.search = new URLSearchParams({ tranId: request.tranId, amount: request.amount }).toString();
     return Promise.resolve({ ok: true, url: url.toString() });
   }
```

**Where the fake page is (mine 64).** The fake gateway opened its page on the return address's host, at the shop's
`/checkout/fake-gateway`. A subscription payment returns to the API, which has no pages, and its fake page is the
app's `/billing/test-payment` (24c, B10). So the request may name the page with `fakePageUrl`. Only the fake
gateway reads it; SSLCommerz's own page comes from SSLCommerz. Left out, the shop works exactly as before.

### The add-ons in the plan

```diff
@@ -9,8 +9,8 @@ import {
   type WorkspaceEntitlements,
   type WorkspacePlan,
 } from '@omnivo/contracts';
-import { tenantSubscriptions } from '@omnivo/db';
-import { eq } from 'drizzle-orm';
+import { tenantSubscriptionItems, tenantSubscriptions } from '@omnivo/db';
+import { asc, eq } from 'drizzle-orm';
 
 import { AppError } from '../common/http/app-error.js';
 import { getTenantId } from '../common/tenant/tenant-context.js';
@@ -32,12 +32,28 @@ export interface TenantPlan {
 }
 
 type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;
+export type SubscriptionItemRow = typeof tenantSubscriptionItems.$inferSelect;
 
 // The row → what the API works with. A trial keeps no rows of its own (decision 27): it always
 // has everything, TRIAL_ENTITLEMENTS from the code, so a key added later is in every running trial
-// at once. A plan's rows are combined by the contracts' one function; 24b adds the add-ons there.
-export function tenantPlanOf(row: SubscriptionRow): TenantPlan {
-  const rows = row.periodKind === 'trial' ? TRIAL_ENTITLEMENTS : row.entitlements;
+// at once. A plan's rows are combined by the contracts' one function, with the add-ons the
+// workspace bought (step 24b), each counted `quantity` times. A trial has everything already, so
+// its add-ons (none can be bought in a trial today) would add nothing
+export function tenantPlanOf(
+  row: SubscriptionRow,
+  items: readonly SubscriptionItemRow[],
+): TenantPlan {
+  const entitlements =
+    row.periodKind === 'trial'
+      ? combineEntitlements([{ type: 'plan', quantity: 1, entitlements: TRIAL_ENTITLEMENTS }])
+      : combineEntitlements([
+          { type: 'plan', quantity: 1, entitlements: row.entitlements },
+          ...items.map((item) => ({
+            type: item.type,
+            quantity: item.quantity,
+            entitlements: item.entitlements,
+          })),
+        ]);
   return {
     periodKind: row.periodKind,
     plan:
@@ -47,7 +63,7 @@ export function tenantPlanOf(row: SubscriptionRow): TenantPlan {
     accessEndsAt: row.accessEndsAt?.toISOString() ?? null,
     graceEndsAt: row.graceEndsAt?.toISOString() ?? null,
     chosenPlanCode: row.chosenPlanCode,
-    entitlements: combineEntitlements([{ type: 'plan', quantity: 1, entitlements: rows }]),
+    entitlements,
   };
 }
 
@@ -62,7 +78,14 @@ export async function readWorkspacePlan(tx: Transaction): Promise<TenantPlan> {
     .from(tenantSubscriptions)
     .where(eq(tenantSubscriptions.tenantId, tenantId));
   if (!row) throw new Error(`tenant_subscriptions row missing for tenant ${tenantId}`);
-  return tenantPlanOf(row);
+  // Step 24b: the add-ons. omnivo_app may read them (0097), and RLS keeps them to this workspace;
+  // the tenant filter is there too, like every query, so the index is used
+  const items = await tx
+    .select()
+    .from(tenantSubscriptionItems)
+    .where(eq(tenantSubscriptionItems.tenantId, tenantId))
+    .orderBy(asc(tenantSubscriptionItems.code));
+  return tenantPlanOf(row, items);
 }
 
 export function statusOf(plan: TenantPlan, now: Date = new Date()): SubscriptionStatus {
```

`tenantPlanOf()` now takes the add-on rows too and gives them to `combineEntitlements()` next to the plan's, each
with its `quantity`: two packs of "5 more users" add 10 to the plan's user limit. `readWorkspacePlan()` reads them in
the same transaction as the subscription, so a limit check sees the plan and its add-ons as one moment. `omnivo_app`
may read them (0097), and the tenant filter is written out anyway, like in every query, so the primary key's index is
used.

A trial ignores the add-ons. It already gives everything (`TRIAL_ENTITLEMENTS`), and a limit there is already
`null` (no limit), so an add-on could add nothing. Today none can be bought during a trial anyway (B1 makes the plan
wait for the trial's end).

The guard's cache (`EntitlementService`) stores the combined result, so it needs no change. Whoever changes the
add-ons clears the cache after the commit (the settle and the sweep below).

```diff
@@ -6,7 +6,7 @@ import {
   planSnapshotSchema,
 } from '@omnivo/contracts';
 import { planReleases, tenantSubscriptions } from '@omnivo/db';
-import { and, desc, eq, lte, sql } from 'drizzle-orm';
+import { and, desc, eq, isNull, lte, sql } from 'drizzle-orm';
 
 import { PlatformDb } from '../platform/platform-db.js';
 import { EntitlementService } from './entitlement.service.js';
@@ -100,6 +100,11 @@ export class FreePlanSweep {
           and(
             eq(tenantSubscriptions.periodKind, 'trial'),
             lte(tenantSubscriptions.accessEndsAt, now),
+            // Step 24b: a trial whose plan was bought (B1) waits for that payment, which the
+            // billing sweep starts. A free plan may not keep a waiting payment
+            // (tenant_subscriptions_paid_check), so moving it here would fail this whole UPDATE,
+            // every workspace's with it
+            isNull(tenantSubscriptions.nextPaymentId),
           ),
         )
         .returning({ tenantId: tenantSubscriptions.tenantId });
```

**A bug this part would have made in 24a's sweep.** Choosing the Free plan during the trial is a payment of ৳0 that
waits for the trial's end (B1), so the trial row gets `next_payment_id`. The Free plan never ends, so decision 52
has no end to move the trial's dates to. When the trial ends, 24a's hourly sweep would try to move that row to the
Free plan, and `tenant_subscriptions_paid_check` refuses a free row with a waiting payment. That error would fail the
whole `UPDATE`, so no ended trial of any workspace would move. `isNull(nextPaymentId)` leaves such a row to the
billing sweep, which applies the waiting payment instead.

### One transaction, two roles

```ts
import { sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 24b: the two roles of a billing transaction. The API connects as omnivo_app, which may only
// read a workspace's payments and add-ons (0097); everything a payment writes (the payment, the
// subscription, the add-ons, a coupon's use, the receipt counter) is omnivo_platform's. The audit
// row and the outbox event are the workspace's own tables, which only omnivo_app writes. So one
// transaction, with the workspace's tenant context set, switches between the two:
//
//   withTenant(async (tx) => { await asPlatform(tx); …the platform's writes…;
//     await asApp(tx, () => audit(…)) })
//
// LOCAL, like PlatformDb: the role ends with the transaction, so the pooled connection is
// omnivo_app again for the next request, whatever happened. The roles are written here, never
// taken from a request.

export async function asPlatform(tx: Transaction): Promise<void> {
  await tx.execute(sql`SET LOCAL ROLE omnivo_platform`);
}

// fn runs as the connection's own role (omnivo_app: ROLE NONE is the role the connection signed
// in with); the platform's role is back after it. Not in a `finally`: when fn throws, the
// transaction is aborted and rolls back, and one more statement would only hide fn's error
export async function asApp<T>(tx: Transaction, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`SET LOCAL ROLE NONE`);
  const result = await fn();
  await tx.execute(sql`SET LOCAL ROLE omnivo_platform`);
  return result;
}
```

Part 2 gave every write of a payment, the subscription, the add-ons, a coupon's use and the receipt counter to
`omnivo_platform`. But the audit row is the workspace's own table (`audit_logs`), which only `omnivo_app` writes, and
it must be in the same transaction as the change (the rule of `audit()`). So the transaction starts as the
connection's own role (with the workspace's tenant context, from `withTenant`), becomes `omnivo_platform` for the
billing writes, and goes back for the audit row.

- `SET LOCAL ROLE`, like `PlatformDb`: the role ends with the transaction. A connection goes back to the pool as
  `omnivo_app` whatever happened, even after an error.
- `SET LOCAL ROLE NONE` goes back to the role the connection signed in with, which is `omnivo_app`. Writing
  `omnivo_app` by name would also work on our stacks, but `NONE` cannot name a wrong role.
- No `try`/`finally` in `asApp()`: when `fn` throws, the transaction is aborted. One more statement would fail with
  "current transaction is aborted" and hide `fn`'s real error.
- The tenant context stays set while the role is `omnivo_platform`. The platform's policies (`USING (true)`) and the
  tenant policy are both permissive, so it sees the rows it needs; it still has no right on any other workspace
  table.

### What a choice costs

```ts
import {
  billingChangeOf,
  billingChargeOf,
  type BillingChoice,
  type BillingCouponProblem,
  type BillingCurrent,
  type BillingItem,
  billingLinesOf,
  type BillingQuote,
  compareMoney,
  type ErrorCode,
  monthlyRankOf,
  type PlanCouponRule,
  type PlanPrice,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  judgePlanCoupon,
  planSnapshotSchema,
  subtractMoney,
  sumMoney,
  unusedCredit,
} from '@omnivo/contracts';
import {
  planCoupons,
  planReleases,
  type SubscriptionPaymentLine,
  subscriptionPayments,
  tenantSubscriptionItems,
  tenantSubscriptions,
} from '@omnivo/db';
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, sql } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { statusOf, type SubscriptionItemRow, tenantPlanOf } from './workspace-plan.js';

// Step 24b: what a choice of plan, add-ons and coupon costs now, read from the newest release and
// the workspace's own rows, and decided by the contracts' pure rules (billing-payments.ts). The
// quote route answers it; the checkout works it out again in its own transaction, under the
// subscription's lock, and charges only when the total is still the one the person saw.
//
// Every function here takes a transaction that is omnivo_platform already (billing-db.ts):
// omnivo_app may not read a release, a coupon or lock the subscription (FOR UPDATE needs a right
// to UPDATE, which only the platform's role has).

export type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;
export type PaymentRow = typeof subscriptionPayments.$inferSelect;

// The workspace's subscription, locked until the transaction ends. Every writer of a workspace's
// billing (the checkout, the settle, the sweep) takes this lock first, so two of them never decide
// on the same days at once, and never wait for each other in a circle
export async function lockSubscription(
  tx: Transaction,
  tenantId: string,
): Promise<SubscriptionRow> {
  const [row] = await tx
    .select()
    .from(tenantSubscriptions)
    .where(eq(tenantSubscriptions.tenantId, tenantId))
    .for('update');
  // The trigger on tenants (0095) makes one for every workspace: a missing row is a bug, not a
  // workspace without a plan
  if (row === undefined) throw new Error(`tenant_subscriptions row missing for tenant ${tenantId}`);
  return row;
}

export function itemsOf(tx: Transaction, tenantId: string): Promise<SubscriptionItemRow[]> {
  return tx
    .select()
    .from(tenantSubscriptionItems)
    .where(eq(tenantSubscriptionItems.tenantId, tenantId))
    .orderBy(asc(tenantSubscriptionItems.code));
}

function unavailable(code: string): AppError {
  return new AppError(422, 'billing_plan_unavailable', `${code} can't be bought now.`, {
    params: { code },
  });
}

// The newest release, the one the website shows. Its JSON was written by another version of the
// code, so it is checked, never trusted; a release this code cannot read sells nothing, like no
// release at all
async function newestRelease(
  tx: Transaction,
): Promise<{ number: number; snapshot: PlanSnapshot } | null> {
  const [release] = await tx
    .select({ number: planReleases.number, snapshot: planReleases.snapshot })
    .from(planReleases)
    .orderBy(desc(planReleases.number))
    .limit(1);
  if (release === undefined) return null;
  const snapshot = planSnapshotSchema.safeParse(release.snapshot);
  return snapshot.success ? { number: release.number, snapshot: snapshot.data } : null;
}

// One product of the release with its price for the interval, or a 422 that names it. "Contact
// sales" has no price to pay online, and a product without a price for the interval cannot be
// bought by it (a yearly-only add-on on a monthly plan)
function pricedProduct(
  snapshot: PlanSnapshot,
  code: string,
  types: readonly PlanSnapshotProduct['type'][],
  interval: PlanPrice['interval'],
): { product: PlanSnapshotProduct; price: PlanPrice } {
  const product = snapshot.products.find(
    (candidate) => candidate.code === code && types.includes(candidate.type),
  );
  const price = product?.prices.find((candidate) => candidate.interval === interval);
  if (product === undefined || product.contactSales || price === undefined) throw unavailable(code);
  return { product, price };
}

// The money the unused days of the current period are worth (decision 44): every paid payment of
// this period that has started counting (the period's own, and any add-ons bought in it), each
// worth what was paid for it after its coupon and before any credit it took. Payments of an
// earlier period are left out by period_started_at: an upgrade starts a new period, so the days it
// already gave back are never given back twice
async function creditOf(
  tx: Transaction,
  tenantId: string,
  subscription: SubscriptionRow,
  now: Date,
): Promise<string> {
  const rows = await tx
    .select({
      subtotal: subscriptionPayments.subtotal,
      discount: subscriptionPayments.discount,
      startsAt: subscriptionPayments.startsAt,
      endsAt: subscriptionPayments.endsAt,
    })
    .from(subscriptionPayments)
    .where(
      and(
        eq(subscriptionPayments.tenantId, tenantId),
        eq(subscriptionPayments.status, 'paid'),
        isNotNull(subscriptionPayments.appliedAt),
        gte(subscriptionPayments.startsAt, subscription.periodStartedAt),
        gt(subscriptionPayments.endsAt, now),
      ),
    );
  return unusedCredit(
    rows.map((row) => ({
      value: subtractMoney(row.subtotal, row.discount),
      startsAt: row.startsAt,
      endsAt: row.endsAt,
    })),
    now,
  );
}

// A coupon as judgePlanCoupon() needs it, with what this workspace already had of it (decision
// 49): "paid before" is any paid payment, and the months are the sum of the paid payments' months
// of this coupon. Counted from paid payments only: a try that never paid took nothing
async function couponRuleOf(
  tx: Transaction,
  tenantId: string,
  code: string,
): Promise<{ id: string; rule: PlanCouponRule; paidBefore: boolean; monthsUsed: number } | null> {
  // An archived coupon is one nobody may take: the same answer as one that never was
  const [coupon] = await tx
    .select()
    .from(planCoupons)
    .where(and(eq(planCoupons.code, code), isNull(planCoupons.archivedAt)));
  if (coupon === undefined) return null;
  const [history] = await tx
    .select({
      paidBefore: sql<boolean>`count(*) > 0`,
      monthsUsed: sql<number>`coalesce(sum(${subscriptionPayments.couponMonths})
        FILTER (WHERE ${subscriptionPayments.couponId} = ${coupon.id}), 0)::int`,
    })
    .from(subscriptionPayments)
    .where(
      and(eq(subscriptionPayments.tenantId, tenantId), eq(subscriptionPayments.status, 'paid')),
    );
  return {
    id: coupon.id,
    rule: {
      code: coupon.code,
      kind: coupon.kind,
      value: coupon.value,
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      maxUses: coupon.maxUses,
      uses: coupon.uses,
      planCodes: coupon.planCodes,
      duration: coupon.duration,
      months: coupon.months,
    },
    paidBefore: history?.paidBefore ?? false,
    monthsUsed: history?.monthsUsed ?? 0,
  };
}

// A product on the bill as the rules see it, with what applying it later needs from the release
type BilledItem = BillingItem & {
  productId: string;
  priceId: string;
  entitlements: PlanSnapshotProduct['entitlements'];
};

// Everything the checkout writes into the payment's row, beside the quote the person sees
export interface PricedChoice {
  quote: BillingQuote;
  plan: PlanSnapshotProduct;
  planPriceId: string;
  planRank: string;
  lines: SubscriptionPaymentLine[];
  discount: string;
  coupon: { id: string; code: string; months: number } | null;
  startsAt: Date;
  endsAt: Date;
}

// The quote (and what a payment for it keeps), for the workspace whose subscription `subscription`
// is, already locked by the caller
export async function priceChoice(
  tx: Transaction,
  subscription: SubscriptionRow,
  choice: BillingChoice,
  now: Date,
): Promise<PricedChoice> {
  const tenantId = subscription.tenantId;
  const release = await newestRelease(tx);
  if (release === null) throw unavailable(choice.planCode);
  const { snapshot } = release;

  const plan = pricedProduct(snapshot, choice.planCode, ['plan'], choice.interval);
  const addons = choice.addons.map((addon) => ({
    ...pricedProduct(snapshot, addon.code, ['addon', 'module'], choice.interval),
    quantity: addon.quantity,
  }));
  // A ৳0 plan is the Free plan: it never ends, so an add-on on it would have no end either
  // (decision 42)
  if (compareMoney(plan.price.amount, '0') === 0 && addons.length > 0) {
    throw new AppError(422, 'billing_addons_free_plan', 'The Free plan takes no add-ons.');
  }
  // monthlyRankOf is null only for a product with no price, and this one has the price above
  const planRank = monthlyRankOf(plan.product.prices) ?? plan.price.amount;

  const items = await itemsOf(tx, tenantId);
  const current: BillingCurrent = {
    periodKind: subscription.periodKind,
    status: statusOf(tenantPlanOf(subscription, items), now),
    planCode: subscription.planCode,
    interval: subscription.interval,
    planRank: subscription.planRank,
    addons: new Map(items.map((item) => [item.code, item.quantity])),
    periodStartedAt: subscription.periodStartedAt,
    accessEndsAt: subscription.accessEndsAt,
    hasNextPeriod: subscription.nextPaymentId !== null,
  };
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
  if (!change.ok) {
    throw new AppError(
      409,
      change.problem,
      change.problem === 'billing_period_ahead'
        ? 'A paid period already waits to start.'
        : 'The workspace has this already.',
    );
  }

  // The plan first, then the add-ons in the order picked: the lines, the payment and the receipt
  // keep this order
  const billed: BilledItem[] = [
    { product: plan.product, price: plan.price, quantity: 1 },
    ...addons,
  ].map(({ product, price, quantity }) => ({
    code: product.code,
    type: product.type,
    name: product.name,
    quantity,
    unitPrice: price.amount,
    productId: product.id,
    priceId: price.id,
    entitlements: product.entitlements,
  }));
  const shown = billingLinesOf(billed, choice.interval, change.kind, current, now);
  // billingLinesOf keeps the order and the codes; each line takes back what applying it needs
  const lines: SubscriptionPaymentLine[] = shown.map((line) => {
    const source = billed.find((item) => item.code === line.code);
    if (source === undefined) throw new Error(`Line ${line.code} has no product`);
    return {
      ...line,
      productId: source.productId,
      priceId: source.priceId,
      entitlements: source.entitlements,
    };
  });
  const subtotal = sumMoney(lines.map((line) => line.amount));

  // The coupon: taken, or the reason it was not, with the prices then shown without it
  let coupon: PricedChoice['coupon'] = null;
  let couponProblem: BillingCouponProblem | null = null;
  let discount = '0';
  if (choice.couponCode !== null) {
    const found = await couponRuleOf(tx, tenantId, choice.couponCode);
    const judged = judgePlanCoupon(found?.rule, {
      planCode: plan.product.code,
      interval: choice.interval,
      kind: change.kind,
      subtotal,
      now,
      paidBefore: found?.paidBefore ?? false,
      monthsUsed: found?.monthsUsed ?? 0,
    });
    if (judged.ok && found !== null) {
      coupon = { id: found.id, code: found.rule.code, months: judged.months };
      discount = judged.discount;
    } else if (!judged.ok) {
      couponProblem = judged.problem;
    }
  }

  const credit = change.kind === 'upgrade' ? await creditOf(tx, tenantId, subscription, now) : '0';
  const charge = billingChargeOf(subtotal, discount, credit);

  return {
    quote: {
      release: release.number,
      kind: change.kind,
      startsAt: change.startsAt.toISOString(),
      endsAt: change.endsAt.toISOString(),
      lines: shown,
      subtotal,
      coupon: coupon === null ? null : { code: coupon.code, discount },
      couponProblem,
      credit: charge.credit,
      total: charge.total,
      minimumCharge: charge.minimumCharge,
    },
    plan: plan.product,
    planPriceId: plan.price.id,
    planRank,
    lines,
    discount,
    coupon,
    startsAt: change.startsAt,
    endsAt: change.endsAt,
  };
}

// A coupon problem as the refusal of a checkout: the field's error, so the page shows it under
// the coupon box
export function couponRefused(problem: BillingCouponProblem): AppError {
  const code: ErrorCode = problem;
  return new AppError(422, code, 'The coupon is not taken.', {
    fieldErrors: { couponCode: [code] },
  });
}
```

**`lockSubscription()`.** Every writer of a workspace's billing (the checkout, the settle, the sweep) locks the
subscription row first. Two answers for the same try (the browser's return and the notice at the same moment) then
wait for each other, and the second finds the try paid. Locking always the subscription first, then the payment, then
the coupon, then the receipt counter, means two transactions never wait for each other in a circle. `FOR UPDATE`
needs a right to `UPDATE` the row, which only `omnivo_platform` has, so even the quote runs as that role.

**`newestRelease()`.** The prices always come from the newest release, the one the website shows. The JSON is
checked with `planSnapshotSchema`, as 24a's sweep does: a release this code cannot read sells nothing, with the same
422 as a plan that is not in it.

**`pricedProduct()`.** A product is bought by its code, with the price of the interval asked for. "Contact sales" is
refused: it has no price to pay online. A product without a price for that interval is refused too (a yearly-only
add-on on a monthly payment). One error code for all of these, `billing_plan_unavailable`, with the code in `params`
so the app can say which one.

**`creditOf()` (decision 44, mine 56).** The unused days are worth what was paid for them. The stretches are the
paid, applied payments whose `starts_at` is not before the period's own start, and that have not ended. That is the
period's own payment plus the add-ons bought in it. `starts_at >= period_started_at` is what stops a credit from
being given twice: an upgrade starts a new period, so the old period's payments (still "applied", with days left on
paper) are no longer counted. Each is worth its `subtotal − discount`: what was really charged before any credit it
took itself, so credit is never stacked on credit.

**`couponRuleOf()` (mine 49).** An archived coupon answers the same as one that never was, so a code that was ended
early tells nothing. "Paid before" and "months used" are counted from paid payments only: a try that never paid took
nothing, so a person who closed the page can still use a "first payment" coupon. One query counts both, with a
`FILTER` for the months of this coupon only.

**`priceChoice()`.** The order of work:

1. The plan and the add-ons from the newest release.
2. A ৳0 plan with add-ons is refused (decision 42): the Free plan never ends, so an add-on on it would never end
   either.
3. `planRank` is `monthlyRankOf()` of the plan's prices. It cannot be `null` here (the plan has the price just
   found); the `??` only gives TypeScript a string.
4. The subscription as the rules need it (`BillingCurrent`), with the status worked out from the dates now, and
   `hasNextPeriod` from `next_payment_id`.
5. `billingChangeOf()` decides the kind and the days, or answers 409 (`billing_period_ahead`,
   `billing_nothing_to_buy`).
6. `billingLinesOf()` makes the lines. Each line then gets back the product's id, the price's id and the
   entitlements (`SubscriptionPaymentLine`, mine 48), found by its code.
7. The coupon: taken, or its problem kept. A problem does not fail the quote; the page shows the price without it
   and says why.
8. The credit, for an upgrade only, then `billingChargeOf()` for the ৳10 minimum (B4).

The quote's `lines` are the plain `BillingLine`s; the ids and entitlements stay on the server.

**`couponRefused()`.** At the checkout a coupon problem is refused, as a field error on `couponCode`, so the page
shows it under the coupon box. Paying without the coupon is the person's own choice (remove it, then pay).

### The settle and applying a payment

```ts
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
// the one to decide on from here
export async function startDuePeriod(
  tx: Transaction,
  subscription: SubscriptionRow,
  now: Date,
): Promise<SubscriptionRow> {
  if (subscription.nextPaymentId === null) return subscription;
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
  if (payment === undefined || payment.startsAt > now) return subscription;
  await applyPayment(tx, subscription, payment, now);
  return lockSubscription(tx, subscription.tenantId);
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

// What a payment that was just paid writes as omnivo_app: the workspace's audit row. The role
// goes back to the platform's after, for the caller's next statement
async function recordPaidForWorkspace(tx: Transaction, payment: PaymentRow): Promise<void> {
  await asApp(tx, async () => {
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
// with no gateway. The checkout inserts it paid, then this places it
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
  // This call marked it paid: the caller clears the plan's cache after the commit
  paidNow: boolean;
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
  const subscription = await startDuePeriod(tx, await lockSubscription(tx, tenantId), now);
  const where = and(
    eq(subscriptionPayments.tenantId, tenantId),
    eq(subscriptionPayments.id, paymentId),
  );
  const [payment] = await tx.select().from(subscriptionPayments).where(where).for('update');
  if (payment === undefined) return null;
  // Paid is final: a late "failed" after the money came changes nothing
  if (payment.status === 'paid') return { status: 'paid', paidNow: false };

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
    return { status, paidNow: false };
  }

  const wrong = mismatch(payment, answer);
  if (wrong !== null) {
    logger.error(
      `Subscription payment ${payment.tranId ?? payment.id}: the gateway said paid, but ${wrong}`,
    );
    return { status: payment.status, paidNow: false };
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
  return { status: 'paid', paidNow: true };
}
```

**`fiscalYearOf()`.** Omnivo's fiscal year, July to June, by the date in Bangladesh (B7). It uses
`Intl.DateTimeFormat` with the time zone, so 30 June 2026 at 23:30 in Dhaka (17:30 UTC) is still 2025-26. The year
is Omnivo's own and the same for every workspace, so all receipts are one series.

**`nextReceiptNumber()`.** One statement, `INSERT … ON CONFLICT DO UPDATE SET last_number = last_number + 1
RETURNING`. The first receipt of a year makes the row with 1; every later one adds 1. The row stays locked until the
transaction ends, so two payments paid at the same moment get 1 and 2. A rollback gives the number back, so there is
never a gap. The format pads to 5 digits (`00001`); the database's check allows more digits after 99,999.

**`placementOf()` (decision 51, mine 54).** The checkout worked out the days from the subscription as it was then.
A try may be paid half an hour later (or, after the 30 minutes, much later: money is never refused). So the days are
worked out again when the money arrives:

- An add-ons payment adds to the paid days running now. If they are over, or the plan or interval changed meanwhile,
  it fits nowhere.
- A renewal, a downgrade, or a plan bought during a running trial waits for the days running now to end.
- Everything else starts now: an upgrade, or anything bought when nothing is running (the trial or the paid days
  ended, or the Free plan).
- If another paid period already waits (B3), the payment fits nowhere. The checkout refuses this case, but two pages
  opened at once can both be paid.

"Nowhere" never loses the money: the payment is recorded as paid with its receipt number, and it gives nothing by
itself. The error log names it, and Finance puts it right by hand (B9, the console in 24d). This was chosen over
refusing the gateway's answer: the money has arrived either way, and a refused answer would hide it.

**`applyPayment()`.** The days start counting.

- An add-ons payment: each add-on gets more, or a new row. `ON CONFLICT … DO UPDATE SET quantity = quantity +
  excluded.quantity` adds in one statement under the row's lock. The total stays within 100 because the person chose
  the whole new list (part 1: at most 100 of each).
- A period's payment: the subscription takes the plan, its copies, its entitlements, the interval and the rank (mine
  50), its days and its grace. `next_payment_id` is cleared, because the period that waited is the one that starts.
  The add-ons are replaced as a whole list (delete, then insert), so fewer add-ons take effect here, at the start
  of the new period (B5).
- A ৳0 plan makes a **free** period (mine 55): no end, no grace, no interval and no rank, as 24a's Free plan. This
  is what choosing the Free plan does: it waits for the paid days to end like any downgrade, then becomes free.
- `updated_by` is `NULL`: the column names a staff member (24a), and here the system changed the row.
- The payment gets `applied_at`. From then on its days are fixed (0097's guard).

**`startDuePeriod()` (mine 59).** A waiting period starts when its day comes. The worker's sweep does it every 5
minutes, and every transaction that decides on the subscription (the quote, the checkout, the settle) does it first.
Without that, a person who opens the page a minute after the day came would get a quote from the old plan. It
answers the subscription as it is after, read again under the lock it already holds. `GET /billing/plan` does not do
it: that route is read on every page of the app from Redis, and thanks to decision 52 its dates are right already.

**`afterPaid()`.** The coupon's use is counted here, at paid, not at the checkout (B6). The `UPDATE … SET uses = uses
+ 1` locks the coupon's row, so two paid payments count 2, never 1. It may pass `max_uses`: two people who took the
last use at once have both paid, and both keep it.

Then the payment's days are written where they fall now, and it is applied, or set to wait. Waiting is decision 52:
`next_payment_id` is set and the access runs on to the waiting period's end at once, with its grace after it. A Free
plan has no end, so its dates are not moved: the days running now end as they would, and the sweep then makes the
plan free (within 5 minutes of the end).

**`recordPaidForWorkspace()`.** The audit row of a paid payment, as `omnivo_app`, in the same transaction. The
action is in the workspace's own log, never the platform's (part 1's handoff): it is the workspace's money. Part 4
adds the receipt's job here.

**`mismatch()`.** Like the shop's (27d): another try's `tran_id`, another currency, another amount, or a payout above
the amount. Such an answer is logged and the try stays as it was. The amount is compared with `total`: the gateway
never decides what a plan costs.

**`recordAnswer()`.** What the gateway said, recorded in the workspace's transaction. The subscription is locked
(and a due period started) before the payment is read, so the order of locks is the same as everywhere. Paid is
final. Only a `started` try moves to failed, cancelled or expired; a try that is already failed or expired waits
only for money (0097 lets it become paid). `expire` is the sweep's last look (B8): a try the gateway still knows no
payment for (or one still pending after 30 minutes) is expired, so the page stops waiting for it. A paid answer gets
the receipt number, the gateway's own fields, then `afterPaid()` and the audit row.

### The routes

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BILLING_APP_PATH,
  BILLING_FAKE_GATEWAY_APP_PATH,
  BILLING_NOTICE_PATH,
  BILLING_RETURN_PATH,
  type BillingCheckout,
  type BillingCheckoutInput,
  type billingGatewayPostSchema,
  type BillingChoice,
  type BillingQuote,
  billingTranIdSchema,
  compareMoney,
  isZeroMoney,
  type pageQuerySchema,
  type Redirect,
  type SubscriptionPayment,
  type SubscriptionPaymentPage,
} from '@omnivo/contracts';
import { subscriptionPayments, tenants, tenantSettings, users } from '@omnivo/db';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';

import { audit } from '../common/audit/audit.js';
import { AppError, notFound } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import { currentPrincipal, getTenantId, runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { CONFIG, PAYMENT_GATEWAY, WITH_TENANT } from '../infra/tokens.js';
import type { GatewayAccount, GatewayAnswer, PaymentGateway } from '../payments/gateway.js';
import { newTranId } from '../storefront/orders/payment-pages.js';
import { isoText } from '../storefront/listing-sql.js';
import { PlatformDb } from '../platform/platform-db.js';
import { StorageService } from '../storage/storage.service.js';
import { couponRefused, lockSubscription, type PaymentRow, priceChoice } from './billing-quote.js';
import { asApp, asPlatform } from './billing-roles.js';
import {
  receiptNumberFor,
  recordAnswer,
  settleFreePayment,
  startDuePeriod,
} from './billing-settle.js';
import { EntitlementService } from './entitlement.service.js';

type GatewayPost = z.output<typeof billingGatewayPostSchema>;

// The list's order: newest first, by when the try was made and then its id. The time as text with
// its microseconds, because a JavaScript Date keeps milliseconds only (coupons.service.ts)
const cursorSchema = z.tuple([z.iso.datetime(), z.uuid()]);

function paymentsOff(): AppError {
  return new AppError(503, 'billing_payments_off', 'This server takes no payments for plans yet.');
}

// A payment's row (and the name of who started it) as the API answers it. The receipt's link is
// made per answer: a signed address that works for two hours
async function paymentOf(
  row: PaymentRow,
  createdByName: string | null,
  storage: StorageService,
): Promise<SubscriptionPayment> {
  let receipt: SubscriptionPayment['receipt'] = null;
  if (row.receiptNo !== null) {
    const signed =
      row.receiptFileKey === null
        ? null
        : await storage.downloadUrl(row.receiptFileKey, 'application/pdf', `${row.receiptNo}.pdf`);
    receipt = {
      number: row.receiptNo,
      download:
        signed === null ? null : { url: signed.url, expiresAt: signed.expiresAt.toISOString() },
    };
  }
  return {
    id: row.id,
    status: row.status,
    kind: row.kind,
    method: row.method,
    release: row.releaseNumber,
    plan: { code: row.planCode, name: { en: row.planNameEn, bn: row.planNameBn } },
    interval: row.interval,
    // The line as the person was shown it: BillingLine's fields, not what applying it needs
    lines: row.lines.map((line) => ({
      code: line.code,
      type: line.type,
      name: line.name,
      interval: line.interval,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      amount: line.amount,
      prorated: line.prorated,
    })),
    subtotal: row.subtotal,
    discount: row.discount,
    couponCode: row.couponCode,
    credit: row.credit,
    total: row.total,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    appliedAt: row.appliedAt?.toISOString() ?? null,
    paidWith: row.cardType,
    receipt,
    createdAt: row.createdAt.toISOString(),
    createdBy:
      row.createdBy === null || createdByName === null
        ? null
        : { id: row.createdBy, name: createdByName },
  };
}

// Step 24b: paying for the plan. Five routes for a member with core.billing.manage (the quote,
// the checkout, the list, one payment, and "check again") and the two of SSLCommerz (its return and
// its notice, 'public'). The gateway is asked outside every transaction, so no lock ever waits for
// SSLCommerz; what it answered is then recorded in a short transaction of its own
// (billing-settle.ts), under the subscription's lock.
@Injectable()
export class BillingPaymentsService {
  private readonly logger = new Logger(BillingPaymentsService.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly platformDb: PlatformDb,
    private readonly entitlements: EntitlementService,
    private readonly storage: StorageService,
  ) {}

  // Omnivo's own store, or 503 when the server has none (config.ts)
  private store(): GatewayAccount {
    const store = this.config.payments.billingStore;
    if (store === null) throw paymentsOff();
    return store;
  }

  // Read only in effect, but in a transaction as the platform's role: the release and the coupon
  // are the platform's rows, and the subscription is read under its lock so the quote sees the
  // same days the checkout will. Nothing is written but a period that was due to start anyway
  async quote(choice: BillingChoice): Promise<BillingQuote> {
    this.store();
    const now = new Date();
    const priced = await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const subscription = await startDuePeriod(tx, await lockSubscription(tx, getTenantId()), now);
      return priceChoice(tx, subscription, choice, now);
    });
    return priced.quote;
  }

  // The quote again, under the subscription's lock, and a payment for it. A total of ৳0 is paid at
  // once (B4); anything else opens Omnivo's SSLCommerz page after the commit
  async checkout(input: BillingCheckoutInput): Promise<BillingCheckout> {
    const store = this.store();
    const tenantId = getTenantId();
    const userId = currentPrincipal().userId;
    const now = new Date();

    const made = await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const subscription = await startDuePeriod(tx, await lockSubscription(tx, tenantId), now);
      const priced = await priceChoice(tx, subscription, input, now);
      const { quote } = priced;
      // A coupon typed and not taken: the quote showed why, and paying without it is a new
      // choice the person makes by removing it
      if (quote.couponProblem !== null) throw couponRefused(quote.couponProblem);
      // Decision 46: the amount the person agreed to, or nothing. A newer release, the coupon's
      // last use or the clock (fewer days left, less credit) may have moved it since the quote
      if (compareMoney(input.total, quote.total) !== 0) {
        throw new AppError(409, 'billing_quote_changed', 'The price changed. Look at it again.');
      }

      const free = isZeroMoney(quote.total);
      const [payment] = await tx
        .insert(subscriptionPayments)
        .values({
          tenantId,
          status: free ? 'paid' : 'started',
          kind: quote.kind,
          method: free ? 'none' : 'sslcommerz',
          tranId: free ? null : newTranId(),
          releaseNumber: quote.release,
          planProductId: priced.plan.id,
          planPriceId: priced.planPriceId,
          planCode: priced.plan.code,
          planNameEn: priced.plan.name.en,
          planNameBn: priced.plan.name.bn,
          interval: input.interval,
          planRank: priced.planRank,
          lines: priced.lines,
          subtotal: quote.subtotal,
          discount: priced.discount,
          credit: quote.credit,
          total: quote.total,
          couponId: priced.coupon?.id ?? null,
          couponCode: priced.coupon?.code ?? null,
          couponMonths: priced.coupon?.months ?? 0,
          startsAt: priced.startsAt,
          endsAt: priced.endsAt,
          paidAt: free ? now : null,
          receiptNo: free ? await receiptNumberFor(tx, now) : null,
          createdBy: userId,
        })
        .returning();
      if (payment === undefined) throw new Error('The subscription payment was not written');

      await asApp(tx, () =>
        audit(tx, {
          action: 'subscription_payment.started',
          entityType: 'subscription_payment',
          entityId: payment.id,
          changes: {
            plan: { from: null, to: payment.planCode },
            interval: { from: null, to: payment.interval },
            kind: { from: null, to: payment.kind },
            total: { from: null, to: payment.total },
          },
        }),
      );
      if (free) await settleFreePayment(tx, subscription, payment, now, this.logger);
      return { payment, free, ...(await this.payerOf(tx, tenantId)) };
    });

    if (made.free) {
      // After the commit: the plan may have changed this second (an upgrade covered by the credit)
      await this.entitlements.invalidate([tenantId]);
      return { payment: await this.answerOf(made.payment.id), url: null };
    }

    const { payment } = made;
    // newTranId() above; the column is NULL only for method none
    const tranId = payment.tranId ?? '';
    const page = await this.gateway.openPage(store, {
      tranId,
      amount: payment.total,
      returnUrl: new URL(BILLING_RETURN_PATH, this.config.apiBaseUrl).toString(),
      noticeUrl: new URL(BILLING_NOTICE_PATH, this.config.apiBaseUrl).toString(),
      customer: made.customer,
      description: `Omnivo ${payment.planNameEn} (${payment.interval === 'year' ? 'yearly' : 'monthly'})`,
      items: payment.lines.length,
      fakePageUrl: new URL(BILLING_FAKE_GATEWAY_APP_PATH, this.config.appOrigin).toString(),
    });
    if (!page.ok) {
      // The gateway refused Omnivo's store or did not answer: no page, so the try is over, and the
      // person may start another at once (a not_opened try waits for nothing). Logged, because
      // it is Omnivo's own store that failed, not the workspace
      this.logger.error(
        `SSLCommerz opened no page for subscription payment ${tranId}: ${page.problem}`,
      );
      await this.withTenant(async (tx) => {
        await asPlatform(tx);
        await tx
          .update(subscriptionPayments)
          .set({ status: 'not_opened', updatedAt: new Date() })
          .where(
            and(
              eq(subscriptionPayments.tenantId, tenantId),
              eq(subscriptionPayments.id, payment.id),
              eq(subscriptionPayments.status, 'started'),
            ),
          );
      });
      return { payment: await this.answerOf(payment.id), url: null };
    }
    return { payment: await this.answerOf(payment.id), url: page.url };
  }

  // The workspace's payments, newest first. As omnivo_app: it may read them (0097), and RLS keeps
  // them to this workspace
  list(query: z.output<typeof pageQuerySchema>): Promise<SubscriptionPaymentPage> {
    return this.withTenant(async (tx) => {
      const filters = [eq(subscriptionPayments.tenantId, getTenantId())];
      const cursor = decodeCursor(query.cursor, cursorSchema);
      if (cursor !== undefined) {
        const [createdAt, id] = cursor;
        filters.push(
          sql`(${subscriptionPayments.createdAt}, ${subscriptionPayments.id}) < (${createdAt}::timestamptz, ${id}::uuid)`,
        );
      }
      const rows = await tx
        .select({
          payment: subscriptionPayments,
          createdByName: users.fullName,
          createdKey: isoText(sql`${subscriptionPayments.createdAt}`).mapWith(String),
        })
        .from(subscriptionPayments)
        .leftJoin(users, eq(users.id, subscriptionPayments.createdBy))
        .where(and(...filters))
        // subscription_payments_tenant_created_idx
        .orderBy(desc(subscriptionPayments.createdAt), desc(subscriptionPayments.id))
        .limit(query.limit + 1);
      const page = toPage(rows, query.limit, (last) => [last.createdKey, last.payment.id]);
      return {
        items: await Promise.all(
          page.items.map((row) => paymentOf(row.payment, row.createdByName, this.storage)),
        ),
        nextCursor: page.nextCursor,
      };
    });
  }

  get(paymentId: string): Promise<SubscriptionPayment> {
    return this.answerOf(paymentId);
  }

  // "Check again": the gateway is asked by our tran_id about a try that is still started. Any
  // other try is answered as it is: paid is final, and an ended one has nothing to ask
  async check(paymentId: string): Promise<SubscriptionPayment> {
    const store = this.store();
    const tenantId = getTenantId();
    const payment = await this.withTenant(async (tx) => this.rowOf(tx, paymentId));
    if (payment.status === 'started' && payment.tranId !== null) {
      const answer = await this.gateway.find(store, payment.tranId);
      await this.record(tenantId, payment.id, answer);
    }
    return this.answerOf(paymentId);
  }

  // SSLCommerz's return (B10's fake page posts the same). Settled first when the try is known and
  // the server takes payments, then the browser goes to the Plan and billing page, which shows the
  // payment it names. Every failure ends on that page too: a browser is never left on an API error
  async gatewayReturn(post: GatewayPost): Promise<Redirect> {
    const target = new URL(BILLING_APP_PATH, this.config.appOrigin);
    try {
      const paymentId = await this.settleFromGateway(post);
      if (paymentId !== null) target.searchParams.set('payment', paymentId);
    } catch (error) {
      this.logger.error(`The billing return failed: ${String(error)}`);
    }
    return { url: target.toString() };
  }

  // SSLCommerz's own server (its IPN). Always { received: true }: an answer it does not like makes
  // it post again and again, and what it posts is only a reason to ask it ourselves
  async gatewayNotice(post: GatewayPost): Promise<{ received: true }> {
    try {
      await this.settleFromGateway(post);
    } catch (error) {
      this.logger.error(`The billing notice failed: ${String(error)}`);
    }
    return { received: true };
  }

  // The try a gateway's post names, settled: the payment's id, or null when the post names no
  // try of ours. Nothing in the post is believed but the two ids: the gateway is asked itself, by
  // the val_id when there is one (the paid case), else by our tran_id
  private async settleFromGateway(post: GatewayPost): Promise<string | null> {
    const tranId = billingTranIdSchema.safeParse(post.tran_id);
    if (!tranId.success) return null;
    // Before anyone knows the workspace: as omnivo_platform, whose policy sees every payment
    // (0097). Read only: this read decides nothing
    const [found] = await this.platformDb.staff(
      (tx) =>
        tx
          .select({
            id: subscriptionPayments.id,
            tenantId: subscriptionPayments.tenantId,
            status: subscriptionPayments.status,
          })
          .from(subscriptionPayments)
          .where(eq(subscriptionPayments.tranId, tranId.data)),
      { readOnly: true },
    );
    if (found === undefined) {
      // Made up, or another system's id. Logged, so money that arrived for it can be found in
      // SSLCommerz's panel
      this.logger.warn(`SSLCommerz came back for an unknown billing tran_id ${tranId.data}`);
      return null;
    }
    const store = this.config.payments.billingStore;
    if (found.status === 'paid' || store === null) return found.id;

    let answer: GatewayAnswer = { kind: 'none' };
    if (post.val_id !== null) answer = await this.gateway.validate(store, post.val_id);
    if (answer.kind === 'none') answer = await this.gateway.find(store, tranId.data);
    await this.record(found.tenantId, found.id, answer);
    return found.id;
  }

  // An answer recorded in the workspace's own transaction (its audit row and its outbox event need
  // its tenant context), then the plan's cache cleared once it is committed
  private async record(tenantId: string, paymentId: string, answer: GatewayAnswer): Promise<void> {
    const result = await runWithTenant(tenantId, () =>
      this.withTenant(async (tx) => {
        await asPlatform(tx);
        return recordAnswer(tx, tenantId, paymentId, answer, new Date(), this.logger);
      }),
    );
    if (result?.paidNow === true) await this.entitlements.invalidate([tenantId]);
  }

  private async rowOf(tx: Transaction, paymentId: string): Promise<PaymentRow> {
    const [row] = await tx
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.tenantId, getTenantId()),
          eq(subscriptionPayments.id, paymentId),
        ),
      );
    if (row === undefined) throw notFound('Payment');
    return row;
  }

  // One payment as the routes answer it, read after the commit as omnivo_app
  private answerOf(paymentId: string): Promise<SubscriptionPayment> {
    return this.withTenant(async (tx) => {
      const row = await this.rowOf(tx, paymentId);
      const [person] =
        row.createdBy === null
          ? []
          : await tx
              .select({ name: users.fullName })
              .from(users)
              .where(eq(users.id, row.createdBy));
      return paymentOf(row, person?.name ?? null, this.storage);
    });
  }

  // What SSLCommerz asks about the customer, from the workspace's settings. Its page wants a
  // phone and an address; a workspace that has typed none sends a placeholder, because the
  // receipt (ours) is what counts, not the gateway's copy. Read as omnivo_app (the settings are
  // the workspace's), in the checkout's transaction
  private async payerOf(
    tx: Transaction,
    tenantId: string,
  ): Promise<{ customer: { name: string; phone: string; address: string; area: string } }> {
    return asApp(tx, async () => {
      const [row] = await tx
        .select({
          name: tenants.name,
          legalName: tenantSettings.legalName,
          phone: tenantSettings.phone,
          address: tenantSettings.address,
        })
        .from(tenants)
        .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      return {
        customer: {
          name: row?.legalName ?? row?.name ?? 'Omnivo workspace',
          phone: row?.phone ?? 'Not given',
          address: row?.address ?? 'Bangladesh',
          area: 'Bangladesh',
        },
      };
    });
  }
}
```

**`paymentOf()`.** The row as the contract's `SubscriptionPayment`. The lines are cut back to `BillingLine`'s fields:
the product ids and the entitlements are the server's (the contract's parse would drop them anyway, but the copy
says it). The receipt's download is a signed link made per answer, `null` until part 4's worker has drawn the PDF.
`createdBy` is `null` when the person's account is gone (the `LEFT JOIN` finds no name).

**`store()`.** Every pay route first checks that the server has a store, so a stack without one answers 503 before
it reads anything.

**`quote()`.** In a transaction as `omnivo_platform`, under the subscription's lock, exactly as the checkout will
work it out. It writes nothing except a period that was due to start anyway.

**`checkout()`.**

1. The quote again, in the checkout's own transaction, under the lock.
2. A coupon problem is refused (see `couponRefused()`).
3. The total must be the one the person saw (decision 46): `compareMoney`, so `"2500"` and `"2500.0000"` are the
   same amount. Anything else is 409 `billing_quote_changed`, and the page asks for a new quote.
4. The payment row. A total of ৳0 is inserted already paid, with method `none`, no `tran_id` and its receipt number
   (part 2's checks want all of that together). Anything else is `started` with a new `tran_id` (`newTranId()`, the
   shop's: 20 random letters and digits).
5. The audit row `subscription_payment.started`, then, for ৳0, `settleFreePayment()` places and applies it at once.
6. After the commit, for ৳0: the plan's cache is cleared and the answer has no url.
7. Otherwise Omnivo's SSLCommerz page is opened **after** the commit, outside every transaction, so no lock waits for
   SSLCommerz. The return and the notice both go to the API's own address (part 1, decision 40). The description
   names the plan and the interval for SSLCommerz's own report.
8. A page that did not open (mine 62): the try is moved to `not_opened` at once, only if it is still `started`, and
   the answer has no url. The person may try again at once: a `not_opened` try waits for nothing. It is logged as an
   error, because it is Omnivo's own store that failed, not the workspace.

**`list()`.** As `omnivo_app`, which may read the payments (0097). Newest first, by `created_at` and `id`, with the
same keyset cursor as the shop's coupons: the time is read as text with its microseconds (`isoText`), because a
JavaScript `Date` keeps only milliseconds and a cursor cut to the millisecond could skip a row.

**`check()`.** "Check again" for a try that is still started: the gateway is asked by our `tran_id`. Anything else is
answered as it is.

**`gatewayReturn()` and `gatewayNotice()`.** Both settle the try the post names, then answer. The return always ends
on the app's Plan and billing page with a 303, with `?payment=<id>` only for a try that is ours, and every error is
logged and still ends there: a browser is never left on an API error page. The notice always answers `{ received:
true }`: SSLCommerz posts again and again to a server that does not answer it well, and its post is only a reason to
ask it ourselves.

**`settleFromGateway()`.** Nothing in the post is believed except the two ids. The `tran_id` is checked with
`billingTranIdSchema` (part 1 left the post's own schema lenient, so a broken id still gets the redirect). The try is
found as `omnivo_platform`, whose policy sees every workspace's payments, because nobody knows the workspace yet. A
try already paid is not asked about again. Then the gateway is asked: by the `val_id` when there is one (the paid
case), else, or when the `val_id` names nothing, by the `tran_id`.

**`record()`.** The answer is recorded in the workspace's own transaction (`runWithTenant`, then `withTenant`),
because the audit row needs its tenant context. The plan's cache is cleared after the commit, never before: a request
between a delete and the commit would read the old row and keep it for five minutes.

**`payerOf()` (mine 61).** SSLCommerz's page wants a customer name, phone and address. They come from the
workspace's settings (its legal name, else its name). A workspace that typed no phone or address sends a placeholder:
the receipt (ours, part 4) is what counts, not SSLCommerz's copy. Read as `omnivo_app`, because the settings are the
workspace's.

```ts
import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { BillingPaymentsService } from './billing-payments.service.js';

type Routes = typeof routes.billingPayments;

// Step 24b: paying for the plan. The member's routes need core.billing.manage (the contract), and
// stay open while the workspace is read only (gating.ts), so a closed workspace can pay to open
// itself again. The gateway's two routes are 'public': SSLCommerz's page and server call them
// with a form (bodyType 'form'), and they trust nothing in it but the ids
@Controller()
export class BillingPaymentsController {
  constructor(private readonly payments: BillingPaymentsService) {}

  @Endpoint(routes.billingPayments.quote)
  quote({ body }: RouteInput<Routes['quote']>): Promise<RouteResponse<Routes['quote']>> {
    return this.payments.quote(body);
  }

  @Endpoint(routes.billingPayments.checkout)
  checkout({ body }: RouteInput<Routes['checkout']>): Promise<RouteResponse<Routes['checkout']>> {
    return this.payments.checkout(body);
  }

  @Endpoint(routes.billingPayments.list)
  list({ query }: RouteInput<Routes['list']>): Promise<RouteResponse<Routes['list']>> {
    return this.payments.list(query);
  }

  @Endpoint(routes.billingPayments.get)
  get({ params }: RouteInput<Routes['get']>): Promise<RouteResponse<Routes['get']>> {
    return this.payments.get(params.paymentId);
  }

  @Endpoint(routes.billingPayments.check)
  check({ params }: RouteInput<Routes['check']>): Promise<RouteResponse<Routes['check']>> {
    return this.payments.check(params.paymentId);
  }

  @Endpoint(routes.billingPayments.gatewayReturn)
  gatewayReturn({
    body,
  }: RouteInput<Routes['gatewayReturn']>): Promise<RouteResponse<Routes['gatewayReturn']>> {
    return this.payments.gatewayReturn(body);
  }

  @Endpoint(routes.billingPayments.gatewayNotice)
  gatewayNotice({
    body,
  }: RouteInput<Routes['gatewayNotice']>): Promise<RouteResponse<Routes['gatewayNotice']>> {
    return this.payments.gatewayNotice(body);
  }
}
```

The controller only hands each route's parsed input to the service. The contract (part 1) already says the
permission, the status, the form body and the 303.

```diff
@@ -1,5 +1,8 @@
 import { Global, Module } from '@nestjs/common';
 
+import { PlatformModule } from '../platform/platform.module.js';
+import { BillingPaymentsController } from './billing-payments.controller.js';
+import { BillingPaymentsService } from './billing-payments.service.js';
 import { BillingController } from './billing.controller.js';
 import { EntitlementGuard } from './entitlement.guard.js';
 import { EntitlementService } from './entitlement.service.js';
@@ -8,11 +11,13 @@ import { EntitlementService } from './entitlement.service.js';
 // and the shop's checkout all ask EntitlementService, and none of their modules should need to
 // import this one for it. The limit and approval checks need no service: they are functions on
 // the caller's transaction (plan-limits.ts, workspace-plan.ts), so the worker's copies of those
-// services use them too, without Redis.
+// services use them too, without Redis. Step 24b: paying for the plan (BillingPaymentsService),
+// which reads the platform's rows through PlatformDb.
 @Global()
 @Module({
-  controllers: [BillingController],
-  providers: [EntitlementService, EntitlementGuard],
+  imports: [PlatformModule],
+  controllers: [BillingController, BillingPaymentsController],
+  providers: [EntitlementService, EntitlementGuard, BillingPaymentsService],
   exports: [EntitlementService, EntitlementGuard],
 })
 export class BillingModule {}
```

`BillingModule` imports `PlatformModule` for `PlatformDb` (the gateway's two routes read before the workspace is
known).

### The worker's sweep

```ts
import { Inject, Injectable, Logger } from '@nestjs/common';
import { BILLING_PAYMENT_EXPIRE_MINUTES } from '@omnivo/contracts';
import { subscriptionPayments, tenantSubscriptions } from '@omnivo/db';
import { and, asc, eq, lte } from 'drizzle-orm';

import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { PaymentsConfig } from '../config.js';
import { PAYMENT_GATEWAY, PAYMENTS_CONFIG, WITH_TENANT } from '../infra/tokens.js';
import type { PaymentGateway } from '../payments/gateway.js';
import { PlatformDb } from '../platform/platform-db.js';
import { lockSubscription } from './billing-quote.js';
import { asPlatform } from './billing-roles.js';
import { recordAnswer, startDuePeriod } from './billing-settle.js';
import { EntitlementService } from './entitlement.service.js';

// How many of each a run takes. A run every 5 minutes clears far more than Omnivo will ever have
// waiting; a bigger backlog (the worker was down for a day) is cleared over a few runs
const BATCH = 200;

const MINUTE_MS = 60 * 1000;

// Step 24b: every 5 minutes, the two things about paying that no request would do in time:
// - a paid period that waited (a renewal, a downgrade, a plan bought in the trial) starts on its
//   day: the plan, its entitlements and its add-ons change (decision 52: its days were already
//   added when it was paid, so nobody saw grace in between)
// - a try nobody came back from is asked about once more after BILLING_PAYMENT_EXPIRE_MINUTES,
//   then expired when the gateway knows no payment for it (B8), so the Plan and billing page stops
//   waiting for it. A payment that comes after that still counts (0097 lets an expired try become
//   paid)
// Provided by WorkerModule only. Each workspace in its own short transaction, like a request, so
// one that fails is logged and the others go on; the next run tries it again.
@Injectable()
export class BillingSweep {
  private readonly logger = new Logger(BillingSweep.name);

  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(PAYMENTS_CONFIG) private readonly config: PaymentsConfig,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly entitlements: EntitlementService,
  ) {}

  async run(now: Date = new Date()): Promise<{ started: number; asked: number }> {
    const started = await this.startDuePeriods(now);
    const asked = await this.askOldTries(now);
    return { started, asked };
  }

  private async startDuePeriods(now: Date): Promise<number> {
    // Across every workspace, as omnivo_platform (0095 and 0097 let it read every row)
    const due = await this.platformDb.staff(
      (tx) =>
        tx
          .select({ tenantId: tenantSubscriptions.tenantId })
          .from(tenantSubscriptions)
          .innerJoin(
            subscriptionPayments,
            and(
              eq(subscriptionPayments.tenantId, tenantSubscriptions.tenantId),
              eq(subscriptionPayments.id, tenantSubscriptions.nextPaymentId),
            ),
          )
          .where(lte(subscriptionPayments.startsAt, now))
          .orderBy(asc(subscriptionPayments.startsAt))
          .limit(BATCH),
      { readOnly: true },
    );
    const changed: string[] = [];
    for (const { tenantId } of due) {
      try {
        await runWithTenant(tenantId, () =>
          this.withTenant(async (tx) => {
            await asPlatform(tx);
            // Locked and read again: a checkout or a settle may have started it a moment ago
            await startDuePeriod(tx, await lockSubscription(tx, tenantId), now);
          }),
        );
        changed.push(tenantId);
      } catch (error) {
        this.logger.error(`tenant ${tenantId}: the waiting period did not start: ${String(error)}`);
      }
    }
    // After every commit: the cached plans still say the old plan
    await this.entitlements.invalidate(changed);
    return changed.length;
  }

  private async askOldTries(now: Date): Promise<number> {
    // No store: nothing could have been started, and nothing can be asked
    const store = this.config.billingStore;
    if (store === null) return 0;
    const before = new Date(now.getTime() - BILLING_PAYMENT_EXPIRE_MINUTES * MINUTE_MS);
    const tries = await this.platformDb.staff(
      (tx) =>
        tx
          .select({
            id: subscriptionPayments.id,
            tenantId: subscriptionPayments.tenantId,
            tranId: subscriptionPayments.tranId,
          })
          .from(subscriptionPayments)
          // subscription_payments_started_idx
          .where(
            and(
              eq(subscriptionPayments.status, 'started'),
              lte(subscriptionPayments.createdAt, before),
            ),
          )
          .orderBy(asc(subscriptionPayments.createdAt))
          .limit(BATCH),
      { readOnly: true },
    );
    const paid: string[] = [];
    for (const attempt of tries) {
      if (attempt.tranId === null) continue;
      try {
        // Outside any transaction: no lock waits for SSLCommerz
        const answer = await this.gateway.find(store, attempt.tranId);
        // The gateway could not be asked: the try stays started, and the next run asks again
        if (answer.kind === 'problem') continue;
        const result = await runWithTenant(attempt.tenantId, () =>
          this.withTenant(async (tx) => {
            await asPlatform(tx);
            return recordAnswer(tx, attempt.tenantId, attempt.id, answer, now, this.logger, {
              expire: true,
            });
          }),
        );
        if (result?.paidNow === true) paid.push(attempt.tenantId);
      } catch (error) {
        this.logger.error(
          `subscription payment ${attempt.id}: the last look failed: ${String(error)}`,
        );
      }
    }
    await this.entitlements.invalidate(paid);
    return tries.length;
  }
}
```

Every 5 minutes (mine 58):

- **Waiting periods whose day came.** Found across every workspace as `omnivo_platform` (read only), then each one
  started in its own tenant transaction, under its lock, with `startDuePeriod()`. Read again under the lock, because
  a checkout or a settle may have started it a moment ago; then it does nothing. One workspace that fails is logged,
  and the others go on.
- **Tries nobody came back from** (B8). Started more than 30 minutes ago: the gateway is asked by the `tran_id`,
  outside any transaction. A problem asking (SSLCommerz down) leaves the try started for the next run. Any other
  answer is recorded with `expire: true`.
- `BATCH` (200 of each per run): far more than Omnivo will have waiting; after a long stop of the worker, the
  backlog is cleared over a few runs.
- The plans' cache is cleared after the commits, for every workspace that changed.

```diff
@@ -56,6 +56,10 @@ export const SHIPMENT_POLL = 'storefront-shipments.poll';
 // Step 24a: every hour, move the trials that ended to the Free plan (decision 7)
 export const FREE_PLAN_SWEEP = 'subscriptions.free-plan-sweep';
 
+// Step 24b: every 5 minutes, start the paid periods whose day came and ask about the payment
+// tries nobody came back from (B8)
+export const BILLING_SWEEP = 'subscriptions.billing-sweep';
+
 // What a job carries: the outbox row minus its bookkeeping. The job name is the event type.
 // Redis is data from outside this process, so the worker checks this shape before using it.
 export const eventJobDataSchema = z.object({
@@ -183,6 +187,18 @@ export class Queues implements OnApplicationShutdown {
     );
   }
 
+  // Step 24b: the same, for the billing sweep. Every 5 minutes, like the shop's pending orders: a
+  // paid period starts at most that long after its day (its access was extended when it was paid,
+  // decision 52, so nobody sees grace meanwhile), and a try is expired 30 to 35 minutes after it
+  // was made
+  async scheduleBillingSweep(): Promise<void> {
+    await this.queues.jobs.upsertJobScheduler(
+      'subscriptions-billing-sweep',
+      { every: SWEEP_MS },
+      { name: BILLING_SWEEP },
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
 
+import { BillingSweep } from '../billing/billing-sweep.js';
 import { FreePlanSweep } from '../billing/free-plan-sweep.js';
 import {
   type OutboxEvent,
@@ -27,6 +28,7 @@ import { OutboxRelay } from './outbox-relay.js';
 import {
   eventJobDataSchema,
   type EventJobData,
+  BILLING_SWEEP,
   FREE_PLAN_SWEEP,
   isOutboxEventType,
   OUTBOX_CLEANUP,
@@ -57,6 +59,7 @@ export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutd
     private readonly orderSweep: PendingOrderSweep,
     private readonly shipmentPoll: ShipmentPoll,
     private readonly freePlanSweep: FreePlanSweep,
+    private readonly billingSweep: BillingSweep,
   ) {}
 
   async onApplicationBootstrap(): Promise<void> {
@@ -77,6 +80,7 @@ export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutd
     await this.queues.schedulePendingOrderSweep();
     await this.queues.scheduleShipmentPoll();
     await this.queues.scheduleFreePlanSweep();
+    await this.queues.scheduleBillingSweep();
   }
 
   // close() stops taking new jobs and waits for the running ones, before the database closes
@@ -120,6 +124,13 @@ export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutd
       if (moved > 0) this.logger.log(`subscriptions: ${String(moved)} ended trials on Free`);
       return;
     }
+    // Step 24b: like the sweeps, no retries of its own; the next one is 5 minutes later
+    if (job.name === BILLING_SWEEP) {
+      const { started, asked } = await this.billingSweep.run();
+      if (started > 0) this.logger.log(`subscriptions: ${String(started)} paid periods started`);
+      if (asked > 0) this.logger.log(`subscriptions: asked about ${String(asked)} payment tries`);
+      return;
+    }
     // A job we cannot read will never become readable: no retries
     if (!isOutboxEventType(job.name)) throw new UnrecoverableError(`Unknown job ${job.name}`);
     const data = eventJobDataSchema.safeParse(job.data);
```

```diff
@@ -2,6 +2,7 @@ import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '
 import { createDb, type Db } from '@omnivo/db';
 import { Redis } from 'ioredis';
 
+import { BillingSweep } from '../billing/billing-sweep.js';
 import { EntitlementService } from '../billing/entitlement.service.js';
 import { FreePlanSweep } from '../billing/free-plan-sweep.js';
 import { createWithTenant } from '../common/tenant/with-tenant.js';
@@ -221,6 +222,9 @@ export class WorkerModule implements OnApplicationShutdown {
         PlatformDb,
         EntitlementService,
         FreePlanSweep,
+        // Step 24b: the billing sweep (B8, decision 52). It reads across every workspace as
+        // omnivo_platform (PlatformDb) and writes each one in its own tenant transaction
+        BillingSweep,
       ],
     };
   }
```

Like 24a's sweep: a scheduler adds the job (one schedule however many workers run), and it has no retries of its own;
the next run is 5 minutes later. Every 5 minutes, not every hour like 24a's: a paid period should start close to its
day, and an expired try should not keep the page waiting long.

### The audit actions

```diff
@@ -334,6 +334,12 @@ export const AUDIT_ACTIONS = [
   // saved CSV map writes nothing here: it changes no money and no document
   'storefront_payout.created',
   'storefront_payout.voided',
+  // Step 24b: a payment for the plan (entity = subscription_payment). started: a member opened the
+  // gateway's page (the plan, the interval, the total). paid: the money arrived, or a total of ৳0
+  // needed none (the receipt number, how it was paid). In the workspace's own log, never the
+  // platform's: it is the workspace's money and the workspace's plan
+  'subscription_payment.started',
+  'subscription_payment.paid',
 ] as const;
 export type AuditAction = (typeof AUDIT_ACTIONS)[number];
 
@@ -402,6 +408,7 @@ export const AUDIT_ENTITY_TYPES = [
   'storefront_payment_gateway',
   'courier_account',
   'storefront_payout',
+  'subscription_payment',
 ] as const;
 export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];
 
```

```diff
@@ -7612,6 +7612,7 @@ export const en = {
       storefront_payment_gateway: 'Shop payment gateway',
       courier_account: 'Shop couriers',
       storefront_payout: 'Courier payouts',
+      subscription_payment: 'Plan payments',
     },
     columns: {
       when: 'When',
@@ -8020,6 +8021,11 @@ export const en = {
         created: 'Recorded a courier’s payout',
         voided: 'Voided a courier’s payout',
       },
+      // Step 24b
+      subscription_payment: {
+        started: 'Started a payment for the plan',
+        paid: 'Paid for the plan',
+      },
     },
     // changes-এর ঘরের নাম → লেখা। তালিকায় না থাকলে কাঁচা নামই দেখায় (নতুন সার্ভারের নতুন ঘর)
     fields: {
```

```diff
@@ -6979,6 +6979,7 @@ export const bn: Messages = {
       storefront_payment_gateway: 'শপের পেমেন্ট গেটওয়ে',
       courier_account: 'শপের কুরিয়ার',
       storefront_payout: 'কুরিয়ার পেআউট',
+      subscription_payment: 'Plan-এর পেমেন্ট',
     },
     columns: {
       when: 'কখন',
@@ -7375,6 +7376,11 @@ export const bn: Messages = {
         created: 'কুরিয়ারের একটা পেআউট লিখেছেন',
         voided: 'কুরিয়ারের একটা পেআউট বাতিল করেছেন',
       },
+      // Step 24b
+      subscription_payment: {
+        started: 'Plan-এর পেমেন্ট শুরু করেছেন',
+        paid: 'Plan-এর টাকা দিয়েছেন',
+      },
     },
     fields: {
       name: 'নাম',
```

Two actions on a new entity type, `subscription_payment`: `started` (the plan, the interval, the kind and the total)
and `paid` (the receipt number, the total, how it was paid). They are in the workspace's own audit log, which the
owner reads. The words follow the other actions ("Started a payment for the plan").

After this change `packages/contracts/openapi.json` is out of date (the audit list is in it). Run `pnpm gen:openapi`
and commit the result. It also brings in part 1's routes, which the earlier parts left out of the file.

### The store's three names on the servers

```diff
@@ -49,6 +49,13 @@ STOREFRONT_SHOP_KEY=dev-only-shop-key-change-me-0123456789abcdef
 # save a password. Changing it later makes every saved password unreadable until it is typed again
 # PAYMENT_GATEWAY=fake
 CREDENTIALS_KEY=ZGV2LW9ubHktY3JlZGVudGlhbHMta2V5LTMyYnl0ZXM=
+# Step 24b: Omnivo's own SSLCommerz store, where the workspaces pay for their plan (not a shop's
+# store). Read by the API and the worker. All three or none: left out, the pay routes answer
+# billing_payments_off. With the fake gateway any id and password work; the values below are for
+# development. BILLING_STORE_MODE is sandbox or live
+BILLING_STORE_ID=omnivo_dev_store
+BILLING_STORE_PASSWORD=dev-only-not-a-real-password
+BILLING_STORE_MODE=sandbox
 # Step 28a: couriers, read by the API and the worker. COURIER_MODE is fake (books every parcel
 # without calling anyone; move a parcel by posting a webhook) or live (Steadfast's own API); left
 # out, fake outside production and live in production, which refuses fake. A courier account's
```

```diff
@@ -51,6 +51,16 @@ x-storefront-env: &storefront-env
   # Seals the tenants' SSLCommerz passwords and courier keys: 32 bytes in base64
   CREDENTIALS_KEY: ${CREDENTIALS_KEY:?set CREDENTIALS_KEY in .env}
 
+# Step 24b: Omnivo's own SSLCommerz store, where the workspaces pay for their plan. The API opens
+# its pages; the worker asks it about the tries nobody came back from. Optional: a stack whose .env
+# has none of the three takes no payments (the pay routes answer billing_payments_off), and two of
+# the three stop both processes at start with the missing name. Real passwords only in .env
+x-billing-env: &billing-env
+  BILLING_STORE_ID: ${BILLING_STORE_ID:-}
+  BILLING_STORE_PASSWORD: ${BILLING_STORE_PASSWORD:-}
+  # sandbox (the demo) or live (production, once Omnivo has its live store)
+  BILLING_STORE_MODE: ${BILLING_STORE_MODE:-}
+
 services:
   db:
     image: postgres:17-alpine
@@ -173,7 +183,7 @@ services:
       storage-init:
         condition: service_completed_successfully
     environment:
-      <<: [*storage-env, *origins, *storefront-env]
+      <<: [*storage-env, *origins, *storefront-env, *billing-env]
       NODE_ENV: production
       DATABASE_URL: postgres://omnivo_app:${APP_DB_PASSWORD}@db:5432/omnivo
       REDIS_URL: redis://cache:6379
@@ -208,7 +218,7 @@ services:
       storage-init:
         condition: service_completed_successfully
     environment:
-      <<: [*storage-env, *origins, *storefront-env]
+      <<: [*storage-env, *origins, *storefront-env, *billing-env]
       NODE_ENV: production
       DATABASE_URL: postgres://omnivo_app:${APP_DB_PASSWORD}@db:5432/omnivo
       WORKER_DATABASE_URL: postgres://omnivo_worker:${WORKER_DB_PASSWORD}@db:5432/omnivo
```

Development gets a fake store (any id works with the fake gateway), so the pay routes answer at once after
`cp .env.example .env`. On the servers the three names are optional (`${…:-}`) and shared by the API and the worker
through one anchor. Neither stack's `.env` needs them for a deploy: without them paying is off (503), and nothing
else changes. The demo gets the sandbox store and production the live one, once Omnivo has them (B12).

### Check part 3

```bash
pnpm turbo build --filter='./packages/*'
pnpm turbo typecheck
pnpm exec eslint apps/api/src/billing apps/api/src/worker apps/api/src/common/http apps/api/src/config.ts apps/api/src/payments
pnpm --filter @omnivo/api test
pnpm --filter @omnivo/contracts test:openapi
```

The whole repo type-checks (17 of 17). The API's unit tests pass (307), including `contract.spec.ts`, which failed
since part 1 because nothing served the billing routes yet; now every route of the contract has its handler. 24a's
billing integration and tenant-leak tests still pass (21) with the add-ons in the entitlements.

While writing this part, a short throwaway test ran the whole path once on a real database, with the fake gateway: a
plan bought during the trial (B1) was paid through the return path (303 to `/billing?payment=…`), got
`OMN-2026-27-00001`, waited with the trial's access moved to the new period's end (decision 52), and refused a second
period (409 `billing_period_ahead`); a form posted to the quote route was refused (415); once the day came, the quote
started the period itself; two more users as an add-on cost ৳599.99 for the days left and raised the user limit from
5 to 15; the same plan by the year was an upgrade with ৳3,099.94 of credit from the month and the add-on; and the
list paged. Part 5 turns this into the real integration tests.

## Part 4: The receipt

Part 3 gives a paid payment its receipt number (`OMN-2026-27-00001`, B7). This part makes the receipt itself: a PDF
drawn once by the worker and kept in storage, so the Plan and billing page can offer it for download, and an email
with the PDF attached to the member who paid and to every owner of the workspace.

Nothing in this part runs inside the request that was paid. The settle runs inside the gateway's return, while the
person waits for the page. Drawing a PDF there would make that wait longer, and a drawing that failed would roll back
the payment's own transaction. So the settle only writes an outbox event, and the worker does the rest.

Two choices were made while writing this part. They are small, and easy to change if you want something else:

- **Decision 65: the receipt's language is the payer's.** B7 says "the workspace's language", but a workspace has no
  language of its own: only each user has one (`users.language`). The receipt is one stored file, so it is drawn
  once, in the language of the member who started the payment. A payment with no payer (a bank transfer Finance types
  in 24d) and a user who never chose a language get English.
- **Decision 66: one email per language.** Each person reads the email's words in their own language (English when
  they never chose). People who read the same language get one email together, with all their addresses in `To`. The
  attachment is the one stored PDF, in the payer's language, so every copy of the receipt says the same thing.

The files, in the order of this part:

| File | What it does |
|---|---|
| `db/src/schema/outbox-events.ts`, `common/outbox/outbox.ts`, `worker/queues.ts` | two new events and their queues |
| `billing/billing-settle.ts` | the settle asks for the receipt |
| `billing/receipt-seller.ts` | Omnivo's own name and address (placeholders) |
| `billing/receipt-model.ts` | the receipt as a document model, in both languages |
| `billing/receipt-file.handler.ts` | draws and stores the PDF, then asks for the email |
| `mail/subscription-receipt-email.ts` | the email's words |
| `billing/receipt-email.handler.ts` | sends the email with the PDF attached |
| `worker/handlers.ts`, `worker/worker.module.ts` | the two handlers wired in |

### Two events, on two queues

```diff
@@ -42,6 +42,12 @@ export const OUTBOX_EVENT_TYPES = [
   // Step 28a: a shop order's parcel waits to be booked with a courier's API (Packed, "Book
   // courier" or "Book again"). The worker calls the courier, on its own queue (decision 4)
   'storefront.shipment_requested',
+  // Step 24b: a workspace's payment for its plan was paid and has its receipt number. The worker
+  // draws the receipt's PDF and keeps it in storage
+  'billing.payment_paid',
+  // Step 24b: the receipt's PDF is stored; the worker emails it to the payer and the owners, on the
+  // email queue
+  'billing.receipt_email',
 ] as const;
 export type OutboxEventType = (typeof OUTBOX_EVENT_TYPES)[number];
 
```

```diff
@@ -69,6 +69,11 @@ export const outboxPayloadSchemas = {
   // Step 28a: one parcel in `booking`. Its row has the rest (the account, the invoice, the amount);
   // the worker reads the order's name, phone and address when it calls. Never the account's keys
   'storefront.shipment_requested': z.object({ shipmentId: z.uuid() }),
+  // Step 24b: one subscription payment, paid. Its row has the rest (the lines, the money, the
+  // receipt number); the worker draws its PDF. Never the gateway's val_id
+  'billing.payment_paid': z.object({ paymentId: z.uuid() }),
+  // Step 24b: the same payment once its PDF is stored (receipt_file_key). The worker emails it
+  'billing.receipt_email': z.object({ paymentId: z.uuid() }),
 } satisfies Record<OutboxEventType, z.ZodObject>;
 
 export type OutboxPayload<T extends OutboxEventType> = z.output<(typeof outboxPayloadSchemas)[T]>;
```

```diff
@@ -38,6 +38,10 @@ const QUEUE_OF = {
   'storefront.order_confirmed': 'jobs',
   'storefront.payment_paid': 'jobs',
   'storefront.shipment_requested': 'couriers',
+  // Step 24b: the receipt's PDF on the jobs queue, its email on the email queue, so a mail server
+  // that is down never holds back the download on the Plan and billing page
+  'billing.payment_paid': 'jobs',
+  'billing.receipt_email': 'email',
 } satisfies Record<OutboxEventType, QueueName>;
 
 // The hourly maintenance job. Not an outbox event: no request asks for it, a scheduler adds it.
```

**Why two events, not one.** One job could draw the PDF, send the email and save the key. But then the download on the
Plan and billing page would wait for the mail server: if the mail server is down for an hour, the person who just paid
sees "receipt not ready" for an hour, although the PDF was drawn in a second. So the work is split:

- `billing.payment_paid` goes to the `jobs` queue. Its job draws the PDF, stores it and saves its key. From that moment
  the page has a download link.
- `billing.receipt_email` goes to the `email` queue. Its job only sends. A slow mail server holds up only the other
  emails, never a workspace's setup or a report, which is why the email queue exists (step 8).

The payload is only the payment's id, like every other event: the worker reads the row when it runs, so nothing in
the outbox can go stale, and nothing private (the gateway's `val_id`, an address) sits in the outbox table or in Redis.

The event list lives only in TypeScript (`OUTBOX_EVENT_TYPES`); the `type` column has no check in the database, so
there is no migration. The `satisfies` on both maps means that a new event without a payload schema or without a
queue does not compile.

### The settle asks for the receipt

```diff
@@ -10,6 +10,7 @@ import {
 import { and, eq, sql } from 'drizzle-orm';
 
 import { audit } from '../common/audit/audit.js';
+import { emit } from '../common/outbox/outbox.js';
 import type { Transaction } from '../common/tenant/with-tenant.js';
 import type { GatewayAnswer } from '../payments/gateway.js';
 import { asApp } from './billing-roles.js';
@@ -284,10 +285,13 @@ async function afterPaid(
     .where(eq(tenantSubscriptions.tenantId, subscription.tenantId));
 }
 
-// What a payment that was just paid writes as omnivo_app: the workspace's audit row. The role
-// goes back to the platform's after, for the caller's next statement
+// What a payment that was just paid writes as omnivo_app: the workspace's audit row, and (part 4)
+// the event that has the worker draw and email its receipt. Both are the workspace's own tables,
+// in the transaction that marks it paid: a rollback takes back the number, the row and the event
+// together. The role goes back to the platform's after, for the caller's next statement
 async function recordPaidForWorkspace(tx: Transaction, payment: PaymentRow): Promise<void> {
   await asApp(tx, async () => {
+    await emit(tx, 'billing.payment_paid', { paymentId: payment.id });
     await audit(tx, {
       action: 'subscription_payment.paid',
       entityType: 'subscription_payment',
```

`recordPaidForWorkspace()` is the one place every paid payment passes through: the gateway's return and notice, the
"check again" route, the worker's sweep, and the checkout's ৳0 payment (`settleFreePayment`). So one line here covers
them all, and a free payment gets its receipt too (it has a number, B7, and the owner may need it for their books).

The event is written with `asApp()`, next to the audit row: the outbox is the workspace's own table, which only
`omnivo_app` may write. It is in the same transaction that marks the payment paid. If that transaction rolls back,
the receipt number, the paid status and the event all go together, so a receipt is never drawn for a payment that
did not commit. And if it commits, the event is stored even if the API dies a moment later.

### Omnivo's own name on the receipt

```ts
// Step 24b (B11): who gives a subscription receipt. Omnivo is the seller here, not the workspace,
// so these are Omnivo's own name and address, the same on every receipt. PLACEHOLDERS: the company
// fills in its real legal name, address, BIN and phone before the first live payment. A receipt
// already drawn keeps what it said (its PDF is stored once), so fill these in first.
// The type is written out, not taken from the values: with `as const`, `bin: null` would make
// every "is there a BIN?" check look useless to the linter, and fail it once a BIN is typed in
export interface Seller {
  legalName: string;
  address: readonly string[];
  bin: string | null;
  phone: string;
  email: string;
}

export const OMNIVO_SELLER: Seller = {
  // The registered company's name, as on its trade licence
  legalName: 'Omnivo Software Ltd.',
  // One line per line, as the address is printed
  address: ['House 00, Road 00', 'Dhaka 1200, Bangladesh'],
  // null = not registered for VAT yet: the line is left out
  bin: null,
  phone: '+880 1700-000000',
  email: 'billing@omnivosoft.com',
};
```

On this receipt Omnivo is the seller and the workspace is the customer, the other way round from the documents a
workspace sends. So the header carries Omnivo's name and address, the same on every receipt (B11).

**These values are placeholders.** Fill in the real legal name, address, BIN and phone before the first live payment.
A receipt is drawn once and kept, so a receipt drawn before the change keeps the placeholder text.

The type is written out as an interface. With `as const`, TypeScript would type `bin` as the literal `null`, and the
model's `seller.bin === null` check would look useless to the linter (`no-unnecessary-condition`). Once someone typed
a real BIN, the check would suddenly be needed again. With `string | null`, the code is the same either way.

### The receipt as a document model

```ts
import {
  amountInWords,
  compareMoney,
  isZeroMoney,
  type LanguageCode,
  type LocalizedText,
  type PlanInterval,
  type PlanProductType,
  subtractMoney,
  type SubscriptionPaymentMethod,
} from '@omnivo/contracts';

import { DOCUMENT_COPY } from '../documents/copy.js';
import type { DocumentModel } from '../documents/model.js';
import { formatAmount, formatIsoDate, formatNumber } from '../reports/export/format.js';
import type { PaymentRow } from './billing-quote.js';
import type { Seller } from './receipt-seller.js';

// Step 24b (B7): a subscription payment's receipt, as a document model that step 16's
// writeDocumentPdf() draws. The same A4 layout as an invoice or a money receipt, so a receipt from
// Omnivo looks like the documents the workspace sends its own customers, and nothing here draws.
// Pure: the handler reads the rows, this turns them into words and numbers in one language.

// Omnivo's own clock for its own documents: the receipt's fiscal year is counted in it too
// (fiscalYearOf in billing-settle.ts), so the date and the number never disagree about the year
export const RECEIPT_TIME_ZONE = 'Asia/Dhaka';

// What of the payment the receipt shows
export type ReceiptPayment = Pick<
  PaymentRow,
  | 'receiptNo'
  | 'paidAt'
  | 'method'
  | 'tranId'
  | 'cardType'
  | 'bankTranId'
  | 'interval'
  | 'lines'
  | 'subtotal'
  | 'discount'
  | 'couponCode'
  | 'credit'
  | 'total'
  | 'startsAt'
  | 'endsAt'
>;

// Who paid: the workspace as its settings name it
export interface ReceiptWorkspace {
  // The legal name, else the workspace's name
  name: string;
  // The workspace's address in Omnivo ("rahman-textiles")
  slug: string;
  address: string | null;
  bin: string | null;
}

interface ReceiptCopy {
  title: string;
  datePaid: string;
  billedTo: string;
  amountPaid: string;
  paidWith: string;
  bankTransaction: string;
  transaction: string;
  methods: Record<Exclude<SubscriptionPaymentMethod, 'sslcommerz'>, string>;
  // The gateway did not say how: a card type is missing on some answers
  online: string;
  columns: { item: string; quantity: string; price: string; amount: string };
  types: Record<PlanProductType, string>;
  every: Record<PlanInterval, string>;
  forDaysLeft: string;
  days: (from: string, to: string) => string;
  subtotal: string;
  coupon: (code: string) => string;
  credit: string;
  minimum: string;
  minimumNote: (minimum: string) => string;
  email: (email: string) => string;
}

// The words, in both languages side by side, like documents/copy.ts; satisfies: a text missing in
// one language does not compile. The words both share with step 16's documents (BIN, phone, the
// page, "In words", No., Total) come from DOCUMENT_COPY, so the two never say them differently
const COPY = {
  en: {
    title: 'Payment receipt',
    datePaid: 'Date paid',
    billedTo: 'Billed to',
    amountPaid: 'Amount paid',
    paidWith: 'Paid with',
    bankTransaction: 'Bank transaction ID',
    transaction: 'Transaction ID',
    methods: { none: 'Nothing to pay', bank_transfer: 'Bank transfer' },
    online: 'Online payment',
    columns: { item: 'Item', quantity: 'Qty', price: 'Price', amount: 'Amount' },
    types: { plan: 'Plan', module: 'Module', addon: 'Add-on' },
    every: { month: 'billed monthly', year: 'billed yearly' },
    forDaysLeft: 'For the days left in the period',
    days: (from, to) => `${from} to ${to}`,
    subtotal: 'Subtotal',
    coupon: (code) => `Coupon ${code}`,
    credit: 'Credit for unused days',
    minimum: 'Smallest online payment',
    minimumNote: (minimum) =>
      `An online payment is at least ${minimum}, so the amount due was raised to it.`,
    email: (email) => `Email ${email}`,
  },
  bn: {
    title: 'পেমেন্ট রিসিট',
    datePaid: 'পেমেন্টের তারিখ',
    billedTo: 'যার জন্য',
    amountPaid: 'পরিশোধ',
    paidWith: 'যেভাবে দিয়েছেন',
    bankTransaction: 'ব্যাংকের ট্রানজেকশন আইডি',
    transaction: 'ট্রানজেকশন আইডি',
    methods: { none: 'কিছু দিতে হয়নি', bank_transfer: 'ব্যাংক ট্রান্সফার' },
    online: 'অনলাইন পেমেন্ট',
    columns: { item: 'বিবরণ', quantity: 'পরিমাণ', price: 'দাম', amount: 'টাকা' },
    types: { plan: 'Plan', module: 'Module', addon: 'Add-on' },
    every: { month: 'মাসিক বিল', year: 'বার্ষিক বিল' },
    forDaysLeft: 'চলতি মেয়াদের বাকি দিনগুলোর জন্য',
    days: (from, to) => `${from} থেকে ${to}`,
    subtotal: 'সাবটোটাল',
    coupon: (code) => `কুপন ${code}`,
    credit: 'না-চলা দিনের ক্রেডিট',
    minimum: 'সবচেয়ে কম অনলাইন পেমেন্ট',
    minimumNote: (minimum) =>
      `অনলাইন পেমেন্ট কমপক্ষে ${minimum}, তাই বাকি টাকা বাড়িয়ে এতে আনা হয়েছে।`,
    email: (email) => `ইমেইল ${email}`,
  },
} satisfies Record<LanguageCode, ReceiptCopy>;

// A moment's day on Omnivo's clock, as ISO ("2026-12-02"). en-CA writes year-month-day
const ISO_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: RECEIPT_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function dayOf(at: Date, language: LanguageCode): string {
  return formatIsoDate(ISO_DAY.format(at), language);
}

// A product's name in the receipt's language. A product with no Bangla name keeps its English one
function nameOf(name: LocalizedText, language: LanguageCode): string {
  return language === 'bn' ? (name.bn ?? name.en) : name.en;
}

export function receiptModelOf(input: {
  payment: ReceiptPayment;
  workspace: ReceiptWorkspace;
  seller: Seller;
  language: LanguageCode;
  // BILLING_MIN_CHARGE, passed in so a test can see the note without knowing the constant
  minimumCharge: string;
}): DocumentModel {
  const { payment, workspace, seller, language } = input;
  const copy: ReceiptCopy = COPY[language];
  const shared = DOCUMENT_COPY[language];
  // A paid payment always has both (subscription_payments_status_check). A row without them is a
  // bug in the caller, not something a receipt can say
  if (payment.receiptNo === null || payment.paidAt === null) {
    throw new Error('Only a paid payment has a receipt');
  }
  // Money always with its paisa, like every accounting document (CLAUDE.md → Money)
  const money = (value: string) => `৳${formatAmount(value, language)}`;
  const days = copy.days(dayOf(payment.startsAt, language), dayOf(payment.endsAt, language));

  // What the total is before the ৳10 minimum (B4). More than that only when the minimum applied
  const owed = subtractMoney(subtractMoney(payment.subtotal, payment.discount), payment.credit);
  const raised = compareMoney(payment.total, owed) > 0 ? subtractMoney(payment.total, owed) : null;

  const paidWith =
    payment.method === 'sslcommerz'
      ? (payment.cardType ?? copy.online)
      : copy.methods[payment.method];

  return {
    language,
    title: copy.title,
    number: payment.receiptNo,
    fileName: `${payment.receiptNo}.pdf`,
    company: {
      name: seller.legalName,
      lines: [
        ...seller.address,
        ...(seller.bin === null ? [] : [shared.bin(seller.bin)]),
        shared.phone(seller.phone),
        copy.email(seller.email),
      ],
      // Omnivo's receipt carries no picture: its name is the header
      logo: null,
    },
    meta: [
      { label: shared.number, value: payment.receiptNo },
      { label: copy.datePaid, value: dayOf(payment.paidAt, language) },
    ],
    party: {
      label: copy.billedTo,
      name: workspace.name,
      code: workspace.slug,
      lines: [
        ...(workspace.address?.split('\n') ?? []),
        ...(workspace.bin === null ? [] : [shared.bin(workspace.bin)]),
      ],
    },
    facts: [
      { label: copy.amountPaid, value: money(payment.total) },
      { label: copy.paidWith, value: paidWith },
      ...(payment.bankTranId === null
        ? []
        : [{ label: copy.bankTransaction, value: payment.bankTranId }]),
      ...(payment.tranId === null ? [] : [{ label: copy.transaction, value: payment.tranId }]),
    ],
    table: {
      columns: [
        { label: copy.columns.item, align: 'left', width: 5 },
        { label: copy.columns.quantity, align: 'right', width: 1 },
        { label: copy.columns.price, align: 'right', width: 2 },
        { label: copy.columns.amount, align: 'right', width: 2 },
      ],
      rows: payment.lines.map((line) => ({
        cells: [
          nameOf(line.name, language),
          formatNumber(String(line.quantity), 0, language),
          money(line.unitPrice),
          money(line.amount),
        ],
        details: [
          `${copy.types[line.type]} · ${copy.every[line.interval]}`,
          // An add-on bought in the middle of a period costs only its days (B5); the period's own
          // lines cover all of it
          line.prorated ? copy.forDaysLeft : days,
        ],
      })),
    },
    totals: {
      note: raised === null ? null : copy.minimumNote(money(input.minimumCharge)),
      rows: [
        { label: copy.subtotal, value: money(payment.subtotal), strong: false },
        ...(payment.couponCode === null || isZeroMoney(payment.discount)
          ? []
          : [
              {
                label: copy.coupon(payment.couponCode),
                // The minus sign step 16's documents use for line discounts
                value: `−${money(payment.discount)}`,
                strong: false,
              },
            ]),
        ...(isZeroMoney(payment.credit)
          ? []
          : [{ label: copy.credit, value: `−${money(payment.credit)}`, strong: false }]),
        ...(raised === null ? [] : [{ label: copy.minimum, value: money(raised), strong: false }]),
        { label: shared.total, value: money(payment.total), strong: true },
      ],
    },
    words: shared.inWords(amountInWords(payment.total, language, 'BDT')),
    note: null,
    signatures: [],
    page: shared.page('{page}', '{pages}'),
  };
}
```

**Why a document model.** Step 16 already draws invoices and money receipts on A4 with `writeDocumentPdf()`: the
header, the party, the facts, a table that repeats its head on every page, the totals, the amount in words and the
page numbers, in both scripts and with the right fonts for Bangla. A receipt from Omnivo needs exactly these parts.
So this file only turns a payment into a `DocumentModel`, and nothing here draws. A fix to how Bangla is drawn
reaches the subscription receipt too, and the receipt looks like the documents the workspace sends its own customers.

The function is pure: it takes the rows and the language and gives back words and numbers. The handler reads the
database; this file can be tested without one.

Notable parts:

- **`RECEIPT_TIME_ZONE = 'Asia/Dhaka'`.** The receipt number's fiscal year is counted in Dhaka time
  (`fiscalYearOf()` in part 3). The date on the receipt must use the same clock. Otherwise a payment at 20:30 UTC on
  30 June would be numbered in the new fiscal year (it is already 1 July in Dhaka) but dated 30 June. The workspace's
  own time zone is not used: this is Omnivo's document, not the workspace's.
- **`ISO_DAY` with `en-CA`.** That locale writes a date as `2026-12-01`, which is what `formatIsoDate()` takes. The
  day is worked out in Dhaka first, and only then formatted, so the server's own time zone can never move it.
- **The period's end.** `endsAt` is the first moment that is no longer paid for. A month bought on 1 December ends
  at the same time on 1 January, so the receipt says "1 Dec 2026 to 1 Jan 2027", like the days the app shows.
- **`owed` and `raised`.** The database keeps `total` as subtotal − discount − credit, or ৳10 when that came out
  between ৳0.01 and ৳9.99 (B4). The receipt shows where the extra came from: when `total` is more than `owed`, a row
  "Smallest online payment" adds the difference, and a note under the table says why. Without that row, the rows
  would not add up to the total, and a customer's accountant would ask about it.
- **`paidWith`.** For a gateway payment it is the gateway's own card type (`BKASH-BKash`, `VISA-Dutch Bangla`), which
  is what the person recognises from their bank. Some answers have no card type; then it says "Online payment". A ৳0
  payment says "Nothing to pay", and a bank transfer (24d) says so.
- **The minus sign.** The coupon and the credit are shown as `−৳349.90`, with the same minus sign step 16's documents
  use for line discounts, never as `৳-349.90`.
- **`prorated`.** An add-on bought in the middle of a period costs only the days left (B5). Its row says "For the days
  left in the period" instead of the period's dates, because its days end with the period, not a month later.
- **Product names.** A product with no Bangla name keeps its English one on a Bangla receipt. "Plan", "Module" and
  "Add-on" stay English in Bangla text, as the app writes them (CLAUDE.md: office terms such as workspace and role
  stay in English).
- **Shared words.** BIN, Phone, No., Total, "In words" and the page line come from step 16's `DOCUMENT_COPY`, so the
  two kinds of document can never say them differently.
- **The throw.** A payment without a receipt number or a paid date cannot be paid (the database's status check), so
  getting one here is a bug in the caller. It throws a plain `Error`, and the job's retries and give-up log it.

```ts
import { describe, expect, it } from 'vitest';

import { writeDocumentPdf } from '../documents/pdf.js';
import { type ReceiptPayment, receiptModelOf } from './receipt-model.js';
import { OMNIVO_SELLER } from './receipt-seller.js';

// A Growth plan bought by the month with one add-on, paid on SSLCommerz with a coupon. Paid at
// 20:30 UTC on 30 Nov, which is already 1 Dec in Dhaka (UTC+6)
const payment: ReceiptPayment = {
  receiptNo: 'OMN-2026-27-00042',
  paidAt: new Date('2026-11-30T20:30:00Z'),
  method: 'sslcommerz',
  tranId: 'BL7Q2M4X9K3P8R1T6W5Z',
  cardType: 'BKASH-BKash',
  bankTranId: '261201abcd',
  interval: 'month',
  lines: [
    {
      code: 'growth',
      type: 'plan',
      name: { en: 'Growth', bn: 'গ্রোথ' },
      interval: 'month',
      quantity: 1,
      unitPrice: '2499.0000',
      amount: '2499.0000',
      prorated: false,
      productId: '00000000-0000-4000-8000-000000000001',
      priceId: '00000000-0000-4000-8000-000000000002',
      entitlements: [],
    },
    {
      code: 'extra_users',
      type: 'addon',
      name: { en: '5 more users', bn: null },
      interval: 'month',
      quantity: 2,
      unitPrice: '500.0000',
      amount: '1000.0000',
      prorated: false,
      productId: '00000000-0000-4000-8000-000000000003',
      priceId: '00000000-0000-4000-8000-000000000004',
      entitlements: [],
    },
  ],
  subtotal: '3499.0000',
  discount: '349.9000',
  couponCode: 'WELCOME10',
  credit: '0.0000',
  total: '3149.1000',
  startsAt: new Date('2026-11-30T20:30:00Z'),
  endsAt: new Date('2026-12-31T20:30:00Z'),
};

const workspace = {
  name: 'Rahman Textiles Ltd.',
  slug: 'rahman-textiles',
  address: 'Plot 14, BSCIC\nNarayanganj',
  bin: '000123456-0101',
};

function model(change: Partial<ReceiptPayment>, language: 'en' | 'bn' = 'en') {
  return receiptModelOf({
    payment: { ...payment, ...change },
    workspace,
    seller: OMNIVO_SELLER,
    language,
    minimumCharge: '10.0000',
  });
}

describe('receiptModelOf', () => {
  it('names the receipt, Omnivo as the seller and the workspace as the one billed', () => {
    const receipt = model({});
    expect(receipt).toMatchObject({
      title: 'Payment receipt',
      number: 'OMN-2026-27-00042',
      fileName: 'OMN-2026-27-00042.pdf',
      company: { name: OMNIVO_SELLER.legalName, logo: null },
      party: {
        label: 'Billed to',
        name: 'Rahman Textiles Ltd.',
        code: 'rahman-textiles',
        // The address keeps its lines, then the BIN
        lines: ['Plot 14, BSCIC', 'Narayanganj', 'BIN 000123456-0101'],
      },
    });
    // The day in Dhaka, not in UTC: paid late on 30 Nov UTC is 1 Dec there
    expect(receipt.meta).toEqual([
      { label: 'No.', value: 'OMN-2026-27-00042' },
      { label: 'Date paid', value: '1 Dec 2026' },
    ]);
    expect(receipt.facts).toEqual([
      { label: 'Amount paid', value: '৳3,149.10' },
      { label: 'Paid with', value: 'BKASH-BKash' },
      { label: 'Bank transaction ID', value: '261201abcd' },
      { label: 'Transaction ID', value: 'BL7Q2M4X9K3P8R1T6W5Z' },
    ]);
  });

  it('lists each line with its period, and takes the coupon off', () => {
    const receipt = model({});
    expect(receipt.table?.rows).toEqual([
      {
        cells: ['Growth', '1', '৳2,499.00', '৳2,499.00'],
        details: ['Plan · billed monthly', '1 Dec 2026 to 1 Jan 2027'],
      },
      {
        cells: ['5 more users', '2', '৳500.00', '৳1,000.00'],
        details: ['Add-on · billed monthly', '1 Dec 2026 to 1 Jan 2027'],
      },
    ]);
    expect(receipt.totals).toEqual({
      note: null,
      rows: [
        { label: 'Subtotal', value: '৳3,499.00', strong: false },
        { label: 'Coupon WELCOME10', value: '−৳349.90', strong: false },
        { label: 'Total', value: '৳3,149.10', strong: true },
      ],
    });
    expect(receipt.words).toBe(
      'In words: Three thousand one hundred forty-nine taka and ten paisa only',
    );
  });

  it('shows the credit, and the raise to the ৳10 minimum with its note (B4)', () => {
    // An upgrade whose credit left ৳4.50: SSLCommerz takes ৳10 at least
    const receipt = model({
      subtotal: '2499.0000',
      discount: '0.0000',
      couponCode: null,
      credit: '2494.5000',
      total: '10.0000',
    });
    expect(receipt.totals).toEqual({
      note: 'An online payment is at least ৳10.00, so the amount due was raised to it.',
      rows: [
        { label: 'Subtotal', value: '৳2,499.00', strong: false },
        { label: 'Credit for unused days', value: '−৳2,494.50', strong: false },
        { label: 'Smallest online payment', value: '৳5.50', strong: false },
        { label: 'Total', value: '৳10.00', strong: true },
      ],
    });
  });

  it('says an add-on bought mid-period is for the days left (B5)', () => {
    const [plan, addon] = payment.lines;
    if (plan === undefined || addon === undefined) throw new Error('two lines');
    const receipt = model({ lines: [{ ...addon, prorated: true, amount: '583.3300' }] });
    expect(receipt.table?.rows[0]?.details).toEqual([
      'Add-on · billed monthly',
      'For the days left in the period',
    ]);
  });

  it('says how a payment with no gateway was paid', () => {
    const free = model({
      method: 'none',
      tranId: null,
      cardType: null,
      bankTranId: null,
      discount: '3499.0000',
      total: '0.0000',
    });
    expect(free.facts).toEqual([
      { label: 'Amount paid', value: '৳0.00' },
      { label: 'Paid with', value: 'Nothing to pay' },
    ]);
  });

  it('writes Bangla with Bangla digits, and an English name where Bangla has none', () => {
    const receipt = model({}, 'bn');
    expect(receipt.title).toBe('পেমেন্ট রিসিট');
    expect(receipt.meta[1]).toEqual({ label: 'পেমেন্টের তারিখ', value: '১ ডিসে, ২০২৬' });
    expect(receipt.table?.rows.map((row) => row.cells[0])).toEqual(['গ্রোথ', '5 more users']);
    expect(receipt.facts[0]).toEqual({ label: 'পরিশোধ', value: '৳৩,১৪৯.১০' });
  });

  it('refuses a payment that was not paid', () => {
    expect(() => model({ receiptNo: null, paidAt: null })).toThrow('Only a paid payment');
  });

  it('is drawn by the documents’ own PDF writer, in both languages', async () => {
    for (const language of ['en', 'bn'] as const) {
      const bytes = await writeDocumentPdf(model({}, language), null);
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    }
  });
});
```

The tests build one payment and change one thing at a time. The payment is made at 20:30 UTC on 30 November, which is
already 1 December in Dhaka: if the time zone were wrong, the date, both lines' periods and the Bangla date would all
fail (this was checked by changing the zone to UTC on purpose: three tests failed). The last test hands the model to
the real `writeDocumentPdf()` in both languages, so a model the writer cannot draw fails here, not in the worker.

### Draw it once, keep it, ask for the email

```ts
import { Inject, Injectable } from '@nestjs/common';
import { BILLING_MIN_CHARGE } from '@omnivo/contracts';
import { subscriptionPayments, tenants, tenantSettings, users } from '@omnivo/db';
import { and, eq, isNull } from 'drizzle-orm';

import {
  emit,
  type EventHandler,
  type OutboxEvent,
  PermanentJobError,
} from '../common/outbox/outbox.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { writeDocumentPdf } from '../documents/pdf.js';
import { WITH_TENANT } from '../infra/tokens.js';
import { StorageService } from '../storage/storage.service.js';
import { asApp, asPlatform } from './billing-roles.js';
import { receiptModelOf } from './receipt-model.js';
import { OMNIVO_SELLER } from './receipt-seller.js';

type Event = OutboxEvent<'billing.payment_paid'>;

const PDF = 'application/pdf';

// Where a receipt's PDF is kept: fixed by the payment, so a job that runs twice writes the same
// object, and under the workspace's own folder like its documents (documents/files.ts)
export function receiptKeyOf(tenantId: string, paymentId: string): string {
  return ['tenants', tenantId, 'billing', 'receipts', `${paymentId}.pdf`].join('/');
}

// Step 24b (B7, decision 65): draws a paid payment's receipt once and keeps it, then asks for its
// email. The PDF is drawn here, never in the request that was paid: the settle runs inside the
// gateway's return, and a PDF there would slow down the page the person waits on (and fail the
// payment's transaction if the drawing failed).
@Injectable()
export class BillingReceiptFileHandler implements EventHandler<'billing.payment_paid'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly storage: StorageService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();
    const { paymentId } = event.payload;
    // 1) The payment, the workspace and the payer's language, in one short transaction as
    //    omnivo_app, which may read all three (0097 grants it SELECT on the payments)
    const found = await this.withTenant(async (tx) => {
      const [payment] = await tx
        .select()
        .from(subscriptionPayments)
        .where(
          and(eq(subscriptionPayments.tenantId, tenantId), eq(subscriptionPayments.id, paymentId)),
        );
      // A payment is never deleted (0097): a missing row is a broken event, and a retry cannot
      // bring it back
      if (payment === undefined) throw new PermanentJobError(`Payment ${paymentId} is not there`);
      // Drawn already: this is a retry after the key was saved. The email was asked for then
      if (payment.receiptFileKey !== null) return null;
      const [workspace] = await tx
        .select({
          name: tenants.name,
          slug: tenants.slug,
          legalName: tenantSettings.legalName,
          address: tenantSettings.address,
          bin: tenantSettings.bin,
        })
        .from(tenants)
        .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      if (workspace === undefined) throw new PermanentJobError(`Workspace ${tenantId} is gone`);
      // Decision 65: the receipt is in the payer's language (the workspace has none of its own).
      // Finance's bank transfer (24d) has no payer, and an account with no choice reads English
      const [payer] =
        payment.createdBy === null
          ? []
          : await tx
              .select({ language: users.language })
              .from(users)
              .where(eq(users.id, payment.createdBy));
      return { payment, workspace, language: payer?.language ?? 'en' };
    });
    if (found === null) return;

    // 2) Draw and store it, outside any transaction: drawing holds no database lock
    const { payment, workspace, language } = found;
    const model = receiptModelOf({
      payment,
      workspace: {
        name: workspace.legalName ?? workspace.name,
        slug: workspace.slug,
        address: workspace.address,
        bin: workspace.bin,
      },
      seller: OMNIVO_SELLER,
      language,
      minimumCharge: BILLING_MIN_CHARGE,
    });
    // A throw here (the storage is down) runs the job again later, from step 1
    const bytes = await writeDocumentPdf(model, null);
    const key = receiptKeyOf(tenantId, payment.id);
    await this.storage.put(key, bytes, PDF);

    // 3) The key, and the email's event, in one transaction: exactly one email job, however often
    //    this job runs. `receipt_file_key IS NULL`: of two runs at once, only the first saves the
    //    key and asks for the email; the second writes the same object and stops here. The key is
    //    the platform's column (0097: omnivo_app may not change a payment), the outbox the app's
    await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const [saved] = await tx
        .update(subscriptionPayments)
        .set({ receiptFileKey: key, updatedAt: new Date() })
        .where(
          and(
            eq(subscriptionPayments.tenantId, tenantId),
            eq(subscriptionPayments.id, payment.id),
            isNull(subscriptionPayments.receiptFileKey),
          ),
        )
        .returning({ id: subscriptionPayments.id });
      if (saved === undefined) return;
      await asApp(tx, () => emit(tx, 'billing.receipt_email', { paymentId: payment.id }));
    });
  }
}
```

The job runs in three steps, so that no step holds a database lock while it waits for something slow:

1. **Read**, in one short transaction as `omnivo_app`, which may read the payment (0097), the workspace and the users.
   A payment whose `receipt_file_key` is set was drawn already: this run is a retry or a repeated event, and it stops.
   The workspace's legal name is used when it has one, as on its own documents; the slug shows under it, so Omnivo's
   staff can find the workspace from a receipt someone sends them.
2. **Draw and store**, outside any transaction. The storage key is fixed by the payment's id, under the workspace's
   own folder like its documents (`tenants/<tenant>/billing/receipts/<payment>.pdf`). A run that repeats writes the
   same object again, never a second one. The logo is `null`: Omnivo's name is the header.
3. **Save the key and ask for the email**, in one transaction. The key is a column only `omnivo_platform` may change
   (a workspace's own code must never change its payments), so the transaction switches with `asPlatform()`. The
   outbox is the workspace's table, so the event is written with `asApp()`.

**Why `receipt_file_key IS NULL` in the update.** Two runs may overlap (the outbox relay hands an event over twice
after a crash, or the event was repeated by hand). Both draw and store the same object, which is harmless. But only
one of them can change the key from NULL. That one gets a row back and emits the email's event; the other gets no
row and stops. Because the key and the event are saved in one transaction, there is exactly one email job however
many times this job runs. (Saving the key and then emitting in a second transaction could lose the email in a crash
between them; emitting first could send it twice.)

0097 lets `receipt_file_key` change after the payment is paid (it is not in the "paid stays" list), which is what
this update needs. Nothing else of a paid payment may change.

### The email's words

```ts
import type { LanguageCode } from '@omnivo/contracts';

import { emailHtml, emailText } from './layout.js';
import type { MailMessage } from './mail.service.js';

// Step 24b (B7): the receipt of a payment for Omnivo's plan, to the member who paid and to every
// owner of the workspace. Omnivo's own email (our name, no company heading), like the invitation:
// Omnivo is the seller here. The PDF is attached; the button opens the Plan and billing page,
// which needs a sign-in, so a forwarded email gives nobody else a way in.

interface SubscriptionReceiptEmailInput {
  // Everyone who reads this language (one email per language, decision 66)
  to: readonly string[];
  language: LanguageCode;
  // The workspace's name, as its people know it
  workspace: string;
  receiptNo: string;
  // "৳2,499.00", already in the language's digits
  amount: string;
  // The plan's name in this language
  plan: string;
  billingUrl: string;
  file: { name: string; bytes: Uint8Array };
}

interface Copy {
  subject: (receiptNo: string, workspace: string) => string;
  intro: (workspace: string, plan: string, amount: string) => string;
  button: string;
  attached: (file: string) => string;
  why: (workspace: string) => string;
}

// The words here, not in @omnivo/i18n (that package is for the browser, invitation-email.ts).
// satisfies: a text missing in one language does not compile
const COPY = {
  en: {
    subject: (receiptNo, workspace) => `Receipt ${receiptNo} for ${workspace}`,
    intro: (workspace, plan, amount) =>
      `Thank you. We received ${amount} for ${workspace} on the ${plan} plan. The receipt is attached.`,
    button: 'See plan and billing',
    attached: (file) => `Attached: ${file}`,
    why: (workspace) =>
      `You get this email because you paid for ${workspace} or are one of its owners.`,
  },
  bn: {
    subject: (receiptNo, workspace) => `${workspace}-এর রিসিট ${receiptNo}`,
    intro: (workspace, plan, amount) =>
      `ধন্যবাদ। ${plan} plan-এর জন্য ${workspace} থেকে ${amount} পেয়েছি। রিসিট সাথে দেওয়া আছে।`,
    button: 'Plan আর বিল দেখুন',
    attached: (file) => `সাথে দেওয়া আছে: ${file}`,
    why: (workspace) =>
      `আপনি ${workspace}-এর জন্য পেমেন্ট করেছেন বা এর একজন owner, তাই এই ইমেইল পেয়েছেন।`,
  },
} satisfies Record<LanguageCode, Copy>;

export function subscriptionReceiptEmail(input: SubscriptionReceiptEmailInput): MailMessage {
  const copy: Copy = COPY[input.language];
  // The workspace's and the plan's names are typed by people; emailHtml() escapes every text
  const body = {
    language: input.language,
    intro: copy.intro(input.workspace, input.plan, input.amount),
    button: { label: copy.button, href: input.billingUrl },
    footer: [copy.attached(input.file.name), copy.why(input.workspace)],
  };
  return {
    to: input.to,
    subject: copy.subject(input.receiptNo, input.workspace),
    text: emailText(body),
    html: emailHtml(body),
    attachments: [
      {
        filename: input.file.name,
        content: Buffer.from(input.file.bytes),
        contentType: 'application/pdf',
      },
    ],
  };
}
```

Like the invitation and the scheduled report, the words live in the template, in both languages, with `satisfies` so
that a sentence missing in one language does not compile. `@omnivo/i18n` is the browser's package and is not loaded
on the server.

- **Omnivo's own email.** No `heading` (the frame then shows "Omnivo") and no `fromName`: Omnivo is the sender here,
  not the workspace.
- **The button** opens the Plan and billing page. It needs a sign-in, so a forwarded email gives nobody else a way in.
  The receipt itself is the attachment.
- **The footer** says why the person got it: they paid, or they are an owner. Mail providers expect every automatic
  email to say this, and it answers the owner who did not pay and wonders why.
- The workspace's and the plan's names are typed by people. `emailHtml()` escapes every text it is given, so a name
  with HTML in it cannot become a link in the email (the spec below checks it).

```ts
import { describe, expect, it } from 'vitest';

import { subscriptionReceiptEmail } from './subscription-receipt-email.js';

const input = {
  to: ['farhana@rahmantextiles.com', 'karim@rahmantextiles.com'],
  language: 'en',
  workspace: 'Rahman Textiles',
  receiptNo: 'OMN-2026-27-00042',
  amount: '৳3,149.10',
  plan: 'Growth',
  billingUrl: 'https://app.omnivosoft.com/billing',
  file: { name: 'OMN-2026-27-00042.pdf', bytes: new TextEncoder().encode('%PDF-1.3') },
} as const;

describe('subscriptionReceiptEmail', () => {
  it('goes to everyone of one language, with the receipt attached', () => {
    const mail = subscriptionReceiptEmail(input);
    expect(mail).toMatchObject({
      to: ['farhana@rahmantextiles.com', 'karim@rahmantextiles.com'],
      subject: 'Receipt OMN-2026-27-00042 for Rahman Textiles',
    });
    expect(mail.attachments).toEqual([
      {
        filename: 'OMN-2026-27-00042.pdf',
        content: Buffer.from('%PDF-1.3'),
        contentType: 'application/pdf',
      },
    ]);
    // Omnivo's own email: no company's name in front of our address
    expect(mail).not.toHaveProperty('fromName');
    expect(mail.text).toBe(
      'Thank you. We received ৳3,149.10 for Rahman Textiles on the Growth plan. The receipt is attached.\n\n' +
        'See plan and billing: https://app.omnivosoft.com/billing\n\n' +
        'Attached: OMN-2026-27-00042.pdf\n' +
        'You get this email because you paid for Rahman Textiles or are one of its owners.\n',
    );
    expect(mail.html).toContain('href="https://app.omnivosoft.com/billing"');
  });

  it('writes Bangla', () => {
    const mail = subscriptionReceiptEmail({ ...input, language: 'bn', amount: '৳৩,১৪৯.১০' });
    expect(mail.subject).toBe('Rahman Textiles-এর রিসিট OMN-2026-27-00042');
    expect(mail.html).toContain('lang="bn"');
    expect(mail.text).toContain('Rahman Textiles থেকে ৳৩,১৪৯.১০ পেয়েছি');
  });

  it('escapes a workspace name typed with HTML in it', () => {
    const mail = subscriptionReceiptEmail({ ...input, workspace: '<a href="x">Rahman</a>' });
    expect(mail.html).not.toContain('<a href="x">');
    expect(mail.html).toContain('&lt;a href=&quot;x&quot;&gt;Rahman&lt;/a&gt;');
  });
});
```

### Send it to the payer and the owners

```ts
import { Inject, Injectable } from '@nestjs/common';
import { BILLING_APP_PATH, type LanguageCode } from '@omnivo/contracts';
import {
  membershipRoles,
  memberships,
  roles,
  subscriptionPayments,
  tenants,
  users,
} from '@omnivo/db';
import { and, eq, isNull, or } from 'drizzle-orm';

import { type EventHandler, type OutboxEvent, PermanentJobError } from '../common/outbox/outbox.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG, WITH_TENANT } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { subscriptionReceiptEmail } from '../mail/subscription-receipt-email.js';
import { formatAmount } from '../reports/export/format.js';
import { StorageService } from '../storage/storage.service.js';

type Event = OutboxEvent<'billing.receipt_email'>;

// Step 24b (B7): emails a payment's stored receipt to the member who paid and to every owner, on
// the email queue. One email per language (decision 66): each person reads it in their own
// language (English when they never chose), and the PDF is the one stored copy, in the payer's
// language (decision 65). Like every email job, sending is the last step: a crash after the mail
// server took one language's email sends it again on the retry, which is better than never.
@Injectable()
export class BillingReceiptEmailHandler implements EventHandler<'billing.receipt_email'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
    private readonly storage: StorageService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();
    // 1) The payment, the workspace's name and who gets it, in one short transaction
    const job = await this.withTenant(async (tx) => {
      const [payment] = await tx
        .select()
        .from(subscriptionPayments)
        .where(
          and(
            eq(subscriptionPayments.tenantId, tenantId),
            eq(subscriptionPayments.id, event.payload.paymentId),
          ),
        );
      if (payment === undefined) {
        throw new PermanentJobError(`Payment ${event.payload.paymentId} is not there`);
      }
      // The file job asks for this email only after it saved the key, in the same transaction
      if (payment.receiptNo === null || payment.receiptFileKey === null) {
        throw new PermanentJobError(`Payment ${payment.id} has no stored receipt`);
      }
      const [workspace] = await tx
        .select({ name: tenants.name })
        .from(tenants)
        .where(eq(tenants.id, tenantId));
      // The owners, and the payer while still a member: someone who left the workspace since
      // gets nothing of it. Distinct: an owner who paid hears once
      const people = await tx
        .selectDistinct({ email: users.email, language: users.language })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          membershipRoles,
          and(
            eq(membershipRoles.tenantId, memberships.tenantId),
            eq(membershipRoles.membershipId, memberships.id),
            isNull(membershipRoles.deletedAt),
          ),
        )
        .leftJoin(
          roles,
          and(
            eq(roles.tenantId, membershipRoles.tenantId),
            eq(roles.id, membershipRoles.roleId),
            isNull(roles.deletedAt),
          ),
        )
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            isNull(memberships.deletedAt),
            or(
              eq(roles.kind, 'owner'),
              payment.createdBy === null ? undefined : eq(memberships.userId, payment.createdBy),
            ),
          ),
        );
      return {
        receiptNo: payment.receiptNo,
        key: payment.receiptFileKey,
        total: payment.total,
        plan: { en: payment.planNameEn, bn: payment.planNameBn },
        workspace: workspace?.name ?? '',
        people,
      };
    });
    // Every workspace has an owner; one whose last owner left (support's work) has nobody to tell
    if (job.people.length === 0) return;

    // 2) The stored PDF, then one email per language, outside any transaction
    const bytes = await this.storage.get(job.key);
    // The file job stored it before it saved the key: gone means someone deleted it by hand
    if (bytes === null) throw new PermanentJobError(`Receipt ${job.receiptNo} has no file`);
    const byLanguage = new Map<LanguageCode, string[]>();
    for (const person of job.people) {
      const language = person.language ?? 'en';
      byLanguage.set(language, [...(byLanguage.get(language) ?? []), person.email]);
    }
    for (const [language, to] of byLanguage) {
      await this.mail.send(
        subscriptionReceiptEmail({
          to,
          language,
          workspace: job.workspace,
          receiptNo: job.receiptNo,
          amount: `৳${formatAmount(job.total, language)}`,
          plan: language === 'bn' ? (job.plan.bn ?? job.plan.en) : job.plan.en,
          billingUrl: `${this.config.appOrigin}${BILLING_APP_PATH}`,
          file: { name: `${job.receiptNo}.pdf`, bytes },
        }),
      );
    }
  }
}
```

- **Who gets it (B7).** The owners, and the member who paid while still a member. One query does both: every active
  membership of the workspace, its roles joined with a left join, kept when a role is `owner` or the user is the
  payer. `selectDistinct` on the email and the language makes an owner who paid (or an owner with two roles) appear
  once. Someone who left the workspace since gets nothing: their membership is gone, and the receipt is the
  workspace's business. On a payment with no payer (24d's bank transfer), the payer's part of the `or()` is
  `undefined`, which drizzle leaves out, so only the owners are left.
- **No one to tell.** A workspace always has an owner, but support may have removed the last one by hand. Then the job
  ends quietly: the receipt is still stored and downloadable.
- **The file** is read from storage. The file job stored it before it saved the key, so a missing file means someone
  deleted it by hand, and a retry cannot bring it back: `PermanentJobError`.
- **One email per language (decision 66),** each with its own words and the same PDF.
- **Sending is the last step.** If the mail server takes the English email and the job then fails on the Bangla one,
  the retry sends the English one again. Every email job in Omnivo accepts this: a mail server gives no way to ask
  "did this arrive?", and twice is better than never.

There is no `onGiveUp`: when the mail server keeps refusing, the payment still has its stored receipt on the Plan and
billing page, and the job runner logs every failed try with the event's id and the workspace. A way to send it
again (from 24d's console) is left for later.

### The two handlers in the worker

```diff
@@ -2,6 +2,8 @@ import { Injectable } from '@nestjs/common';
 import type { OutboxEventType } from '@omnivo/db';
 
 import { VerificationEmailHandler } from '../auth/verification-email.handler.js';
+import { BillingReceiptEmailHandler } from '../billing/receipt-email.handler.js';
+import { BillingReceiptFileHandler } from '../billing/receipt-file.handler.js';
 import type { EventHandler } from '../common/outbox/outbox.js';
 import { DocumentEmailHandler } from '../documents/email.handler.js';
 import { DocumentFileHandler } from '../documents/file.handler.js';
@@ -60,6 +62,8 @@ export class EventHandlers {
     orderConfirmed: OrderConfirmedHandler,
     paymentPaid: PaymentPaidHandler,
     shipmentBooking: ShipmentBookingHandler,
+    receiptFile: BillingReceiptFileHandler,
+    receiptEmail: BillingReceiptEmailHandler,
   ) {
     this.byType = {
       'workspace.created': welcome,
@@ -85,6 +89,8 @@ export class EventHandlers {
       'storefront.order_confirmed': orderConfirmed,
       'storefront.payment_paid': paymentPaid,
       'storefront.shipment_requested': shipmentBooking,
+      'billing.payment_paid': receiptFile,
+      'billing.receipt_email': receiptEmail,
     };
   }
 
```

```diff
@@ -3,6 +3,8 @@ import { createDb, type Db } from '@omnivo/db';
 import { Redis } from 'ioredis';
 
 import { BillingSweep } from '../billing/billing-sweep.js';
+import { BillingReceiptEmailHandler } from '../billing/receipt-email.handler.js';
+import { BillingReceiptFileHandler } from '../billing/receipt-file.handler.js';
 import { EntitlementService } from '../billing/entitlement.service.js';
 import { FreePlanSweep } from '../billing/free-plan-sweep.js';
 import { createWithTenant } from '../common/tenant/with-tenant.js';
@@ -225,6 +227,10 @@ export class WorkerModule implements OnApplicationShutdown {
         // Step 24b: the billing sweep (B8, decision 52). It reads across every workspace as
         // omnivo_platform (PlatformDb) and writes each one in its own tenant transaction
         BillingSweep,
+        // Step 24b: a paid payment's receipt, drawn and kept (jobs queue), then emailed (email
+        // queue). Both use the storage and the mail service the documents' jobs already have
+        BillingReceiptFileHandler,
+        BillingReceiptEmailHandler,
       ],
     };
   }
```

`HandlerMap` is a mapped type over every event, so the two new events do not compile until each has its handler. The
worker already provides the storage and the mail service (step 16's document jobs use them), so only the two handlers
are added.

### Check part 4

```bash
pnpm turbo build --filter='./packages/*'
pnpm turbo typecheck
pnpm exec eslint apps/api/src/billing apps/api/src/mail apps/api/src/worker apps/api/src/common/outbox packages/db/src/schema/outbox-events.ts
pnpm --filter @omnivo/api test
```

The whole repo type-checks (17 of 17). The API's unit tests pass (318: part 3's 307 and the 11 new ones). 24a's billing
integration and tenant-leak tests and the outbox relay's tests still pass (34) with the two new events. No contract
changed, so `openapi.json` stays as part 3 left it.

While writing this part, a short throwaway test ran the whole path on a real database, a real MinIO and a real
Mailpit, with the real worker: a plan paid through the return path got `OMN-2026-27-00001`; a moment later the
payment's `receipt.download` was a link to a 15 KB PDF in storage; the owner's email arrived with the same PDF
attached, byte for byte; the same `billing.payment_paid` event put in the outbox again sent no second email; and with
the owner's language changed to Bangla (and the key cleared by hand), the receipt was drawn again in Bangla and a
Bangla email went out. Part 5 turns this into the real integration tests.

## Part 5: The API tests

Parts 1 to 4 were checked by type checks, unit tests and two short throwaway tests that ran the whole path once. This
part turns them into the real tests that CI runs on every push. Nothing in the API changes here: only test files.

| File | What it tests |
|---|---|
| `billing/billing-payments.int.spec.ts` | the routes, B1–B8 on the fake gateway, the sweep, 415, who may see what |
| `billing/billing-receipt.int.spec.ts` | the receipt with the real worker, MinIO and Mailpit |
| `billing/billing-payments.tenant-leak.int.spec.ts` | the database's grants, policies and guards for the new tables |
| `config.spec.ts` | the three `BILLING_STORE_*` names: all or none |

### Paying, end to end

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  type BillingCheckout,
  billingCheckoutSchema,
  type BillingQuote,
  billingQuoteSchema,
  compareMoney,
  fakeValId,
  GRACE_DAYS,
  meResponseSchema,
  type PlanEntitlement,
  type PlanSnapshotProduct,
  planSnapshotSchema,
  type Problem,
  problemSchema,
  type SubscriptionPayment,
  subscriptionPaymentPageSchema,
  subscriptionPaymentSchema,
  subtractMoney,
  sumMoney,
  workspacePlanSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { Config } from '../config.js';
import { PAYMENT_GATEWAY, WITH_TENANT } from '../infra/tokens.js';
import type { GatewayAccount, PaymentGateway } from '../payments/gateway.js';
import { PlatformDb } from '../platform/platform-db.js';
import { createTestApp, testConfig } from '../testing/app.js';
import { setPlan } from '../testing/billing.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, logIn, type SignedIn, signUp } from '../testing/http.js';
import { joinWithoutRoles } from '../testing/workspace.js';
import { fiscalYearOf } from './billing-settle.js';
import { BillingSweep } from './billing-sweep.js';
import { EntitlementService } from './entitlement.service.js';

// Step 24b: paying for the plan, against a real database, on the fake gateway (B12): the quote and
// the checkout, SSLCommerz's return and notice, what a paid payment does to the subscription
// (B1–B5), the coupons (B6), the ৳10 minimum and the ৳0 payment (B4), the 5-minute sweep (B8) and
// who may see what. The receipt's PDF and its email need the worker, MinIO and Mailpit, so they
// have their own file (billing-receipt.int.spec.ts).
//
// Each describe has its own workspace, so one workspace's waiting period (B3) never refuses
// another's test. The tests inside a describe run in order and build on each other: read a
// failure from the first one that failed.

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// Omnivo's store as the tests' API has it. The fake gateway answers for any store id but two:
// fake_rejected opens no page, fake_unreachable answers nothing (fake-gateway.ts)
const STORE: GatewayAccount = {
  provider: 'sslcommerz',
  mode: 'sandbox',
  storeId: 'omnivo_test',
  password: 'omnivo-test-password',
};

let pg: TestPostgres;
let redis: TestRedis;
// The API with Omnivo's store, as a server that takes payments
let app: NestFastifyApplication;
let paying: Config;
// The superuser: makes the plans, the coupons and the old states, and reads what no route shows
let sql: postgres.Sql;
let sweep: BillingSweep;
// One workspace per describe: Rahman (the routes, B1), Karim (the changes, B2–B5), Sylhet (the
// coupons and the minimum), Padma (৳0 and the coupon on a year), Meghna (what goes wrong)
let rahman: SignedIn;
let karim: SignedIn;
let sylhet: SignedIn;
let padma: SignedIn;
let meghna: SignedIn;
// A member of Rahman's workspace with no role
let viewer: SignedIn;

// ---------------------------------------------------------------------------------------------
// The plans for sale: one release, made the way the console publishes it (a row per product and
// price, and a snapshot that names their ids). Checked with the contract's own schema first, so a
// change to the snapshot's shape breaks this file at once and not in the API's safeParse

async function product(
  code: string,
  type: PlanSnapshotProduct['type'],
  prices: Partial<Record<'month' | 'year', string>>,
  entitlements: PlanEntitlement[],
  { nameBn = null, contactSales = false }: { nameBn?: string | null; contactSales?: boolean } = {},
): Promise<PlanSnapshotProduct> {
  const name = code.charAt(0).toUpperCase() + code.slice(1).replace('_', ' ');
  const [made] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, name_bn, audience_en, sort_order)
    VALUES (gen_random_uuid(), ${code}, ${type}, ${name}, ${nameBn}, 'For a growing firm',
            (SELECT coalesce(max(sort_order), 0) + 1 FROM plan_products))
    RETURNING id`;
  if (!made) throw new Error(`no product ${code}`);
  const rows: PlanSnapshotProduct['prices'] = [];
  for (const interval of ['month', 'year'] as const) {
    const amount = prices[interval];
    if (amount === undefined) continue;
    const [price] = await sql<{ id: string }[]>`
      INSERT INTO plan_prices (id, product_id, interval, amount)
      VALUES (gen_random_uuid(), ${made.id}, ${interval}, ${amount})
      RETURNING id`;
    if (!price) throw new Error(`no ${interval} price for ${code}`);
    rows.push({ id: price.id, interval, currency: 'BDT', amount: `${amount}.0000` });
  }
  return {
    id: made.id,
    code,
    type,
    name: { en: name, bn: nameBn },
    audience: { en: 'For a growing firm', bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales,
    prices: rows,
    entitlements,
  };
}

async function publishPlans(): Promise<void> {
  const products = [
    await product('free', 'plan', { month: '0' }, [{ key: 'limit.users', limit: 2 }]),
    await product('starter', 'plan', { month: '1000', year: '10000' }, [
      { key: 'limit.users', limit: 3 },
    ]),
    await product(
      'growth',
      'plan',
      { month: '2500', year: '25000' },
      [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 5 },
      ],
      { nameBn: 'গ্রোথ' },
    ),
    await product('enterprise', 'plan', { month: '9000' }, [], { contactSales: true }),
    await product('extra_users', 'addon', { month: '300', year: '3000' }, [
      { key: 'limit.users', limit: 5 },
    ]),
  ];
  const snapshot = planSnapshotSchema.parse({ format: 1, products });
  await sql`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, ${sql.json(snapshot)})`;
}

// The coupons the console will make (24d), written as the superuser
async function coupon(
  code: string,
  fields: {
    kind: 'percent' | 'amount';
    value: string;
    duration: 'first_payment' | 'first_months';
    months?: number;
    planCodes?: string[];
    maxUses?: number;
    uses?: number;
    startsAt?: Date;
  },
): Promise<void> {
  await sql`
    INSERT INTO plan_coupons (id, code, kind, value, duration, months, plan_codes, max_uses, uses,
                              starts_at)
    VALUES (gen_random_uuid(), ${code}, ${fields.kind}, ${fields.value}, ${fields.duration},
            ${fields.months ?? null}, ${fields.planCodes ?? []}, ${fields.maxUses ?? null},
            ${fields.uses ?? 0}, ${fields.startsAt ?? null})`;
}

// ---------------------------------------------------------------------------------------------
// The routes, as the Plan and billing page (24c) will call them

function send(
  as: SignedIn,
  method: 'GET' | 'POST',
  url: string,
  payload?: object,
  on: NestFastifyApplication = app,
) {
  return on.inject({
    method,
    url,
    headers: bearer(as.accessToken),
    ...(payload && { payload }),
  });
}

// The status, then the problem body, so a failing test prints what the API said
async function refused(response: ReturnType<typeof send>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

interface Choice {
  planCode: string;
  interval: 'month' | 'year';
  addons?: { code: string; quantity: number }[];
  couponCode?: string | null;
}

async function quoteOf(as: SignedIn, choice: Choice): Promise<BillingQuote> {
  const res = await send(as, 'POST', '/billing/quote', choice);
  expect(res.statusCode, res.body).toBe(200);
  return billingQuoteSchema.parse(res.json());
}

// The quote, then the checkout with the total it showed. An upgrade's credit and an add-on's
// share of the days left are worked out to the paisa from the clock, so between the two requests
// the total may move by a paisa (decision 46): the API then answers billing_quote_changed, and the
// page asks again, as this does once
async function checkoutOf(
  as: SignedIn,
  choice: Choice,
  on: NestFastifyApplication = app,
): Promise<{ quote: BillingQuote; checkout: BillingCheckout }> {
  for (let attempt = 1; ; attempt += 1) {
    const quote = await quoteOf(as, choice);
    const res = await send(as, 'POST', '/billing/checkout', { ...choice, total: quote.total }, on);
    if (attempt === 1 && res.statusCode === 409) {
      if (problemSchema.parse(res.json()).code === 'billing_quote_changed') continue;
    }
    expect(res.statusCode, res.body).toBe(201);
    return { quote, checkout: billingCheckoutSchema.parse(res.json()) };
  }
}

// Our tran_id, as the fake gateway's page gets it in its address
function tranOf(checkout: BillingCheckout): string {
  if (checkout.url === null) throw new Error('the checkout opened no page');
  const tranId = new URL(checkout.url).searchParams.get('tranId');
  if (tranId === null) throw new Error(`no tranId in ${checkout.url}`);
  return tranId;
}

// What SSLCommerz's page (or its server) posts back: a form, with its own field names
function gatewayPost(path: 'return' | 'notice', fields: Record<string, string>) {
  return app.inject({
    method: 'POST',
    url: `/public/v1/billing/sslcommerz/${path}`,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams(fields).toString(),
  });
}

// The person comes back from the fake page: paid (for the amount given, the try's total unless
// said otherwise), failed or cancelled. The answer is always 303 to the Plan and billing page
async function comeBack(
  checkout: BillingCheckout,
  outcome: 'paid' | 'failed' | 'cancelled' = 'paid',
  amount: string = checkout.payment.total,
): Promise<string> {
  const tranId = tranOf(checkout);
  const valId =
    outcome === 'paid' ? fakeValId(tranId, { outcome, amount }) : fakeValId(tranId, { outcome });
  const res = await gatewayPost('return', { tran_id: tranId, val_id: valId });
  expect(res.statusCode, res.body).toBe(303);
  const location = res.headers.location;
  if (typeof location !== 'string') throw new Error('no Location');
  return location;
}

async function paymentOf(as: SignedIn, id: string): Promise<SubscriptionPayment> {
  const res = await send(as, 'GET', `/billing/payments/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return subscriptionPaymentSchema.parse(res.json());
}

async function planOf(as: SignedIn) {
  const res = await send(as, 'GET', '/billing/plan');
  expect(res.statusCode, res.body).toBe(200);
  return workspacePlanSchema.parse(res.json());
}

async function tenantOf(as: SignedIn): Promise<string> {
  const res = await send(as, 'GET', '/auth/me');
  return meResponseSchema.parse(res.json()).tenant.id;
}

// The subscription and its add-ons as the database has them
async function subscriptionOf(as: SignedIn) {
  const tenantId = await tenantOf(as);
  const [row] = await sql<
    {
      period_kind: string;
      plan_code: string | null;
      interval: string | null;
      plan_rank: string | null;
      period_started_at: Date;
      access_ends_at: Date | null;
      grace_ends_at: Date | null;
      next_payment_id: string | null;
      entitlements: PlanEntitlement[];
    }[]
  >`SELECT * FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`;
  if (!row) throw new Error(`no subscription for ${tenantId}`);
  const items = await sql<{ code: string; quantity: number }[]>`
    SELECT code, quantity FROM tenant_subscription_items WHERE tenant_id = ${tenantId}
    ORDER BY code`;
  return { ...row, items: [...items] };
}

// The receipt number the n-th paid payment of this file gets (B7): one series for every
// workspace, per fiscal year, with no gap
function receiptNo(n: number): string {
  return `OMN-${fiscalYearOf(new Date())}-${String(n).padStart(5, '0')}`;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  const config = testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url });
  paying = { ...config, payments: { ...config.payments, billingStore: STORE } };
  app = await createTestApp(paying);
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });
  // The worker's job, made with the API's own classes and the paying config: the same ones the
  // worker provides (worker.module.ts), without starting a worker. Each test passes its own clock
  sweep = new BillingSweep(
    app.get(PlatformDb),
    app.get<WithTenant>(WITH_TENANT),
    paying.payments,
    app.get<PaymentGateway>(PAYMENT_GATEWAY),
    app.get(EntitlementService),
  );
  await publishPlans();

  const join = (companyName: string, workspaceSlug: string, fullName: string, email: string) =>
    signUp(app, { companyName, workspaceSlug, fullName, email, password: 'Gazipur-knit-2026' });
  [rahman, karim, sylhet, padma, meghna] = await Promise.all([
    join('Rahman Garments Ltd.', 'rahman-garments', 'Farhana Rahman', 'farhana@rahmangarments.com'),
    join('Karim Pharma', 'karim-pharma', 'Abdul Karim', 'karim@karimpharma.com.bd'),
    join('Sylhet Tea Traders', 'sylhet-tea', 'Ruma Begum', 'ruma@sylhettea.com.bd'),
    join('Padma Distribution', 'padma-distribution', 'Tanvir Hasan', 'tanvir@padmadist.com.bd'),
    join('Meghna Foods', 'meghna-foods', 'Shirin Akter', 'shirin@meghnafoods.com.bd'),
  ]);
  // Karim also works in Rahman's workspace, with no role there
  await joinWithoutRoles(pg.superuserUrl, {
    email: 'karim@karimpharma.com.bd',
    workspace: 'rahman-garments',
  });
  viewer = await logIn(app, {
    email: 'karim@karimpharma.com.bd',
    password: 'Gazipur-knit-2026',
    workspace: 'rahman-garments',
    keepSignedIn: false,
  });
}, 240_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('the routes', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };

  it('lets only core.billing.manage price or list, and answers 401 with no token', async () => {
    // Karim has no role in Rahman's workspace: the plan may be read, never paid for
    expect((await refused(send(viewer, 'POST', '/billing/quote', growth), 403)).code).toBe(
      'permission_missing',
    );
    expect((await refused(send(viewer, 'GET', '/billing/payments'), 403)).code).toBe(
      'permission_missing',
    );
    expect((await send(viewer, 'GET', '/billing/plan')).statusCode).toBe(200);
    const anonymous = await app.inject({ method: 'POST', url: '/billing/quote', payload: growth });
    expect(anonymous.statusCode).toBe(401);
  });

  it('refuses a form on a JSON route and JSON on the gateway’s form routes (415)', async () => {
    // A page on another site can post a form to any address without asking first (no CORS
    // preflight). Before 24b the API read the form's fields as if they were the JSON body
    const form = await app.inject({
      method: 'POST',
      url: '/billing/quote',
      headers: {
        ...bearer(rahman.accessToken),
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: 'planCode=growth&interval=month',
    });
    expect(form.statusCode, form.body).toBe(415);
    expect(problemSchema.parse(form.json()).code).toBe('unsupported_media_type');
    const json = await app.inject({
      method: 'POST',
      url: '/public/v1/billing/sslcommerz/notice',
      payload: { tran_id: 'AAAAAAAAAAAAAAAAAAAA' },
    });
    expect(json.statusCode, json.body).toBe(415);
    // A charset after the type is still a form
    const withCharset = await app.inject({
      method: 'POST',
      url: '/public/v1/billing/sslcommerz/notice',
      headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      payload: 'tran_id=AAAAAAAAAAAAAAAAAAAA',
    });
    expect(withCharset.statusCode, withCharset.body).toBe(200);
  });

  it('refuses what can’t be bought, each by its own code', async () => {
    const cases: [choice: Choice, status: number, code: string][] = [
      [{ planCode: 'platinum', interval: 'month' }, 422, 'billing_plan_unavailable'],
      // "Contact sales" has a price on the website and none to pay online
      [{ planCode: 'enterprise', interval: 'month' }, 422, 'billing_plan_unavailable'],
      // The Free plan has no yearly price
      [{ planCode: 'free', interval: 'year' }, 422, 'billing_plan_unavailable'],
      // An add-on is not a plan, and a plan is not an add-on
      [{ planCode: 'extra_users', interval: 'month' }, 422, 'billing_plan_unavailable'],
      [
        { planCode: 'growth', interval: 'month', addons: [{ code: 'starter', quantity: 1 }] },
        422,
        'billing_plan_unavailable',
      ],
      // Decision 42: the Free plan never ends, so an add-on on it would have no end either
      [
        { planCode: 'free', interval: 'month', addons: [{ code: 'extra_users', quantity: 1 }] },
        422,
        'billing_addons_free_plan',
      ],
    ];
    for (const [choice, status, code] of cases) {
      const problem = await refused(send(rahman, 'POST', '/billing/quote', choice), status);
      expect(problem.code, JSON.stringify(choice)).toBe(code);
    }
    // The same add-on twice is the form's error, on the field
    const twice = await refused(
      send(rahman, 'POST', '/billing/quote', {
        ...growth,
        addons: [
          { code: 'extra_users', quantity: 1 },
          { code: 'extra_users', quantity: 2 },
        ],
      }),
      400,
    );
    expect(twice.fieldErrors?.addons).toEqual(['billing_addon_twice']);
  });

  it('answers 503 on a server without Omnivo’s store, and still sends the browser home', async () => {
    const off = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
    try {
      for (const [method, url, payload] of [
        ['POST', '/billing/quote', growth],
        ['POST', '/billing/checkout', { ...growth, total: '2500' }],
      ] as const) {
        const problem = await refused(send(rahman, method, url, payload, off), 503);
        expect(problem.code).toBe('billing_payments_off');
      }
      // The list still answers: the payments made before the store went away are the workspace's
      expect((await send(rahman, 'GET', '/billing/payments', undefined, off)).statusCode).toBe(200);
      const back = await off.inject({
        method: 'POST',
        url: '/public/v1/billing/sslcommerz/return',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: 'tran_id=AAAAAAAAAAAAAAAAAAAA',
      });
      expect(back.statusCode).toBe(303);
      expect(back.headers.location).toBe('http://localhost:5173/billing');
    } finally {
      await off.close();
    }
  });

  it('ends a try whose page did not open, so the next one may start at once', async () => {
    // SSLCommerz refused Omnivo's store: no page, status not_opened, and no lock on anything
    const rejecting = await createTestApp({
      ...paying,
      payments: { ...paying.payments, billingStore: { ...STORE, storeId: 'fake_rejected' } },
    });
    try {
      const { checkout } = await checkoutOf(rahman, growth, rejecting);
      expect(checkout.url).toBeNull();
      expect(checkout.payment).toMatchObject({ status: 'not_opened', receipt: null });
    } finally {
      await rejecting.close();
    }
  });

  it('refuses a total that is not the quote’s (decision 46)', async () => {
    const problem = await refused(
      send(rahman, 'POST', '/billing/checkout', { ...growth, total: '1.00' }),
      409,
    );
    expect(problem.code).toBe('billing_quote_changed');
  });
});

describe('paying during the trial (B1, B3)', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };
  let trialEnds: Date;
  let paymentId: string;

  it('quotes a plan that starts when the trial ends', async () => {
    trialEnds = (await subscriptionOf(rahman)).access_ends_at ?? new Date(0);
    const quote = await quoteOf(rahman, growth);
    expect(quote).toMatchObject({
      release: 1,
      kind: 'start',
      startsAt: trialEnds.toISOString(),
      subtotal: '2500.0000',
      coupon: null,
      couponProblem: null,
      credit: '0',
      total: '2500.0000',
      minimumCharge: false,
    });
    expect(quote.lines).toEqual([
      {
        code: 'growth',
        type: 'plan',
        name: { en: 'Growth', bn: 'গ্রোথ' },
        interval: 'month',
        quantity: 1,
        unitPrice: '2500.0000',
        amount: '2500.0000',
        prorated: false,
      },
    ]);
    // One calendar month after the trial's last moment, in UTC (decision 43)
    const ends = new Date(trialEnds);
    ends.setUTCMonth(ends.getUTCMonth() + 1);
    expect(quote.endsAt).toBe(ends.toISOString());
  });

  it('opens the gateway’s page for a started try', async () => {
    const { checkout } = await checkoutOf(rahman, growth);
    paymentId = checkout.payment.id;
    expect(checkout.payment).toMatchObject({
      status: 'started',
      kind: 'start',
      method: 'sslcommerz',
      plan: { code: 'growth', name: { en: 'Growth', bn: 'গ্রোথ' } },
      total: '2500.0000',
      paidAt: null,
      appliedAt: null,
      receipt: null,
      createdBy: { name: 'Farhana Rahman' },
    });
    // The fake gateway's page is the app's (B10), with the try and its amount
    const page = new URL(checkout.url ?? '');
    expect(`${page.origin}${page.pathname}`).toBe('http://localhost:5173/billing/test-payment');
    expect(page.searchParams.get('amount')).toBe('2500.0000');
    expect(tranOf(checkout)).toMatch(/^[A-Z0-9]{20}$/);
  });

  it('records the money from the return, and keeps the trial until its day (B1, decision 52)', async () => {
    const [row] = await sql<{ tran_id: string }[]>`
      SELECT tran_id FROM subscription_payments WHERE id = ${paymentId}`;
    const checkout: BillingCheckout = {
      payment: await paymentOf(rahman, paymentId),
      url: `http://localhost:5173/billing/test-payment?tranId=${row?.tran_id ?? ''}`,
    };
    expect(await comeBack(checkout)).toBe(`http://localhost:5173/billing?payment=${paymentId}`);

    const paid = await paymentOf(rahman, paymentId);
    expect(paid).toMatchObject({
      status: 'paid',
      paidWith: 'BKASH-BKash',
      // The days wait for the trial's: not applied yet
      appliedAt: null,
      startsAt: trialEnds.toISOString(),
      // The first paid payment of this file. No PDF yet: no worker runs here
      receipt: { number: receiptNo(1), download: null },
    });
    expect(paid.paidAt).not.toBeNull();

    const subscription = await subscriptionOf(rahman);
    // Still the trial, everything on, until its day; the paid days already count (decision 52),
    // so no hourly job shows grace in between
    expect(subscription).toMatchObject({
      period_kind: 'trial',
      plan_code: null,
      next_payment_id: paymentId,
      access_ends_at: new Date(paid.endsAt),
      grace_ends_at: new Date(new Date(paid.endsAt).getTime() + GRACE_DAYS * DAY_MS),
    });
    expect(await planOf(rahman)).toMatchObject({ status: 'trialing', periodKind: 'trial' });
  });

  it('records nothing twice when the notice comes after the return', async () => {
    const [row] = await sql<{ tran_id: string }[]>`
      SELECT tran_id FROM subscription_payments WHERE id = ${paymentId}`;
    const tranId = row?.tran_id ?? '';
    const notice = await gatewayPost('notice', {
      tran_id: tranId,
      val_id: fakeValId(tranId, { outcome: 'paid', amount: '2500.0000' }),
    });
    expect(notice.statusCode, notice.body).toBe(200);
    expect(notice.json()).toEqual({ received: true });
    // A late "failed" after the money changes nothing either: paid is final
    await gatewayPost('notice', {
      tran_id: tranId,
      val_id: fakeValId(tranId, { outcome: 'failed' }),
    });

    expect((await paymentOf(rahman, paymentId)).status).toBe('paid');
    const [counter] = await sql<{ last_number: number }[]>`
      SELECT last_number FROM subscription_receipt_counters`;
    expect(counter?.last_number).toBe(1);
    // One receipt event and one audit row for the money, each in the workspace's own tables
    const events = await sql`
      SELECT 1 FROM outbox_events WHERE type = 'billing.payment_paid'
        AND payload->>'paymentId' = ${paymentId}`;
    expect(events).toHaveLength(1);
    const audits = await sql<{ action: string }[]>`
      SELECT action FROM audit_logs WHERE entity_id = ${paymentId} ORDER BY created_at`;
    expect(audits.map((audit) => audit.action)).toEqual([
      'subscription_payment.started',
      'subscription_payment.paid',
    ]);
  });

  it('refuses a second paid period while one waits (B3)', async () => {
    for (const choice of [growth, { planCode: 'starter', interval: 'year' } as const]) {
      const problem = await refused(send(rahman, 'POST', '/billing/quote', choice), 409);
      expect(problem.code).toBe('billing_period_ahead');
    }
  });

  it('starts the waiting plan on its day (the sweep)', async () => {
    // Nothing is due before the day
    await sweep.run(new Date(trialEnds.getTime() - MINUTE_MS));
    expect((await subscriptionOf(rahman)).period_kind).toBe('trial');

    const day = new Date(trialEnds.getTime() + MINUTE_MS);
    expect((await sweep.run(day)).started).toBeGreaterThanOrEqual(1);
    const paid = await paymentOf(rahman, paymentId);
    expect(paid.appliedAt).toBe(day.toISOString());
    expect(await subscriptionOf(rahman)).toMatchObject({
      period_kind: 'paid',
      plan_code: 'growth',
      interval: 'month',
      plan_rank: '2500.0000',
      period_started_at: trialEnds,
      access_ends_at: new Date(paid.endsAt),
      next_payment_id: null,
      entitlements: [
        { key: 'feature.pos', limit: null },
        { key: 'limit.users', limit: 5 },
      ],
    });
    // The cached plan was cleared after the commit: the guard reads Growth at once
    expect(await planOf(rahman)).toMatchObject({
      periodKind: 'paid',
      plan: { code: 'growth' },
      entitlements: { features: ['feature.pos'], limits: { 'limit.users': 5 } },
    });
    // Started once: the next run finds nothing of Rahman's to start
    await sweep.run(new Date(day.getTime() + MINUTE_MS));
    expect((await paymentOf(rahman, paymentId)).appliedAt).toBe(day.toISOString());
  });
});

describe('changing a paid plan (B2, B5)', () => {
  const month: Choice = { planCode: 'growth', interval: 'month', addons: [] };
  const withUsers = (quantity: number, interval: 'month' | 'year' = 'month'): Choice => ({
    planCode: 'growth',
    interval,
    addons: [{ code: 'extra_users', quantity }],
  });
  const ids: string[] = [];
  let addonsTotal: string;

  it('starts a plan bought after the trial ended at once', async () => {
    await setPlan(app, sql, await tenantOf(karim), { kind: 'trial', endsInDays: -1 });
    expect((await planOf(karim)).status).toBe('past_due');
    const before = Date.now();
    const { checkout } = await checkoutOf(karim, month);
    ids.push(checkout.payment.id);
    expect(checkout.payment.kind).toBe('start');
    await comeBack(checkout);

    const paid = await paymentOf(karim, checkout.payment.id);
    expect(paid.status).toBe('paid');
    // Nothing to wait for: its days started when the money came
    expect(paid.appliedAt).not.toBeNull();
    expect(Date.parse(paid.startsAt)).toBeGreaterThanOrEqual(before);
    expect(await subscriptionOf(karim)).toMatchObject({
      period_kind: 'paid',
      plan_code: 'growth',
      access_ends_at: new Date(paid.endsAt),
      next_payment_id: null,
      items: [],
    });
    expect((await planOf(karim)).status).toBe('active');
  });

  it('sells more add-ons for the days left, ending with the plan’s (B5)', async () => {
    const { accessEnds } = { accessEnds: (await subscriptionOf(karim)).access_ends_at };
    const { quote, checkout } = await checkoutOf(karim, withUsers(2));
    expect(quote.kind).toBe('addons');
    expect(quote.endsAt).toBe(accessEnds?.toISOString());
    // Only the add-on is on the bill, for its share of the days left: a hair under 2 × ৳300
    expect(quote.lines).toHaveLength(1);
    expect(quote.lines[0]).toMatchObject({ code: 'extra_users', quantity: 2, prorated: true });
    const amount = quote.lines[0]?.amount ?? '0';
    expect(compareMoney(amount, '600')).toBeLessThanOrEqual(0);
    expect(compareMoney(amount, '599')).toBeGreaterThan(0);
    expect(quote.total).toBe(quote.subtotal);
    await comeBack(checkout);
    ids.push(checkout.payment.id);
    addonsTotal = checkout.payment.total;

    expect((await subscriptionOf(karim)).items).toEqual([{ code: 'extra_users', quantity: 2 }]);
    // The plan's 5 users and 5 more for each add-on
    expect((await planOf(karim)).entitlements.limits['limit.users']).toBe(15);
  });

  it('takes no coupon on add-ons, and says why', async () => {
    await coupon('WELCOME500', { kind: 'amount', value: '500', duration: 'first_payment' });
    const quote = await quoteOf(karim, { ...withUsers(3), couponCode: 'WELCOME500' });
    expect(quote).toMatchObject({
      kind: 'addons',
      coupon: null,
      couponProblem: 'billing_coupon_not_for_addons',
    });
    // Paying with the coupon still typed is the coupon box's error (the person removes it)
    const problem = await refused(
      send(karim, 'POST', '/billing/checkout', {
        ...withUsers(3),
        couponCode: 'WELCOME500',
        total: quote.total,
      }),
      422,
    );
    expect(problem).toMatchObject({
      code: 'billing_coupon_not_for_addons',
      fieldErrors: { couponCode: ['billing_coupon_not_for_addons'] },
    });
  });

  it('puts a renewal, fewer add-ons and a smaller plan after the paid days (B2, B5)', async () => {
    const end = (await subscriptionOf(karim)).access_ends_at?.toISOString();
    const cases: [choice: Choice, kind: string, subtotal: string][] = [
      // The same again: the next month of everything, nothing prorated
      [withUsers(2), 'renew', '3100.0000'],
      // Fewer add-ons take effect when the paid days end
      [withUsers(1), 'downgrade', '2800.0000'],
      [month, 'downgrade', '2500.0000'],
      // A plan that costs less a month
      [{ planCode: 'starter', interval: 'month' }, 'downgrade', '1000.0000'],
    ];
    for (const [choice, kind, subtotal] of cases) {
      const quote = await quoteOf(karim, choice);
      expect(quote, JSON.stringify(choice)).toMatchObject({
        kind,
        startsAt: end,
        subtotal,
        credit: '0',
      });
      expect(quote.lines.every((line) => !line.prorated)).toBe(true);
    }
  });

  it('upgrades from a month to a year now, with the unused days as credit (B2)', async () => {
    const { quote, checkout } = await checkoutOf(karim, withUsers(2, 'year'));
    expect(quote).toMatchObject({ kind: 'upgrade', subtotal: '31000.0000' });
    // The month's plan and the add-ons were bought minutes ago: almost all of both comes back,
    // cut down to the paisa, never more than what was paid
    const paidForPeriod = sumMoney(['2500', addonsTotal]);
    expect(compareMoney(quote.credit, paidForPeriod)).toBeLessThanOrEqual(0);
    expect(compareMoney(quote.credit, subtractMoney(paidForPeriod, '1'))).toBeGreaterThan(0);
    expect(quote.total).toBe(subtractMoney(quote.subtotal, quote.credit));
    await comeBack(checkout);
    ids.push(checkout.payment.id);

    const paid = await paymentOf(karim, checkout.payment.id);
    expect(paid).toMatchObject({ status: 'paid', kind: 'upgrade', credit: quote.credit });
    expect(paid.appliedAt).not.toBeNull();
    expect(await subscriptionOf(karim)).toMatchObject({
      interval: 'year',
      // The plan's monthly price (monthlyRankOf), the same for its year: so B2 tells a year
      // from a month by the interval, not by the price
      plan_rank: '2500.0000',
      period_started_at: new Date(paid.startsAt),
      access_ends_at: new Date(paid.endsAt),
      // Replaced by the year's add-ons, not added to
      items: [{ code: 'extra_users', quantity: 2 }],
    });
  });

  it('treats a year back to a month as a downgrade, and lists the payments newest first', async () => {
    expect((await quoteOf(karim, withUsers(2))).kind).toBe('downgrade');

    const first = subscriptionPaymentPageSchema.parse(
      (await send(karim, 'GET', '/billing/payments?limit=2')).json(),
    );
    expect(first.items.map((payment) => payment.id)).toEqual([ids[2], ids[1]]);
    expect(first.nextCursor).not.toBeNull();
    const rest = subscriptionPaymentPageSchema.parse(
      (
        await send(
          karim,
          'GET',
          `/billing/payments?limit=2&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
        )
      ).json(),
    );
    expect(rest.items.map((payment) => payment.id)).toEqual([ids[0]]);
    expect(rest.nextCursor).toBeNull();
  });

  it('pays ৳0 for the Free plan at once, and moves to it when the paid days end', async () => {
    const before = await subscriptionOf(karim);
    const { quote, checkout } = await checkoutOf(karim, { planCode: 'free', interval: 'month' });
    expect(quote).toMatchObject({ kind: 'downgrade', total: '0.0000', minimumCharge: false });
    // Nothing to pay: no page, paid at once with no gateway, and a receipt all the same (B4, B7)
    expect(checkout.url).toBeNull();
    expect(checkout.payment).toMatchObject({ status: 'paid', method: 'none', appliedAt: null });
    expect(checkout.payment.receipt?.number).toMatch(/^OMN-\d{4}-\d{2}-\d{5}$/);
    // It waits, and moves no date: a Free plan has no end to run on to (decision 52)
    expect(await subscriptionOf(karim)).toMatchObject({
      next_payment_id: checkout.payment.id,
      access_ends_at: before.access_ends_at,
      grace_ends_at: before.grace_ends_at,
    });

    const day = new Date((before.access_ends_at?.getTime() ?? 0) + MINUTE_MS);
    await sweep.run(day);
    expect(await subscriptionOf(karim)).toMatchObject({
      period_kind: 'free',
      plan_code: 'free',
      interval: null,
      plan_rank: null,
      access_ends_at: null,
      grace_ends_at: null,
      next_payment_id: null,
      entitlements: [{ key: 'limit.users', limit: 2 }],
      // The Free plan takes no add-ons: the year's are gone
      items: [],
    });
    expect(await planOf(karim)).toMatchObject({ status: 'active', periodKind: 'free' });
    // Choosing the Free plan again buys nothing
    const again = await refused(
      send(karim, 'POST', '/billing/quote', { planCode: 'free', interval: 'month' }),
      409,
    );
    expect(again.code).toBe('billing_nothing_to_buy');
  });
});

describe('coupons and the ৳10 minimum (B4, B6)', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };

  beforeAll(async () => {
    // Read only: the trial ended 10 days ago, past the 7 grace days
    await setPlan(app, sql, await tenantOf(sylhet), { kind: 'trial', endsInDays: -10 });
    await coupon('ALMOST', {
      kind: 'amount',
      value: '2495',
      duration: 'first_payment',
      planCodes: ['growth'],
    });
    await coupon('LATER', {
      kind: 'percent',
      value: '20',
      duration: 'first_payment',
      startsAt: new Date(Date.now() + DAY_MS),
    });
    await coupon('ONCE', {
      kind: 'percent',
      value: '20',
      duration: 'first_payment',
      maxUses: 1,
      uses: 1,
    });
  });

  it('says why a coupon is not taken, and prices without it', async () => {
    const cases: [code: string, choice: Choice, problem: string][] = [
      ['NOPE', growth, 'billing_coupon_unknown'],
      ['LATER', growth, 'billing_coupon_not_active'],
      ['ONCE', growth, 'billing_coupon_used_up'],
      ['ALMOST', { planCode: 'starter', interval: 'month' }, 'billing_coupon_not_for_plan'],
    ];
    for (const [code, choice, problem] of cases) {
      const quote = await quoteOf(sylhet, { ...choice, couponCode: code });
      expect(quote, code).toMatchObject({ coupon: null, couponProblem: problem });
      expect(quote.total, code).toBe(quote.subtotal);
    }
    // Typed in lower case, read in upper case, like a shop's coupon
    expect((await quoteOf(sylhet, { ...growth, couponCode: 'almost' })).coupon?.code).toBe(
      'ALMOST',
    );
  });

  it('raises ৳5 left to pay to ৳10, the gateway’s least (B4), even in read only', async () => {
    expect((await planOf(sylhet)).status).toBe('read_only');
    const { quote, checkout } = await checkoutOf(sylhet, { ...growth, couponCode: 'ALMOST' });
    expect(quote).toMatchObject({
      coupon: { code: 'ALMOST', discount: '2495.0000' },
      couponProblem: null,
      total: '10.0000',
      minimumCharge: true,
    });
    expect(new URL(checkout.url ?? '').searchParams.get('amount')).toBe('10.0000');
    // The gateway must say ৳10 came, not the ৳5 the coupon left
    await comeBack(checkout, 'paid', '5.0000');
    expect((await paymentOf(sylhet, checkout.payment.id)).status).toBe('started');
    await comeBack(checkout, 'paid', '10.0000');
    const paid = await paymentOf(sylhet, checkout.payment.id);
    expect(paid).toMatchObject({
      status: 'paid',
      discount: '2495.0000',
      couponCode: 'ALMOST',
      total: '10.0000',
    });
    // Paying opened the workspace again
    expect((await planOf(sylhet)).status).toBe('active');
    // The use is counted when the money came, not at the checkout
    const [row] = await sql<
      { uses: number }[]
    >`SELECT uses FROM plan_coupons WHERE code = 'ALMOST'`;
    expect(row?.uses).toBe(1);
  });

  it('takes a first-payment coupon once per workspace', async () => {
    const quote = await quoteOf(sylhet, { ...growth, couponCode: 'ALMOST' });
    expect(quote).toMatchObject({ kind: 'renew', couponProblem: 'billing_coupon_used_before' });
  });
});

describe('a ৳0 payment and a coupon over a year (B4, B6)', () => {
  beforeAll(async () => {
    await setPlan(app, sql, await tenantOf(padma), { kind: 'trial', endsInDays: -1 });
    await coupon('LAUNCH50', {
      kind: 'percent',
      value: '50',
      duration: 'first_months',
      months: 3,
      planCodes: ['growth'],
    });
    await coupon('FREEMONTH', { kind: 'percent', value: '100', duration: 'first_payment' });
  });

  it('gives a year 3/12 of a 3-month coupon (B6)', async () => {
    const quote = await quoteOf(padma, {
      planCode: 'growth',
      interval: 'year',
      couponCode: 'LAUNCH50',
    });
    // Half of ৳25,000 is ৳12,500, and a quarter of it for the 3 months the coupon covers
    expect(quote).toMatchObject({
      coupon: { code: 'LAUNCH50', discount: '3125.0000' },
      total: '21875.0000',
    });
  });

  it('pays a payment a coupon covered at once, with no gateway', async () => {
    const { quote, checkout } = await checkoutOf(padma, {
      planCode: 'growth',
      interval: 'month',
      couponCode: 'FREEMONTH',
    });
    expect(quote).toMatchObject({ total: '0.0000', minimumCharge: false });
    expect(checkout.url).toBeNull();
    expect(checkout.payment).toMatchObject({
      status: 'paid',
      method: 'none',
      couponCode: 'FREEMONTH',
    });
    expect(checkout.payment.appliedAt).not.toBeNull();
    expect(await subscriptionOf(padma)).toMatchObject({ period_kind: 'paid', plan_code: 'growth' });
    expect((await planOf(padma)).status).toBe('active');
  });

  it('still takes the months a first-months coupon has left on the next payment', async () => {
    const quote = await quoteOf(padma, {
      planCode: 'growth',
      interval: 'month',
      couponCode: 'LAUNCH50',
    });
    expect(quote).toMatchObject({
      kind: 'renew',
      coupon: { code: 'LAUNCH50', discount: '1250.0000' },
      total: '1250.0000',
    });
  });
});

describe('what goes wrong (B8)', () => {
  const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };
  let lost: BillingCheckout;

  it('records a failed payment, and lets the next try start', async () => {
    const { checkout } = await checkoutOf(meghna, growth);
    expect(await comeBack(checkout, 'failed')).toBe(
      `http://localhost:5173/billing?payment=${checkout.payment.id}`,
    );
    expect((await paymentOf(meghna, checkout.payment.id)).status).toBe('failed');
    const cancelled = await checkoutOf(meghna, growth);
    await comeBack(cancelled.checkout, 'cancelled');
    expect((await paymentOf(meghna, cancelled.checkout.payment.id)).status).toBe('cancelled');
  });

  it('believes nothing in the post but the ids', async () => {
    ({ checkout: lost } = await checkoutOf(meghna, growth));
    // The gateway said paid, for another amount: not this try's money. It stays started
    await comeBack(lost, 'paid', '25.0000');
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');
    // A val_id of another try pays nothing here
    const other = fakeValId('ZZZZZZZZZZZZZZZZZZZZ', {
      outcome: 'paid',
      amount: lost.payment.total,
    });
    await gatewayPost('return', { tran_id: tranOf(lost), val_id: other });
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');

    // An id that is not ours, a broken one, or none: home without a payment
    for (const fields of [{ tran_id: 'ZZZZZZZZZZZZZZZZZZZZ' }, { tran_id: '../admin' }, {}]) {
      const res = await gatewayPost('return', fields);
      expect(res.statusCode).toBe(303);
      expect(res.headers.location).toBe('http://localhost:5173/billing');
      // The gateway's server is always told it was heard, so it does not post again and again
      const notice = await gatewayPost('notice', fields);
      expect(notice.json()).toEqual({ received: true });
    }
  });

  it('asks the gateway again on "check again", and leaves an unknown try started', async () => {
    const res = await send(meghna, 'POST', `/billing/payments/${lost.payment.id}/check`);
    expect(res.statusCode, res.body).toBe(200);
    expect(subscriptionPaymentSchema.parse(res.json()).status).toBe('started');
  });

  it('expires a try nobody came back from after 30 minutes, unless the gateway can’t be asked', async () => {
    // Not yet: the try is minutes old
    await sweep.run(new Date());
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');

    const later = new Date(Date.now() + 31 * MINUTE_MS);
    // SSLCommerz does not answer: the try stays started, and the next run asks again
    const deaf = new BillingSweep(
      app.get(PlatformDb),
      app.get<WithTenant>(WITH_TENANT),
      { ...paying.payments, billingStore: { ...STORE, storeId: 'fake_unreachable' } },
      app.get<PaymentGateway>(PAYMENT_GATEWAY),
      app.get(EntitlementService),
    );
    await deaf.run(later);
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('started');

    // It answers that it knows no payment for it: expired, so the page stops waiting
    await sweep.run(later);
    expect((await paymentOf(meghna, lost.payment.id)).status).toBe('expired');
  });

  it('still counts money that comes after the try expired (B8)', async () => {
    await comeBack(lost);
    const paid = await paymentOf(meghna, lost.payment.id);
    expect(paid.status).toBe('paid');
    expect(paid.receipt?.number).toMatch(/^OMN-\d{4}-\d{2}-\d{5}$/);
    // Meghna's trial is still running: the plan waits for it (B1)
    expect(await subscriptionOf(meghna)).toMatchObject({
      period_kind: 'trial',
      next_payment_id: lost.payment.id,
    });
  });
});

describe('another workspace', () => {
  it('never sees a payment of Karim’s', async () => {
    const karimPayments = subscriptionPaymentPageSchema.parse(
      (await send(karim, 'GET', '/billing/payments')).json(),
    );
    const theirs = karimPayments.items[0]?.id ?? '';
    expect(theirs).not.toBe('');
    // Rahman's owner asks by its id: as if there were none
    for (const [method, url] of [
      ['GET', `/billing/payments/${theirs}`],
      ['POST', `/billing/payments/${theirs}/check`],
    ] as const) {
      expect((await refused(send(rahman, method, url), 404)).code).toBe('not_found');
    }
    const own = subscriptionPaymentPageSchema.parse(
      (await send(rahman, 'GET', '/billing/payments')).json(),
    );
    expect(own.items.length).toBeGreaterThan(0);
    const ownIds = new Set(own.items.map((payment) => payment.id));
    for (const payment of karimPayments.items) expect(ownIds.has(payment.id)).toBe(false);
  });
});
```

- **One workspace per `describe`.** B3 lets a workspace have one paid period waiting at most. If every test shared
  one workspace, the first test that bought a waiting period would make every later quote answer
  `billing_period_ahead`. So Rahman tests the routes and B1, Karim the changes, Sylhet the coupons and the minimum,
  Padma the ৳0 payment, and Meghna what goes wrong. They are all signed up at once in `beforeAll`, before any test
  runs: a sweep that one test runs far in the future then finds no started try of a workspace that has not been
  tested yet.
- **The plans come from a real release.** `publishPlans()` writes the products and prices as rows (a payment's
  foreign keys point at them) and the snapshot that names their ids, the way the console publishes. The snapshot is
  parsed with `planSnapshotSchema` before it is written. Without that, a change to the snapshot's shape would make
  the API's `safeParse` quietly treat the release as unreadable, and every test would fail with
  `billing_plan_unavailable`, far from the real cause.
- **`checkoutOf()` asks again once on `billing_quote_changed`.** An upgrade's credit and an add-on's share of the
  days left are worked out from the clock, cut to the paisa. Between the quote and the checkout a few milliseconds
  pass, and now and then that crosses a paisa: the API then refuses the old total (decision 46), and the Plan and
  billing page asks for a new quote. The helper does the same, once. A second refusal fails the test, so a real bug
  in the total is still caught. A separate test sends a total that is plainly wrong (`1.00`) and expects the 409.
- **The sweep is made by hand**, like 24a's free-plan sweep: `new BillingSweep(...)` with the API's own classes and
  the config that has the store. It is not started by a worker here, so a test decides when it runs, and `run(at)`
  takes the clock. A waiting plan starts by running the sweep a minute after the trial's end, and a try expires by
  running it 31 minutes from now. Nothing in the database is moved back by hand, so the test sees the same rows a
  real day later would.
- **Two more API instances, each for one test.** A server without Omnivo's store must answer 503
  `billing_payments_off` on the quote and the checkout, still list the payments, and still send the browser home
  from the return. A store the gateway refuses (`fake_rejected`) must end the try as `not_opened` with no page. Both
  are a different config, so each test starts its own app on the same database and closes it in `finally`.
- **The return is a form post**, as SSLCommerz sends it. `comeBack()` builds the fake gateway's `val_id` for paid,
  failed or cancelled, and checks that the answer is always 303. The amount can be given on its own: the ৳10 test
  first says ৳5 came (what the coupon left) and expects the try to stay started, because the gateway must say the
  amount of the payment's total.
- **"Nothing twice".** The return and the notice for the same try both arrive in real life. After both, the
  receipt counter is still 1, there is one `billing.payment_paid` event and one `subscription_payment.paid` audit
  row. A late "failed" after the money changes nothing either.
- **Read only can still pay.** Sylhet's trial ended 10 days ago (past the 7 grace days). Its quote and checkout work
  (they are in `READ_ONLY_ALLOWED_ROUTES`), and paying makes the status `active` again at once, because the settle
  clears the cached plan after its commit.
- **The yearly rank is the monthly price.** `monthlyRankOf()` uses a plan's month price when it has one, so the year
  of Growth keeps the rank `2500.0000`. B2 then tells a year from a month by the interval, and year back to month is
  a downgrade. The test says so in its comment, so nobody "fixes" it to 25000 / 12.
- **Another workspace** gets 404 for a payment that is not its own, by `GET` and by "check again", and never sees it
  in its list. RLS does this; the test proves the routes use the workspace's own transaction for both.

### The receipt, with the worker

```ts
import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  billingCheckoutSchema,
  billingQuoteSchema,
  fakeValId,
  meResponseSchema,
  planSnapshotSchema,
  type SubscriptionPayment,
  subscriptionPaymentSchema,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  createTestApp,
  createTestWorker,
  eventually,
  testConfig,
  testWorkerConfig,
} from '../testing/app.js';
import {
  startMail,
  startPostgres,
  startRedis,
  startStorage,
  type TestMail,
  type TestPostgres,
  type TestRedis,
  type TestStorage,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';
import { attachmentOf, lastMailTo, type Mail } from '../testing/mailpit.js';
import { joinWithoutRoles } from '../testing/workspace.js';

// Step 24b (B7): the receipt of a paid payment, with the real worker, a real MinIO and a real
// Mailpit. The worker draws the PDF once and stores it; the payment's answer then has a link to
// it; the payer and every owner get it by email, each in their own language, with the same PDF
// attached. Paying itself is tested in billing-payments.int.spec.ts.

let pg: TestPostgres;
let redis: TestRedis;
let storage: TestStorage;
let mail: TestMail;
let app: NestFastifyApplication;
let worker: INestApplicationContext;
let sql: postgres.Sql;
// Farhana owns Rahman Garments and pays. Jamal is a second owner who reads Bangla; Karim is a
// member with no role
let farhana: SignedIn;

const mailboxCountSchema = z.object({ messages_count: z.number().int() });

// How many emails Mailpit has that match a search ("to:…", "subject:…")
async function mailCount(query: string): Promise<number> {
  const res = await fetch(`${mail.apiUrl}/api/v1/search?query=${encodeURIComponent(query)}`);
  return mailboxCountSchema.parse(await res.json()).messages_count;
}

function send(method: 'GET' | 'POST', url: string, payload?: object) {
  return app.inject({
    method,
    url,
    headers: bearer(farhana.accessToken),
    ...(payload && { payload }),
  });
}

async function paymentOf(id: string): Promise<SubscriptionPayment> {
  const res = await send('GET', `/billing/payments/${id}`);
  expect(res.statusCode, res.body).toBe(200);
  return subscriptionPaymentSchema.parse(res.json());
}

// A month of Growth, paid on the fake gateway's page
async function payForGrowth(): Promise<string> {
  const choice = { planCode: 'growth', interval: 'month', addons: [] };
  const quote = billingQuoteSchema.parse((await send('POST', '/billing/quote', choice)).json());
  const res = await send('POST', '/billing/checkout', { ...choice, total: quote.total });
  expect(res.statusCode, res.body).toBe(201);
  const checkout = billingCheckoutSchema.parse(res.json());
  const tranId = new URL(checkout.url ?? 'http://x').searchParams.get('tranId') ?? '';
  const back = await app.inject({
    method: 'POST',
    url: '/public/v1/billing/sslcommerz/return',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams({
      tran_id: tranId,
      val_id: fakeValId(tranId, { outcome: 'paid', amount: quote.total }),
    }).toString(),
  });
  expect(back.statusCode, back.body).toBe(303);
  return checkout.payment.id;
}

// Makes a person an owner of Rahman Garments too: a membership and the workspace's owner role,
// as the invitation (step 7) would, written as the superuser
async function makeOwner(email: string): Promise<void> {
  await joinWithoutRoles(pg.superuserUrl, { email, workspace: 'rahman-garments' });
  await sql`
    INSERT INTO membership_roles (id, tenant_id, membership_id, role_id)
    SELECT gen_random_uuid(), m.tenant_id, m.id, r.id
    FROM memberships m
    JOIN tenants t ON t.id = m.tenant_id AND t.slug = 'rahman-garments'
    JOIN users u ON u.id = m.user_id AND u.email = ${email}
    JOIN roles r ON r.tenant_id = m.tenant_id AND r.kind = 'owner'`;
}

beforeAll(async () => {
  [pg, redis, storage, mail] = await Promise.all([
    startPostgres(),
    startRedis(),
    startStorage(),
    startMail(),
  ]);
  const config = testConfig({
    databaseUrl: pg.appUrl,
    redisUrl: redis.url,
    storageUrl: storage.url,
  });
  app = await createTestApp({
    ...config,
    payments: {
      ...config.payments,
      billingStore: {
        provider: 'sslcommerz',
        mode: 'sandbox',
        storeId: 'omnivo_test',
        password: 'omnivo-test-password',
      },
    },
  });
  worker = await createTestWorker(
    testWorkerConfig({
      databaseUrl: pg.appUrl,
      workerDatabaseUrl: pg.workerUrl,
      redisUrl: redis.url,
      mailUrl: mail.smtpUrl,
      storageUrl: storage.url,
    }),
  );
  sql = postgres(pg.superuserUrl, { max: 2, onnotice: () => undefined });

  // One plan for sale, with its Bangla name (the Bangla email names it)
  const [product] = await sql<{ id: string }[]>`
    INSERT INTO plan_products (id, code, type, name_en, name_bn, audience_en, sort_order)
    VALUES (gen_random_uuid(), 'growth', 'plan', 'Growth', 'গ্রোথ', 'For a growing firm', 1)
    RETURNING id`;
  const [price] = await sql<{ id: string }[]>`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES (gen_random_uuid(), ${product?.id ?? ''}, 'month', 2500)
    RETURNING id`;
  const snapshot = planSnapshotSchema.parse({
    format: 1,
    products: [
      {
        id: product?.id,
        code: 'growth',
        type: 'plan',
        name: { en: 'Growth', bn: 'গ্রোথ' },
        audience: { en: 'For a growing firm', bn: null },
        bullets: [],
        badge: null,
        highlight: false,
        showOnWebsite: true,
        contactSales: false,
        prices: [{ id: price?.id, interval: 'month', currency: 'BDT', amount: '2500.0000' }],
        entitlements: [{ key: 'limit.users', limit: 5 }],
      },
    ],
  });
  await sql`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, ${sql.json(snapshot)})`;

  farhana = await signUp(app, {
    companyName: 'Rahman Garments Ltd.',
    workspaceSlug: 'rahman-garments',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahmangarments.com',
    password: 'Gazipur-knit-2026',
  });
  // Jamal and Karim have their own workspaces first (a sign-up makes the account)
  await signUp(app, {
    companyName: 'Jamal Knitwear',
    workspaceSlug: 'jamal-knitwear',
    fullName: 'Jamal Uddin',
    email: 'jamal@rahmangarments.com',
    password: 'Ashulia-knit-2026',
  });
  await signUp(app, {
    companyName: 'Karim Pharma',
    workspaceSlug: 'karim-pharma',
    fullName: 'Abdul Karim',
    email: 'karim@karimpharma.com.bd',
    password: 'Mirpur-pharma-2026',
  });
  await makeOwner('jamal@rahmangarments.com');
  await sql`UPDATE users SET language = 'bn' WHERE email = 'jamal@rahmangarments.com'`;
  await joinWithoutRoles(pg.superuserUrl, {
    email: 'karim@karimpharma.com.bd',
    workspace: 'rahman-garments',
  });
}, 240_000);

afterAll(async () => {
  await worker.close();
  await app.close();
  await sql.end();
  await Promise.all([
    pg.container.stop(),
    redis.container.stop(),
    storage.container.stop(),
    mail.container.stop(),
  ]);
});

describe('the receipt', () => {
  let paymentId: string;
  let receiptNo: string;
  let stored: Buffer;
  let english: Mail;

  it('is drawn and stored by the worker, and the payment links to it', async () => {
    paymentId = await payForGrowth();
    const paid = await eventually(async () => {
      const payment = await paymentOf(paymentId);
      expect(payment.receipt?.download).not.toBeNull();
      return payment;
    }, 15_000);
    receiptNo = paid.receipt?.number ?? '';
    expect(receiptNo).toMatch(/^OMN-\d{4}-\d{2}-00001$/);

    // A signed link that works for a while, to the PDF itself
    const download = paid.receipt?.download;
    expect(Date.parse(download?.expiresAt ?? '')).toBeGreaterThan(Date.now());
    const res = await fetch(download?.url ?? '');
    expect(res.status).toBe(200);
    stored = Buffer.from(await res.arrayBuffer());
    expect(stored.subarray(0, 5).toString()).toBe('%PDF-');

    // Under the workspace's own folder in storage, named by the payment
    const tenantId = meResponseSchema.parse((await send('GET', '/auth/me')).json()).tenant.id;
    const [row] = await sql<{ receipt_file_key: string | null }[]>`
      SELECT receipt_file_key FROM subscription_payments WHERE id = ${paymentId}`;
    expect(row?.receipt_file_key).toBe(`tenants/${tenantId}/billing/receipts/${paymentId}.pdf`);
  });

  it('is emailed to the payer with the same PDF attached', async () => {
    english = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'farhana@rahmangarments.com',
          `Receipt ${receiptNo} for Rahman Garments Ltd.`,
        ),
      15_000,
    );
    // One attachment, named by the receipt (its part id is Mailpit's own)
    expect(
      english.attachments.map(({ fileName, contentType }) => ({ fileName, contentType })),
    ).toEqual([{ fileName: `${receiptNo}.pdf`, contentType: 'application/pdf' }]);
    const attached = await attachmentOf(mail.apiUrl, english, english.attachments[0]?.partId ?? '');
    expect(Buffer.compare(Buffer.from(attached), stored)).toBe(0);
    expect(english.text).toContain('http://localhost:5173/billing');
  });

  it('is emailed to every owner in their own language, and to nobody else', async () => {
    // Jamal reads Bangla: an email of its own, with the same stored PDF
    const bangla = await eventually(
      () =>
        lastMailTo(
          mail.apiUrl,
          'jamal@rahmangarments.com',
          `Rahman Garments Ltd.-এর রিসিট ${receiptNo}`,
        ),
      15_000,
    );
    expect(bangla.id).not.toBe(english.id);
    const attached = await attachmentOf(mail.apiUrl, bangla, bangla.attachments[0]?.partId ?? '');
    expect(Buffer.compare(Buffer.from(attached), stored)).toBe(0);
    // Farhana's email went to her alone: one email per language (decision 66)
    expect(await mailCount(`subject:"${receiptNo}"`)).toBe(2);
    // Karim is a member with no role: the receipt is the owners' business
    expect(await mailCount(`to:karim@karimpharma.com.bd subject:"${receiptNo}"`)).toBe(0);
  });

  it('is drawn and emailed once, even when its event comes again', async () => {
    // The outbox delivers at least once: the same event a second time
    await sql`
      INSERT INTO outbox_events (id, tenant_id, type, payload)
      SELECT gen_random_uuid(), tenant_id, 'billing.payment_paid',
             ${sql.json({ paymentId })}
      FROM subscription_payments WHERE id = ${paymentId}`;
    // The worker took it (its row is published) …
    await eventually(async () => {
      const waiting = await sql`
        SELECT 1 FROM outbox_events WHERE type = 'billing.payment_paid' AND published_at IS NULL`;
      expect(waiting).toHaveLength(0);
    }, 15_000);
    // … and a moment later still no second email, and the same file
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(await mailCount(`subject:"${receiptNo}"`)).toBe(2);
    const emails = await sql`
      SELECT 1 FROM outbox_events WHERE type = 'billing.receipt_email'
        AND payload->>'paymentId' = ${paymentId}`;
    expect(emails).toHaveLength(1);
  });
});
```

- It starts every service the receipt needs: Postgres, Valkey, MinIO and Mailpit, the API, and the real worker
  (`createTestWorker`), which runs the outbox relay and both handlers exactly as in production.
- **Who gets the email.** Farhana is the owner and pays. Jamal is a second owner who reads Bangla. Karim is a member
  with no role. `makeOwner()` adds Jamal the way an accepted invitation would: a membership and the workspace's
  owner role, written as the superuser.
- **The same bytes.** The test downloads the stored PDF from the payment's signed link and compares it, byte for
  byte, with the attachment in both emails. This proves decision 66: one stored file, sent to every language.
- **Counted by the receipt number.** Mailpit is searched by `subject:"OMN-…"`. Both subjects (English and Bangla)
  contain the number, so the count is 2: one email per language, not one per person. Karim gets none. Karim has a
  verification email from the sign-up, so the search is narrowed to the receipt number.
- **A replay sends nothing.** The outbox delivers at least once, so the same `billing.payment_paid` is put in again.
  The test waits until the worker has published it, then a little longer, and checks there is still one
  `billing.receipt_email` event and two emails. Waiting only for "no new email" would pass even if the worker never
  looked at the event.

### The database's rules

```ts
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 24b: the database's side of paying. A payment says what a workspace bought and paid, so a
// workspace must never read another's, the ERP's own role must never write one (a bug in any route
// could otherwise mark its own try paid), and nobody may change what a payment bought or delete
// it. These tests connect as omnivo_app, the API's login, and switch role the way the billing code
// does (billing-roles.ts), so a migration that forgets a REVOKE or a policy fails here.
// rls-coverage.tenant-leak.int.spec.ts checks that row-level security is on at all.

const A = '0192f0c4-7b6e-7c1a-9d2e-00000000aa01';
const B = '0192f0c4-7b6e-7c1a-9d2e-00000000bb01';
const PLAN = '0192f0c4-7b6e-7c1a-9d2e-00000000cc01';
const ADDON = '0192f0c4-7b6e-7c1a-9d2e-00000000cc02';
const PLAN_PRICE = '0192f0c4-7b6e-7c1a-9d2e-00000000dd01';
// A's try still on the gateway's page, A's paid renewal, and B's paid renewal
const A_STARTED = '0192f0c4-7b6e-7c1a-9d2e-00000000ee01';
const A_PAID = '0192f0c4-7b6e-7c1a-9d2e-00000000ee02';
const B_PAID = '0192f0c4-7b6e-7c1a-9d2e-00000000ee03';

const DENIED = '42501'; // insufficient_privilege
const CHECK = '23514'; // check_violation (the guards raise it too)

type Role = 'omnivo_platform';

let pg: TestPostgres;
let superuser: postgres.Sql;
let app: postgres.Sql;

// What a statement failed with (SQLSTATE and constraint), or null when it ran. Each statement has
// its own transaction: after an error Postgres refuses the rest of the same one
async function failureOf(
  run: (sql: postgres.TransactionSql) => Promise<unknown>,
  { role, tenant, as = app }: { role?: Role; tenant?: string; as?: postgres.Sql } = {},
): Promise<{ code: string; constraint: string | undefined } | null> {
  try {
    await as.begin(async (tx) => {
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

// The ids a role sees in a table, inside one transaction like the API's
async function visible(
  table: 'subscription_payments' | 'tenant_subscription_items',
  { role, tenant }: { role?: Role; tenant?: string } = {},
): Promise<string[]> {
  return app.begin(async (tx) => {
    if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
    if (tenant) await tx`SELECT set_config('app.tenant_id', ${tenant}, true)`;
    const column = table === 'subscription_payments' ? 'id' : 'tenant_id';
    const rows = await tx<{ id: string }[]>`
      SELECT ${tx(column)} AS id FROM ${tx(table)} ORDER BY 1`;
    return rows.map((row) => row.id);
  });
}

// One payment, as the checkout writes it: a month of Growth. Paid ones carry the gateway's answer
// and their receipt number (subscription_payments_status_check)
async function payment(
  id: string,
  tenantId: string,
  { paid, receiptNo }: { paid: boolean; receiptNo?: string },
): Promise<void> {
  await superuser`
    INSERT INTO subscription_payments (
      id, tenant_id, status, kind, method, tran_id, release_number, plan_product_id,
      plan_price_id, plan_code, plan_name_en, interval, plan_rank, lines, subtotal, discount,
      credit, total, coupon_months, starts_at, ends_at, paid_at, val_id, card_type, store_amount,
      receipt_no)
    VALUES (
      ${id}, ${tenantId}, ${paid ? 'paid' : 'started'}, 'renew', 'sslcommerz',
      ${`T${id.replaceAll('-', '').slice(-19).toUpperCase()}`}, 1, ${PLAN}, ${PLAN_PRICE},
      'growth', 'Growth', 'month', 2500, '[{"code":"growth"}]', 2500, 0, 0, 2500, 0, now(),
      now() + interval '1 month', ${paid ? new Date() : null}, ${paid ? `VAL${id.slice(-4)}` : null},
      ${paid ? 'BKASH-BKash' : null}, ${paid ? 2437.5 : null}, ${receiptNo ?? null})`;
}

beforeAll(async () => {
  pg = await startPostgres();
  superuser = postgres(pg.superuserUrl, { max: 1, onnotice: () => undefined });
  app = postgres(pg.appUrl, { max: 1, onnotice: () => undefined });
  // Two workspaces; 24a's trigger gives each its trial
  await superuser`
    INSERT INTO tenants (id, name, slug) VALUES
      (${A}, 'Rahman Garments Ltd.', 'rahman-garments'),
      (${B}, 'Karim Pharma', 'karim-pharma')`;
  await superuser`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order) VALUES
      (${PLAN}, 'growth', 'plan', 'Growth', 'Growing firms', 1),
      (${ADDON}, 'extra_users', 'addon', 'Extra users', 'More people', 2)`;
  await superuser`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES (${PLAN_PRICE}, ${PLAN}, 'month', 2500)`;
  await superuser`
    INSERT INTO plan_releases (id, number, snapshot)
    VALUES (gen_random_uuid(), 1, '{"format": 1, "products": []}')`;
  await payment(A_STARTED, A, { paid: false });
  await payment(A_PAID, A, { paid: true, receiptNo: 'OMN-2026-27-00001' });
  await payment(B_PAID, B, { paid: true, receiptNo: 'OMN-2026-27-00002' });
  await superuser`
    INSERT INTO subscription_receipt_counters (fiscal_year, last_number) VALUES ('2026-27', 1)`;
  await superuser`
    UPDATE subscription_receipt_counters SET last_number = 2 WHERE fiscal_year = '2026-27'`;
  for (const [tenantId, quantity] of [
    [A, 2],
    [B, 1],
  ] as const) {
    await superuser`
      INSERT INTO tenant_subscription_items (tenant_id, product_id, code, type, name_en, quantity,
                                             entitlements)
      VALUES (${tenantId}, ${ADDON}, 'extra_users', 'addon', 'Extra users', ${quantity},
              '[{"key":"limit.users","limit":5}]')`;
  }
  await superuser`
    INSERT INTO plan_coupons (id, code, kind, value, duration)
    VALUES (gen_random_uuid(), 'WELCOME500', 'amount', 500, 'first_payment')`;
}, 120_000);

afterAll(async () => {
  await app.end();
  await superuser.end();
  await pg.container.stop();
});

describe('subscription_payments', () => {
  it("shows omnivo_app its own workspace's payments, and none without a workspace", async () => {
    expect(await visible('subscription_payments', { tenant: A })).toEqual([A_STARTED, A_PAID]);
    expect(await visible('subscription_payments', { tenant: B })).toEqual([B_PAID]);
    // Asking for B's payment by its id from inside A finds nothing
    const crossed = await app.begin(async (tx) => {
      await tx`SELECT set_config('app.tenant_id', ${A}, true)`;
      return tx`SELECT 1 FROM subscription_payments WHERE id = ${B_PAID}`;
    });
    expect(crossed).toHaveLength(0);
    expect(await visible('subscription_payments')).toEqual([]);
    // The gateway's return knows no workspace yet: only the platform's role finds the try
    expect(await visible('subscription_payments', { role: 'omnivo_platform' })).toEqual([
      A_STARTED,
      A_PAID,
      B_PAID,
    ]);
  });

  it('lets omnivo_app write no payment, even its own', async () => {
    const own = { tenant: A };
    for (const write of [
      // The try still on the page, marked paid by the workspace itself
      (tx: postgres.TransactionSql) => tx`
        UPDATE subscription_payments SET status = 'paid', paid_at = now(), val_id = 'MINE',
          store_amount = 2500, receipt_no = 'OMN-2026-27-00099'
        WHERE id = ${A_STARTED}`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM subscription_payments`,
      (tx: postgres.TransactionSql) => tx`
        INSERT INTO subscription_payments (id, tenant_id, status, kind, method, tran_id)
        VALUES (gen_random_uuid(), ${A}, 'started', 'start', 'sslcommerz', 'AAAAAAAAAAAAAAAAAAAA')`,
      // Nor a period of its own that waits, nor a receipt number, nor a look at the coupons
      (tx: postgres.TransactionSql) =>
        tx`UPDATE tenant_subscriptions SET next_payment_id = ${A_PAID}`,
      (tx: postgres.TransactionSql) => tx`SELECT 1 FROM subscription_receipt_counters`,
      (tx: postgres.TransactionSql) => tx`SELECT 1 FROM plan_coupons`,
    ]) {
      expect((await failureOf(write, own))?.code).toBe(DENIED);
    }
  });

  it('lets omnivo_platform record the gateway’s answer, never change what was bought', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    // Not what it costs, not whose it is, and never a deletion
    for (const write of [
      (tx: postgres.TransactionSql) =>
        tx`UPDATE subscription_payments SET total = 1 WHERE id = ${A_STARTED}`,
      (tx: postgres.TransactionSql) =>
        tx`UPDATE subscription_payments SET tenant_id = ${B} WHERE id = ${A_STARTED}`,
      (tx: postgres.TransactionSql) =>
        tx`DELETE FROM subscription_payments WHERE id = ${A_STARTED}`,
    ]) {
      expect((await failureOf(write, platform))?.code).toBe(DENIED);
    }
    // A paid payment is final: no step back, no other receipt number
    expect(
      await failureOf(
        (tx) => tx`
          UPDATE subscription_payments SET status = 'failed', paid_at = NULL, val_id = NULL,
            card_type = NULL, store_amount = NULL, receipt_no = NULL
          WHERE id = ${A_PAID}`,
        platform,
      ),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_status_move' });
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE subscription_payments SET receipt_no = 'OMN-2026-27-00099' WHERE id = ${A_PAID}`,
        platform,
      ),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_paid_fixed' });
    // Not even the superuser changes what a payment bought, or deletes one (the guards)
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE subscription_payments SET total = 2400, subtotal = 2400 WHERE id = ${A_PAID}`,
        { as: superuser },
      ),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_fixed' });
    expect(
      await failureOf((tx) => tx`DELETE FROM subscription_payments WHERE id = ${B_PAID}`, {
        as: superuser,
      }),
    ).toEqual({ code: CHECK, constraint: 'subscription_payments_kept' });
  });

  it('never lets a workspace wait for another workspace’s payment', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    expect(
      await failureOf(
        (tx) =>
          tx`UPDATE tenant_subscriptions SET next_payment_id = ${B_PAID} WHERE tenant_id = ${A}`,
        platform,
      ),
    ).toEqual({ code: CHECK, constraint: 'tenant_subscriptions_next_payment' });
  });
});

describe('tenant_subscription_items', () => {
  it("shows omnivo_app its own workspace's add-ons only, and lets it write none", async () => {
    expect(await visible('tenant_subscription_items', { tenant: A })).toEqual([A]);
    expect(await visible('tenant_subscription_items', { tenant: B })).toEqual([B]);
    expect(await visible('tenant_subscription_items')).toEqual([]);
    for (const write of [
      (tx: postgres.TransactionSql) => tx`UPDATE tenant_subscription_items SET quantity = 100`,
      (tx: postgres.TransactionSql) => tx`DELETE FROM tenant_subscription_items`,
    ]) {
      expect((await failureOf(write, { tenant: A }))?.code).toBe(DENIED);
    }
  });
});

describe('subscription_receipt_counters', () => {
  it('only goes up by one, and is never deleted', async () => {
    const platform = { role: 'omnivo_platform' } as const;
    // Back to a number already given, or a jump that leaves a gap
    for (const last of [1, 10]) {
      expect(
        await failureOf(
          (tx) => tx`UPDATE subscription_receipt_counters SET last_number = ${last}`,
          platform,
        ),
      ).toEqual({ code: CHECK, constraint: 'subscription_receipt_counters_next' });
    }
    expect(
      (await failureOf((tx) => tx`DELETE FROM subscription_receipt_counters`, platform))?.code,
    ).toBe(DENIED);
    expect(
      await failureOf((tx) => tx`DELETE FROM subscription_receipt_counters`, { as: superuser }),
    ).toEqual({ code: CHECK, constraint: 'subscription_receipt_counters_kept' });
  });
});
```

This file talks to the database only, like 24a's leak test: it connects as `omnivo_app` (the API's login) and
switches to `omnivo_platform` with `SET LOCAL ROLE`, as `billing-roles.ts` does.

- `omnivo_app` sees its own workspace's payments and add-ons, nothing without a workspace, and the platform's role
  sees every payment (the gateway's return knows no workspace yet).
- `omnivo_app` writes nothing: not its own try marked paid, not a waiting period, not a look at the coupons or the
  receipt counter. This is the rule of decision 4: a bug in any route can't buy a plan.
- The platform's role records the gateway's answer, but can't change what was bought, whose it is, or delete it. A
  paid payment never goes back and never gets another number. Even the superuser hits the guards
  (`subscription_payments_fixed`, `subscription_payments_kept`, `subscription_receipt_counters_kept`).
- A workspace can't wait for another workspace's payment (`tenant_subscriptions_next_payment`).

Each refusal is checked by its SQLSTATE and its constraint's name, so a statement that fails for some other reason
(a typo in the test, a missing column) does not count as a pass. Part 2's long list of row rules was checked once by
a script while that part was written; this file keeps the rules about who may do what, which a later migration
could break without noticing.

### The store's three names

```diff
@@ -137,6 +137,54 @@ describe('payment config', () => {
   });
 });
 
+// Step 24b: Omnivo's own store, where the workspaces pay for their plan. All three names or none
+describe('billing store config', () => {
+  const store = {
+    BILLING_STORE_ID: 'omnivo_live',
+    BILLING_STORE_PASSWORD: 'omnivo-store-password',
+    BILLING_STORE_MODE: 'live',
+  };
+
+  it('takes no payments until the store is set, and an empty name counts as unset', () => {
+    expect(loadConfig(env({})).payments.billingStore).toBeNull();
+    // compose.yml passes a name the .env leaves out as ""
+    const blank = { BILLING_STORE_ID: '', BILLING_STORE_PASSWORD: '', BILLING_STORE_MODE: '' };
+    expect(loadConfig(env(blank)).payments.billingStore).toBeNull();
+  });
+
+  it('reads the three names into one store, for the API and the worker alike', () => {
+    const expected = {
+      provider: 'sslcommerz',
+      mode: 'live',
+      storeId: 'omnivo_live',
+      password: 'omnivo-store-password',
+    };
+    expect(loadConfig(env(store)).payments.billingStore).toEqual(expected);
+    // The worker asks the gateway about old tries (the sweep), so it needs the same store
+    expect(loadWorkerConfig(workerEnv(store)).payments.billingStore).toEqual(expected);
+    // The demo pays on SSLCommerz's sandbox, and the demo runs as production
+    const sandbox = loadConfig(env({ ...store, BILLING_STORE_MODE: 'sandbox' }));
+    expect(sandbox.payments.billingStore?.mode).toBe('sandbox');
+  });
+
+  it('refuses to start with only some of the three, and names what is missing', () => {
+    const { BILLING_STORE_ID: storeId, BILLING_STORE_MODE: mode } = store;
+    expect(() => loadConfig(env({ BILLING_STORE_ID: storeId, BILLING_STORE_MODE: mode }))).toThrow(
+      /Missing: BILLING_STORE_PASSWORD\./,
+    );
+    expect(() => loadConfig(env({ BILLING_STORE_ID: storeId }))).toThrow(
+      /Missing: BILLING_STORE_PASSWORD, BILLING_STORE_MODE\./,
+    );
+    // An empty password is a missing one, not a store with no password
+    expect(() => loadWorkerConfig(workerEnv({ ...store, BILLING_STORE_PASSWORD: '' }))).toThrow(
+      /Missing: BILLING_STORE_PASSWORD\./,
+    );
+    expect(() => loadConfig(env({ ...store, BILLING_STORE_MODE: 'test' }))).toThrow(
+      /Invalid environment/,
+    );
+  });
+});
+
 // Step 28a.3: the couriers, like the gateway, and the same key
 describe('shipping config', () => {
   const production = { NODE_ENV: 'production', STOREFRONT_MEDIA_URL: 'https://files.example.com' };
```

No store, or three empty names (compose passes a missing name as `""`), is no store. All three give the same store
to the API and the worker (the worker's sweep asks the gateway too). Two of three stop the process, and the message
names what is missing. An empty password counts as missing, not as a store with no password.

### Check part 5

```bash
pnpm turbo build --filter='./packages/*'
pnpm turbo typecheck
pnpm exec eslint apps/api/src/billing apps/api/src/config.spec.ts
pnpm --filter @omnivo/api test
cd apps/api && npx vitest run src/billing src/worker/outbox-relay.int.spec.ts src/worker/outbox.tenant-leak.int.spec.ts --maxWorkers=2
```

The API's unit tests pass (321: part 4's 318 and the 3 new config tests). The billing folder passes (70: 24a's 21,
the receipt model's 8, and the new 31 + 4 + 6), and the outbox relay's tests still pass (13).

Each test was also broken on purpose once, to see that it fails for the right reason:

- the settle's amount check removed: the ৳10 test and three of the "what goes wrong" tests fail;
- the 415 check kept for form routes only: the 415 test fails;
- a payment in the trial not made to wait: the B1, B3 and late-money tests fail;
- the owner part of the email's recipients removed: the two "who gets it" tests of the receipt fail.

<!-- PART 24b.6 -->

## Part 6: Run it and check it

Every check ran once on the whole repo, in the order CI runs them, after part 5. All of them pass. Two things need a
word:

- **Playwright (app):** 488 passed and 25 failed on the first run, after 1.8 hours on a busy machine (the billing
  tests of this part ran at the same time). Most were a 30-second test timeout, the rest a screen that did not change
  in time (a toast still showing, a count still 1). None of them touches billing: 24b changes nothing
  in `apps/app` but the 15 error texts. Run again one at a time, by file and line, all 25 pass on the computer and on
  the phone (50 of 50).
- **The cached plan:** writing "Try it" below found a bug in part 3: a quote, a checkout or a settle that started a
  waiting period did not clear the cached plan. It is fixed in this part (next section). After the fix, the type
  check, ESLint, Prettier, the API's unit tests (321) and the whole billing folder (71) were run again and pass.

### One fix: the cached plan after a period starts

While this part's "Try it" was written, one rule from step 24a was found broken. The guard and `GET /billing/plan`
read a cached copy of the workspace's plan (`EntitlementService`, 5 minutes), and code that changes the subscription
must clear that copy after its commit. A waiting period (a renewal, a downgrade, or a plan bought in the trial) starts
in four places: the worker's sweep, and first thing in the quote, the checkout and the settle (decision 59). Only the
sweep cleared the copy. So when a member asked for a price a minute after the trial's last day, the quote started the
paid plan, and the guard still read the trial for up to 5 more minutes. Nothing was lost (the limits read the row in
their own transaction), but a downgrade could still open a feature the new plan does not have, for those minutes.

`startDuePeriod()` now says whether it started a period, and every caller clears the copy after its commit when it did:

```diff
@@ -200,13 +200,20 @@ async function applyPayment(
 // A paid period that waited, started once its day came: by the worker's sweep, and first thing
 // in every transaction that decides on the subscription (the quote, the checkout, the settle), so
 // none of them works from days that should have changed already. The subscription it answers is
-// the one to decide on from here
+// the one to decide on from here. started: a period started here, so the plan changed, and the
+// caller clears the cached plan after its commit (the guard and GET /billing/plan read that copy
+// for up to 5 minutes), as the sweep does
+export interface DueStart {
+  subscription: SubscriptionRow;
+  started: boolean;
+}
+
 export async function startDuePeriod(
   tx: Transaction,
   subscription: SubscriptionRow,
   now: Date,
-): Promise<SubscriptionRow> {
-  if (subscription.nextPaymentId === null) return subscription;
+): Promise<DueStart> {
+  if (subscription.nextPaymentId === null) return { subscription, started: false };
   const [payment] = await tx
     .select()
     .from(subscriptionPayments)
@@ -217,9 +224,9 @@ export async function startDuePeriod(
       ),
     )
     .for('update');
-  if (payment === undefined || payment.startsAt > now) return subscription;
+  if (payment === undefined || payment.startsAt > now) return { subscription, started: false };
   await applyPayment(tx, subscription, payment, now);
-  return lockSubscription(tx, subscription.tenantId);
+  return { subscription: await lockSubscription(tx, subscription.tenantId), started: true };
 }
 
 // What paying changes, after the payment's row says paid: its days placed and applied (or set to
@@ -340,8 +347,9 @@ function mismatch(
 
 export interface RecordResult {
   status: PaymentRow['status'];
-  // This call marked it paid: the caller clears the plan's cache after the commit
-  paidNow: boolean;
+  // This call changed the plan: it marked the try paid, or a waiting period started first. The
+  // caller clears the plan's cache after the commit
+  planChanged: boolean;
 }
 
 // Records what the gateway said about one try. The second of two calls (the browser's return and
@@ -357,7 +365,11 @@ export async function recordAnswer(
   logger: Logger,
   { expire = false }: { expire?: boolean } = {},
 ): Promise<RecordResult | null> {
-  const subscription = await startDuePeriod(tx, await lockSubscription(tx, tenantId), now);
+  const { subscription, started } = await startDuePeriod(
+    tx,
+    await lockSubscription(tx, tenantId),
+    now,
+  );
   const where = and(
     eq(subscriptionPayments.tenantId, tenantId),
     eq(subscriptionPayments.id, paymentId),
@@ -365,7 +377,7 @@ export async function recordAnswer(
   const [payment] = await tx.select().from(subscriptionPayments).where(where).for('update');
   if (payment === undefined) return null;
   // Paid is final: a late "failed" after the money came changes nothing
-  if (payment.status === 'paid') return { status: 'paid', paidNow: false };
+  if (payment.status === 'paid') return { status: 'paid', planChanged: started };
 
   if (answer.kind !== 'paid') {
     // Only a started try moves to failed, cancelled or expired (0097); one that ended already
@@ -378,7 +390,7 @@ export async function recordAnswer(
     if (status !== payment.status) {
       await tx.update(subscriptionPayments).set({ status, updatedAt: now }).where(where);
     }
-    return { status, paidNow: false };
+    return { status, planChanged: started };
   }
 
   const wrong = mismatch(payment, answer);
@@ -386,7 +398,7 @@ export async function recordAnswer(
     logger.error(
       `Subscription payment ${payment.tranId ?? payment.id}: the gateway said paid, but ${wrong}`,
     );
-    return { status: payment.status, paidNow: false };
+    return { status: payment.status, planChanged: started };
   }
 
   const receiptNo = await nextReceiptNumber(tx, now);
@@ -407,5 +419,5 @@ export async function recordAnswer(
   if (paid === undefined) throw new Error(`Subscription payment ${paymentId} was not updated`);
   await afterPaid(tx, subscription, paid, now, logger);
   await recordPaidForWorkspace(tx, paid);
-  return { status: 'paid', paidNow: true };
+  return { status: 'paid', planChanged: true };
 }
```

`DueStart` is a small object rather than a second function, so a caller cannot start a period and forget to ask
whether it did: the type makes it read `started`. In `recordAnswer()`, `paidNow` became `planChanged`, because the
settle can change the plan in two ways, by marking the try paid and by starting a period that was due first. Both
mean the same thing to the caller: clear the cache. The early return for a missing row stays `null`: the payment id
comes from our own rows, and 0097's guard never lets a payment be deleted.

```diff
@@ -140,12 +140,19 @@ export class BillingPaymentsService {
   // same days the checkout will. Nothing is written but a period that was due to start anyway
   async quote(choice: BillingChoice): Promise<BillingQuote> {
     this.store();
+    const tenantId = getTenantId();
     const now = new Date();
     const priced = await this.withTenant(async (tx) => {
       await asPlatform(tx);
-      const subscription = await startDuePeriod(tx, await lockSubscription(tx, getTenantId()), now);
-      return priceChoice(tx, subscription, choice, now);
+      const { subscription, started } = await startDuePeriod(
+        tx,
+        await lockSubscription(tx, tenantId),
+        now,
+      );
+      return { ...(await priceChoice(tx, subscription, choice, now)), started };
     });
+    // After the commit: the period that started changed the plan the guard reads
+    if (priced.started) await this.entitlements.invalidate([tenantId]);
     return priced.quote;
   }
 
@@ -159,7 +166,11 @@ export class BillingPaymentsService {
 
     const made = await this.withTenant(async (tx) => {
       await asPlatform(tx);
-      const subscription = await startDuePeriod(tx, await lockSubscription(tx, tenantId), now);
+      const { subscription, started } = await startDuePeriod(
+        tx,
+        await lockSubscription(tx, tenantId),
+        now,
+      );
       const priced = await priceChoice(tx, subscription, input, now);
       const { quote } = priced;
       // A coupon typed and not taken: the quote showed why, and paying without it is a new
@@ -219,14 +230,13 @@ export class BillingPaymentsService {
         }),
       );
       if (free) await settleFreePayment(tx, subscription, payment, now, this.logger);
-      return { payment, free, ...(await this.payerOf(tx, tenantId)) };
+      return { payment, free, started, ...(await this.payerOf(tx, tenantId)) };
     });
 
-    if (made.free) {
-      // After the commit: the plan may have changed this second (an upgrade covered by the credit)
-      await this.entitlements.invalidate([tenantId]);
-      return { payment: await this.answerOf(made.payment.id), url: null };
-    }
+    // After the commit: the plan may have changed this second (an upgrade covered by the credit,
+    // or a waiting period that started first)
+    if (made.free || made.started) await this.entitlements.invalidate([tenantId]);
+    if (made.free) return { payment: await this.answerOf(made.payment.id), url: null };
 
     const { payment } = made;
     // newTranId() above; the column is NULL only for method none
@@ -387,7 +397,7 @@ export class BillingPaymentsService {
         return recordAnswer(tx, tenantId, paymentId, answer, new Date(), this.logger);
       }),
     );
-    if (result?.paidNow === true) await this.entitlements.invalidate([tenantId]);
+    if (result?.planChanged === true) await this.entitlements.invalidate([tenantId]);
   }
 
   private async rowOf(tx: Transaction, paymentId: string): Promise<PaymentRow> {
```

The cache is cleared after `withTenant()` returns, that is after the commit. Clearing it inside the transaction would
let a request in between read the old row again and put the old plan back in the cache. The checkout clears it for a
started period even when it opens a gateway page: the period started in its transaction whatever happens to the
payment after. A checkout that is refused (`billing_quote_changed`, a coupon problem) throws inside the transaction,
so the period it started is rolled back and there is nothing to clear.

```diff
@@ -70,14 +70,15 @@ export class BillingSweep {
     const changed: string[] = [];
     for (const { tenantId } of due) {
       try {
-        await runWithTenant(tenantId, () =>
+        const started = await runWithTenant(tenantId, () =>
           this.withTenant(async (tx) => {
             await asPlatform(tx);
-            // Locked and read again: a checkout or a settle may have started it a moment ago
-            await startDuePeriod(tx, await lockSubscription(tx, tenantId), now);
+            // Locked and read again: a quote, a checkout or a settle may have started it a moment
+            // ago, and that request cleared the cache itself
+            return (await startDuePeriod(tx, await lockSubscription(tx, tenantId), now)).started;
           }),
         );
-        changed.push(tenantId);
+        if (started) changed.push(tenantId);
       } catch (error) {
         this.logger.error(`tenant ${tenantId}: the waiting period did not start: ${String(error)}`);
       }
@@ -112,7 +113,8 @@ export class BillingSweep {
           .limit(BATCH),
       { readOnly: true },
     );
-    const paid: string[] = [];
+    // The workspaces whose plan changed: a try paid at its last look, or a period that started
+    const changed: string[] = [];
     for (const attempt of tries) {
       if (attempt.tranId === null) continue;
       try {
@@ -128,14 +130,14 @@ export class BillingSweep {
             });
           }),
         );
-        if (result?.paidNow === true) paid.push(attempt.tenantId);
+        if (result?.planChanged === true) changed.push(attempt.tenantId);
       } catch (error) {
         this.logger.error(
           `subscription payment ${attempt.id}: the last look failed: ${String(error)}`,
         );
       }
     }
-    await this.entitlements.invalidate(paid);
+    await this.entitlements.invalidate(changed);
     return tries.length;
   }
 }
```

The sweep lists the due workspaces first, then locks each one. Between the two, a quote may have started the period
already and cleared the cache itself, so the sweep now counts and clears only the periods it started. In
`askOldTries()` the list is renamed `changed`, because a last look can also start a waiting period.

The test signs up a new workspace, pays a month in its trial, fills the cache with the trial (`planOf`), moves the
paid month's first day to a minute ago, and asks for a price:

```diff
@@ -1068,6 +1068,41 @@ describe('what goes wrong (B8)', () => {
   });
 });
 
+describe('a waiting period a request starts (decision 59)', () => {
+  it('clears the cached plan when the quote starts it, not only the sweep', async () => {
+    const jamuna = await signUp(app, {
+      companyName: 'Jamuna Textiles',
+      workspaceSlug: 'jamuna-textiles',
+      fullName: 'Nasrin Sultana',
+      email: 'nasrin@jamunatextiles.com.bd',
+      password: 'Gazipur-knit-2026',
+    });
+    const growth: Choice = { planCode: 'growth', interval: 'month', addons: [] };
+    const { checkout } = await checkoutOf(jamuna, growth);
+    await comeBack(checkout);
+    // The trial is in the cache now, and the paid month waits for its day (B1)
+    expect(await planOf(jamuna)).toMatchObject({ periodKind: 'trial', plan: null });
+
+    // Its day comes before the sweep's next run. Moved as the superuser: a payment's days may
+    // move until it is applied (decision 51)
+    await sql`
+      UPDATE subscription_payments SET starts_at = now() - interval '1 minute'
+       WHERE id = ${checkout.payment.id}`;
+    // A renewal priced from the paid month: the quote started it first
+    expect((await quoteOf(jamuna, growth)).kind).toBe('renew');
+    expect((await subscriptionOf(jamuna)).period_kind).toBe('paid');
+    // Without the cache cleared after the quote's commit, the guard would read the trial for up
+    // to 5 more minutes
+    expect(await planOf(jamuna)).toMatchObject({
+      periodKind: 'paid',
+      plan: { code: 'growth' },
+      entitlements: { features: ['feature.pos'], limits: { 'limit.users': 5 } },
+    });
+    // Nothing left for the sweep to start
+    expect((await sweep.run()).started).toBe(0);
+  });
+});
+
 describe('another workspace', () => {
   it('never sees a payment of Karim’s', async () => {
     const karimPayments = subscriptionPaymentPageSchema.parse(
```

With the quote's `invalidate()` taken out on purpose, the test fails at the plan answer (`periodKind` is still
`trial`). With it, the whole billing folder passes (71: part 5's 70 and this one).

### The API description

`pnpm test:openapi` passed. The file was generated again in part 3 (`pnpm gen:openapi`): it has part 1's seven
routes, the form body and the 303 answer of the two gateway routes, the 15 error codes and the two audit actions.
Parts 4 and 5 change no route.

### The bundle

`pnpm test:bundle-size` passed: the first load is 257.2 KB gzipped of its 260 KB budget (24a: 256.7 KB), and the
files the service worker keeps are 1,688 KB of 2,048 KB. The 0.5 KB is the 15 new error texts and their codes, which
the first load carries for every screen. The billing contracts stay in their own file, `billing-payments.ts`, which
no first-load module imports (decision 41): the app's screens that use them come in 24c, in their own chunk.

### Try it

24b has no screen (the Plan and billing page and the test payment page are 24c, B10), so it is tried with `curl`, `jq`
and `psql`. The fake gateway stands in for SSLCommerz: a `val_id` of the form `FAKE_<tran_id>_<amount>` says "paid
that much", and `FAKE_<tran_id>_FAILED` says "the bank refused it". Two new migrations, 0096 and 0097, and three new
names in `.env`.

1. Copy the three `BILLING_STORE_*` lines from `.env.example` into your `.env`. With the fake gateway any id and
   password work. Then:

   ```bash
   pnpm install
   pnpm db:migrate        # 0096 and 0097
   pnpm dev               # the API, the worker and the apps
   ```

2. In the Admin console (`http://localhost:5174`, signed in as in step 23b), publish a release with two paid plans and
   one add-on. The steps below use `growth` (৳2,000 a month, ৳20,000 a year) and `starter` (৳800 a month), and an
   add-on `extra_users`; use your own codes and prices.

3. Take a member's token from the app's requests in the browser's developer tools (the `Authorization` header), as
   the workspace's Owner, and the workspace's id from `pnpm db:psql` (`SELECT id, slug FROM tenants;`):

   ```bash
   TOKEN='<the token>'
   API=http://localhost:3000
   ```

Paying in the trial (B1):

- [ ] Ask what a month of `growth` costs:

      ```bash
      curl -s -X POST $API/billing/quote -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
        -d '{"planCode":"growth","interval":"month"}' | jq
      ```

      The answer has `"kind":"start"`, one line for the plan, `"total":"2000.0000"`, and `startsAt` is the day the
      trial ends, not today.

- [ ] Start the payment with that total, and keep the try's id from the page's address:

      ```bash
      CHECKOUT=$(curl -s -X POST $API/billing/checkout -H "Authorization: Bearer $TOKEN" \
        -H 'Content-Type: application/json' \
        -d '{"planCode":"growth","interval":"month","total":"2000.0000"}')
      echo $CHECKOUT | jq '.payment.status, .url'
      PAYMENT=$(echo $CHECKOUT | jq -r .payment.id)
      TRAN=$(echo $CHECKOUT | jq -r .url | sed -E 's/.*tranId=([A-Z0-9]+).*/\1/')
      AMOUNT=$(echo $CHECKOUT | jq -r .url | sed -E 's/.*amount=([0-9.]+).*/\1/')
      ```

      The status is `started`, and `url` is the app's `/billing/test-payment` with `tranId` and `amount` in it (the
      page itself comes in 24c). A checkout with another `total` is refused with `409 billing_quote_changed`.

- [ ] Say the bank refused it, the way SSLCommerz posts the browser back:

      ```bash
      curl -s -i -X POST $API/public/v1/billing/sslcommerz/return \
        --data-urlencode tran_id=$TRAN --data-urlencode val_id=FAKE_${TRAN}_FAILED | grep -i '^location\|^HTTP'
      curl -s $API/billing/payments/$PAYMENT -H "Authorization: Bearer $TOKEN" | jq .status
      ```

      The API answers `303` with `Location: http://localhost:5173/billing?payment=<the id>`, and the payment is
      `failed`.

- [ ] Start a new payment (the checkout above again, which gives a new `PAYMENT`, `TRAN` and `AMOUNT`), then pay it:

      ```bash
      curl -s -i -X POST $API/public/v1/billing/sslcommerz/return \
        --data-urlencode tran_id=$TRAN --data-urlencode val_id=FAKE_${TRAN}_${AMOUNT} | grep -i '^HTTP'
      curl -s $API/billing/payments/$PAYMENT -H "Authorization: Bearer $TOKEN" \
        | jq '{status, paidWith, appliedAt, startsAt, endsAt, receipt}'
      ```

      The payment is `paid`, `paidWith` is `BKASH-BKash`, `appliedAt` is `null` (its days wait for the trial to end),
      and the receipt is `OMN-2026-27-00001`. Ask again after a few seconds: `receipt.download` now has a link to the
      PDF (the worker drew it). Open it: Omnivo's placeholder name and address (B11), the plan, the month and ৳2,000.
- [ ] Mailpit (`http://localhost:8025`) has one email with the receipt attached, to you and to every other owner of
      the workspace (one email per language, decision 66).
- [ ] `curl -s $API/billing/plan -H "Authorization: Bearer $TOKEN" | jq '{status, accessEndsAt}'` still says
      `trialing`, and `accessEndsAt` is now the paid month's end (decision 52).
- [ ] Post the same form to the notice path, twice (SSLCommerz's own server does this):

      ```bash
      curl -s -X POST $API/public/v1/billing/sslcommerz/notice \
        --data-urlencode tran_id=$TRAN --data-urlencode val_id=FAKE_${TRAN}_${AMOUNT}
      ```

      Both answer `{"received":true}`. Nothing changes: the same receipt number, and no second email in Mailpit.
- [ ] A second period ahead is refused: the quote for another month of `growth` answers `409 billing_period_ahead`
      (B3).
- [ ] A JSON body on a form route is refused: the return path with `-H 'Content-Type: application/json' -d '{}'`
      answers `415 unsupported_media_type` (decision 53).

A plan that runs now, then an upgrade, a coupon and add-ons. Bring the paid month's first day to now, as the
superuser in `pnpm db:psql` (a payment's days may move until it is applied, decision 51):

```sql
UPDATE subscription_payments SET starts_at = now() - interval '1 minute' WHERE id = '<the payment id>';
```

The next quote starts it, as the worker's sweep would within 5 minutes (decision 59).

- [ ] `POST /billing/quote` with `{"planCode":"growth","interval":"year"}` answers `"kind":"upgrade"`, `startsAt`
      now, a `credit` (the unused part of the paid month, cut down to the paisa) and `total` = `subtotal` − `credit`.
      `GET /billing/plan` right after says `active` with the `growth` plan: the quote started the paid month and
      cleared the cached plan (the fix above).
- [ ] `{"planCode":"starter","interval":"month"}` answers `"kind":"downgrade"`, a `credit` of `"0"`, and `startsAt`
      is the end of the paid month (decision 42).
- [ ] Add a coupon, as the superuser:

      ```sql
      INSERT INTO plan_coupons (id, code, kind, value, duration)
      VALUES (gen_random_uuid(), 'LAUNCH20', 'percent', 20, 'first_payment');
      ```

      The yearly quote with `"couponCode":"LAUNCH20"` has `"couponProblem":"billing_coupon_used_before"` and no
      discount: the workspace has paid before, and the coupon is for the first payment only (decision 45). With
      `"couponCode":"NOPE1"` the problem is `billing_coupon_unknown`. Sign up a second workspace, and the same
      coupon takes 20% off its first quote.
- [ ] Pay the yearly upgrade (the checkout with its `total`, then the return with `FAKE_<tran>_<amount>`). The payment
      is `paid` with its `credit`, `appliedAt` is set, and `GET /billing/plan` has an `accessEndsAt` a year from now.
      Its receipt number is one more than the first one's: the failed try took no number (B7).
- [ ] `{"planCode":"growth","interval":"year","addons":[{"code":"extra_users","quantity":2}]}` answers
      `"kind":"addons"`, one line for the add-on with `"prorated":true`, and an amount for the days left of the year
      only (B5). Pay it the same way. Then in `pnpm db:psql`,
      `SELECT code, quantity FROM tenant_subscription_items WHERE tenant_id = '<the workspace id>';` shows
      `extra_users` and `2`, and the limits in `GET /billing/plan` include what the add-on gives.
- [ ] `SELECT action FROM audit_logs ORDER BY created_at DESC LIMIT 6;` lists `subscription_payment.started` and
      `subscription_payment.paid` in the workspace's own log.
- [ ] Without a store, nobody can pay: remove the three `BILLING_STORE_*` lines from `.env` and restart `pnpm dev`.
      A quote answers `503 billing_payments_off`; `GET /billing/plan` still works. Put the lines back.
- [ ] `cd apps/api && npx vitest run src/billing --maxWorkers=2`: the 71 billing tests pass.

## What comes next

- **24b.7 (on request):** the docs: `CLAUDE.md` ("A workspace's plan": paying, the store's three names, the receipt),
  `docs/system-design.bn.md` §13.4 (the payments, the add-ons, the coupons and the receipt counter, and who writes
  them), `docs/build-plan.bn.md` step ২৪ (24b done; section ৯'s line stays open until 24d), and
  `docs/vps-deploy.en.md` (the three `BILLING_STORE_*` names in both `.env` files).
- **On the servers:** the three `BILLING_STORE_*` names go into both `.env` files before the deploy that brings 24b
  (all or none; without them the pay routes answer `503 billing_payments_off`, and the rest works). Until the team has
  an SSLCommerz account, the demo keeps the fake gateway and production has no store, so nobody on production can pay
  yet. The two migrations work with the old code: they add tables and columns that the old API never reads.
- **Points left for a decision:**
  - **A real payment on the SSLCommerz sandbox (B12):** not done. Every check in this guide ran on the fake gateway.
    Once the team has a sandbox store, pay one plan on it, see the notice come in, and see the receipt, before the
    first live store goes into production's `.env`.
  - **Omnivo's own details on the receipt (B11):** `OMNIVO_SELLER` in `apps/api/src/billing/receipt-seller.ts` still
    has placeholders (name, address, phone). Fill them in before the first live payment: a receipt keeps what it was
    drawn with.
  - **The receipt's language (decisions 65 and 66):** B7 said "the workspace's language", which does not exist. The
    PDF is drawn once, in the language of the person who paid (English when they have none), and each owner gets the
    email in their own language with that one PDF. If you want the PDF in each reader's language, it means one PDF
    per language.
  - **A payment that lands nowhere (decision 54):** a payment paid after its period is over (an add-on paid after the
    plan ended, or a second period ahead paid in another tab) is recorded with its receipt but changes no date. The
    API logs it as an error; Finance puts it right in the console (24d), and refunds are not in 24b (B9).
- **24c:** the app's screens: Plan and billing (the quote, the checkout and the payments with their receipts), the
  test payment page of the fake gateway, the trial and read-only banners, the locked pages, and the plan in the
  device's copy.
