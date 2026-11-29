# Step 23a: The platform's plans, part 1 — the plans, their prices and releases, in the database and the API

> The implementation guide for "Phase 8 → Step 23", the first part, of [build-plan.bn.md](build-plan.bn.md).
> Step 23 has three parts:
>
> - **23a (this guide):** what Omnivo sells (its plans, modules and add-ons), their prices and what each one gives a
>   workspace, kept as a draft; publishing the draft as a release; the website's read of the newest release. In
>   the database and the API, with tests.
> - **23b:** the Admin console (`apps/admin`): the Omnivo team's sign-in with a second step (an authenticator
>   app), the plan screens, the preview and Publish.
> - **23c:** the website's pricing section from the API, rendered on the server, cached at the CDN and cleared on
>   Publish; the Admin console and the website on the two stacks.

> Every file in this guide was placed in a separate copy of the repo (on top of commit `342645e`, "ci cd issue
> fixed") and checked on 2026-11-29: `pnpm dedupe --check`, `pnpm build`, `pnpm format`, the three ESLint runs,
> `pnpm typecheck`, `pnpm test` (1,744, of them 724 in `packages/contracts`, 289 in `apps/api`, 281 in `apps/app`,
> 274 in `apps/shop` and 14 in `packages/auth`), `pnpm test:integration` on Testcontainers (55 files; 50 passed on the
> first run, and 5 timed out while the machine was busy: four in their setup, one test after 5 seconds; those 5 then
> passed alone, 85 of 85), `pnpm test:tenant-leak` (206 in 29 files), `pnpm boundaries`, `pnpm test:openapi` (after
> generating it again, part 5), `pnpm test:bundle-size` (first load 256.0 KB gz of 260), the app's Playwright suite on
> a computer and on a phone (498 passed and 3 skipped on purpose; 15 timed out, none of them near 23a's code, and all
> 15 passed when run again on one worker, on both projects), the PWA tests (4) and the shop's Playwright suite (50
> passed, 2 skipped). Nobody can sign in to the Admin console yet, so the API's new routes were run only by their
> tests (part 4), not by a browser.

## Goal

💳 **Prices without a deploy.** Today the website's pricing section is a file in the code
(`apps/website/src/data/plans.ts`) with placeholder prices. A price change means a commit, a review and a deploy, and
nothing ties a workspace to the price it bought. After step 23 the Omnivo team changes plans in the Admin console,
looks at a preview of the pricing page, and presses Publish; within seconds the website shows the new prices. A
price that changes never overwrites the old one: it is a new price row, so a workspace that bought the old price
(from step 24) keeps it.

23a builds the base for that: the tables, the rules and the API. Nobody can sign in to the Admin console yet (that
is 23b), so the API tests make a staff token themselves.

## Decisions

These were agreed before the code was written (2026-11-29):

1. Three guides: 23a (database and API), 23b (Admin console, staff sign-in), 23c (website and deploy).
2. The tables and routes say "plan", not "catalog". "Catalog" already means a workspace's units and categories
   (`apps/api/src/setup/seed-catalog.ts`) and the shop's Catalog menu; a third meaning would confuse every reader.
   In this guide a "product" is one thing Omnivo sells: a plan, a module or an add-on.
3. One draft, published whole. Every change goes to the draft. Publish copies the whole draft into a release: an
   unchangeable snapshot (JSON). The website reads only the newest release, so it never shows half of a change.
   Putting an earlier release back is a new release with that snapshot.
4. Prices are never edited. A changed price is a new row in `plan_prices`; old rows stay for good, so a
   subscription (step 24) can keep the exact price it bought.
5. The feature keys (`feature.pos`, `limit.users`, …) are fixed in code; the console only sets their values. Nothing
   is gated in step 23: `can()` and `limit()` come in step 24.
6. Taka only for now, by the month and by the year. The year's price is its own row; "2 months free" is worked out
   by the website.
7. The pricing card's lines (marketing words, in English and Bangla) are separate from the entitlements (values the
   code reads).
8. The team's people (staff) are users like everyone else, plus a row in `platform_staff` with one of four fixed
   roles. Their token has another audience, so a member's token never opens a staff route, and the other way round.
9. A second step at sign-in (an authenticator app) is required for staff (23b).
10. The first super admin is made by a command on the server, never by a screen (23b).
11. A database role of its own for the console (`omnivo_platform`), and an audit log of its own
    (`platform_audit_logs`), because these rows belong to no workspace.
12. Each stack has its own Admin console, behind Cloudflare Access (23c).
13. The website renders the pricing section on its server, caches it at the CDN for 5 minutes and clears the cache
    on Publish (23c).
14. Platform coupons and the list of workspaces move to step 24, where checkout and subscriptions need them.

My own decisions while writing the code are numbered from 15 and named where they apply.

<!-- PART 23a.1 -->

## Part 1: The contracts

Everything starts in `packages/contracts`: the shapes the API checks and the console and the website send and
receive. This part adds two files, changes the shape of a route definition so a route can belong to the Admin
console, and adds the new error codes with their words.

### Staff roles and what they may do

```ts
// Step 23: the Omnivo team's own people (staff) and what each of them may do in the Admin console.
//
// Staff are not workspace members. A member's roles live in the database and the workspace's owner
// edits them (roles.ts); staff roles are fixed here, in code, because they guard the whole platform
// (prices, and from step 24 every workspace's subscription). A new staff role is a code change and a
// review, never a click in the console.

// The four roles of system-design §13.3 (decision 8):
// - super_admin: everything, and the only one who may grant staff roles (from step 23b)
// - catalog_manager: the plans, their prices and what each gives, and publishing them
// - support: reads the plans now, the workspaces from step 24; never changes a price
// - finance: reads the plans now, the payments and refunds from step 24
export const STAFF_ROLES = ['super_admin', 'catalog_manager', 'support', 'finance'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

// What a staff route may ask for. Only what step 23 uses: a key nothing checks would look like a
// rule that keeps people out, and it would not (decision 5's reason, for staff too)
export const STAFF_PERMISSIONS = [
  // See the plans, their prices, the releases and the draft
  'platform.plans.read',
  // Add, change, archive and order the plans; their prices and what they give
  'platform.plans.manage',
  // Put the draft on the website, or put an earlier release back
  'platform.plans.publish',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

// Who may do what. `satisfies` checks that every role is here and every value is a real key, and
// keeps each role's own list as its type
export const STAFF_ROLE_PERMISSIONS = {
  super_admin: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  catalog_manager: ['platform.plans.read', 'platform.plans.manage', 'platform.plans.publish'],
  support: ['platform.plans.read'],
  finance: ['platform.plans.read'],
} as const satisfies Record<StaffRole, readonly StaffPermission[]>;

export function staffRoleCan(role: StaffRole, permission: StaffPermission): boolean {
  // Widened to a plain readonly list, so `includes` takes any key, not only this role's own ones
  const granted: readonly StaffPermission[] = STAFF_ROLE_PERMISSIONS[role];
  return granted.includes(permission);
}
```

A workspace's roles live in the database because each workspace's owner edits them. Staff roles are different: they
guard the whole platform, so they are fixed in code. Making someone a "catalog manager" with power over every price
should be a code change that someone reviews, not a click.

`STAFF_PERMISSIONS` has only the three keys step 23 uses. Support and Finance get only `platform.plans.read` now;
their own screens come with step 24, and a key that no route checks would look like protection without being one.

`STAFF_ROLE_PERMISSIONS` uses `as const satisfies Record<StaffRole, readonly StaffPermission[]>`. The `satisfies`
part makes TypeScript check that every role is listed and every value is a real key; `as const` keeps each list's
exact type. Without `satisfies`, a role left out of the object would only fail at run time, when that person is
refused everything.

`staffRoleCan()` copies the role's list into a variable typed `readonly StaffPermission[]` before calling
`includes`. On the narrow `as const` type, `includes` would only accept that role's own keys, so asking
`staffRoleCan('support', 'platform.plans.publish')` would not even type-check.

(Decision 15: one role per staff member, not a set. Four roles that only grow in power (support, finance, catalog
manager, super admin) do not need combining, and one role makes "who may publish" a one-line answer.)

### A route for the Admin console

```diff
@@ -1,24 +1,18 @@
 import type { z } from 'zod';
 
 import type { PermissionKey } from './permissions.js';
+import type { StaffPermission } from './platform.js';
 
 export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
 
 // একটা endpoint-এর পুরো চুক্তি: কোন method আর path, কী পাঠাতে হবে, কী ফেরত আসবে।
 // API এটা দিয়ে রুট বানায় আর যাচাই করে, app এটা দিয়ে request পাঠায়, OpenAPI এটা থেকে লেখা হয়
-export interface RouteDef {
+interface RouteBase {
   method: HttpMethod;
   // Nest আর MSW দুজনেই ":id" লেখে; OpenAPI-তে "{id}" হয়ে যায় (openapi.ts)
   path: `/${string}`;
   // OpenAPI-র এক লাইনের বিবরণ
   summary: string;
-  // 'public' = লগইন ছাড়া; বাকি সব Bearer টোকেন চায় (API-র global AuthGuard)
-  // Step 27a: 'shop' = no login either, but only the shop's own server may call it: it sends the
-  // key in SHOP_KEY_HEADER (storefront.ts), which the API checks before anything else
-  auth: 'public' | 'shop' | 'bearer';
-  // এই কাজে কোন permission লাগে। API-র @Endpoint এখান থেকেই guard বসায় (আলাদা decorator নেই, তাই
-  // চুক্তি আর পাহারা কখনো আলাদা হয় না), আর OpenAPI-তে x-permission হয়ে দেখায়। না থাকলে = শুধু লগইন
-  permission?: PermissionKey;
   status: 200 | 201 | 204;
   params?: z.ZodObject;
   // querystring-এর সব মান string হয়ে আসে — সংখ্যা হলে z.coerce লাগবে
@@ -28,6 +22,32 @@ export interface RouteDef {
   response: z.ZodType;
 }
 
+// A workspace's route, or one with no person behind it
+interface WorkspaceRouteDef extends RouteBase {
+  // 'public' = লগইন ছাড়া; বাকি সব Bearer টোকেন চায় (API-র global AuthGuard)
+  // Step 27a: 'shop' = no login either, but only the shop's own server may call it: it sends the
+  // key in SHOP_KEY_HEADER (storefront.ts), which the API checks before anything else
+  auth: 'public' | 'shop' | 'bearer';
+  // এই কাজে কোন permission লাগে। API-র @Endpoint এখান থেকেই guard বসায় (আলাদা decorator নেই, তাই
+  // চুক্তি আর পাহারা কখনো আলাদা হয় না), আর OpenAPI-তে x-permission হয়ে দেখায়। না থাকলে = শুধু লগইন
+  permission?: PermissionKey;
+  staffPermission?: never;
+}
+
+// Step 23: a route of the Admin console. 'staff' = a staff token (the admin audience, platform.ts),
+// never a workspace member's: a member's token is refused there, and a staff token everywhere else.
+// The permission is required, because every staff route guards something of the whole platform,
+// and it is a staff key, never a workspace one: a workspace role can never grant it
+interface StaffRouteDef extends RouteBase {
+  auth: 'staff';
+  staffPermission: StaffPermission;
+  permission?: never;
+}
+
+// A union, so a route can't mix the two: `permission` on a staff route, or a staff key on a
+// workspace route, is a type error where the route is written
+export type RouteDef = WorkspaceRouteDef | StaffRouteDef;
+
 // runtime-এ কিছু করে না। R extends RouteDef চুক্তির আকার যাচাই করে, আর `const` literal
 // টাইপ ('GET', '/members') ধরে রাখে — নাহলে method হয়ে যেত সাধারণ string
 export function defineRoute<const R extends RouteDef>(route: R): R {
```

Every route in Omnivo is one `RouteDef`, and the API builds its guards from it. Until now `auth` was `'public'`,
`'shop'` or `'bearer'`, with an optional workspace `permission`. A staff route needs a different kind of permission
(a staff key), and it must never take a workspace one: a workspace role could then open a staff route.

So `RouteDef` becomes a union of two shapes. `WorkspaceRouteDef` is the old shape, with `staffPermission?: never`.
`StaffRouteDef` has `auth: 'staff'`, a required `staffPermission`, and `permission?: never`. The `never` fields are
what make a mix fail: writing `permission: 'storefront.manage'` on a staff route is a type error where the route is
written, not a bug found later. The permission is required on a staff route (not optional, like a workspace
route's), because there is no staff route that "only needs a sign-in": every one of them guards something of the
whole platform.

The code that reads routes keeps working: `route.permission` on the union is `PermissionKey | undefined`, and
`RouteDef & { response: S }` (in the app's and the shop's API clients) spreads over both shapes.

### The plans

```ts
import { z } from 'zod';

import { errorCode } from './errors.js';
import { optionalText, versionSchema } from './fields.js';
import { defineRoute } from './http.js';
import { pageOf, pageQuerySchema } from './pagination.js';

// Step 23: what Omnivo sells — its plans, modules and add-ons, their prices and what each one
// gives a workspace. The Admin console edits them as a draft; "Publish" makes the draft a release
// (an unchangeable copy), and the website shows the newest release.
//
// The tables and routes say "plan", not "catalog" (decision 2): "catalog" already means a
// workspace's units and categories (apps/api/src/setup/seed-catalog.ts) and the shop's Catalog
// menu. Here "product" is one thing Omnivo sells, whatever its type.

// ---------------------------------------------------------------------------------------------
// The words

// - plan: what a workspace is on (Free, Starter, Growth). A workspace has one plan
// - module: a part of the ERP sold on its own (Payroll, later)
// - addon: more of something a plan already has (5 more users)
export const PLAN_PRODUCT_TYPES = ['plan', 'module', 'addon'] as const;
export type PlanProductType = (typeof PLAN_PRODUCT_TYPES)[number];

// Taka only for now (decision 6). The column and the field exist, so USD with Stripe is one more
// value here and in the database's check, not a new table
export const PLAN_CURRENCIES = ['BDT'] as const;
export type PlanCurrency = (typeof PLAN_CURRENCIES)[number];

// How often a price is paid. A year's price is its own row that the team types: "2 months free"
// is worked out on the website from the two, so a sale on the yearly price needs no code
export const PLAN_INTERVALS = ['month', 'year'] as const;
export type PlanInterval = (typeof PLAN_INTERVALS)[number];

// The most products the console keeps (archived ones too): a few plans and add-ons, not a shop. A
// typo loop that makes thousands is refused (plan_too_many), and every list stays one page
export const MAX_PLAN_PRODUCTS = 100;

// ---------------------------------------------------------------------------------------------
// What a product gives (entitlements)
//
// The keys are fixed here, in code; the console only sets their values (decision 5). A key the code
// does not check would let the team believe a feature is closed when it is not. From step 24,
// can(tenant, 'feature.pos') and limit(tenant, 'limit.users') read these, never a plan's name.
//
// - flag: the workspace has it or not. A row = it has it
// - limit: how many. A row with a number = that many; null = no limit. On a plan the number is the
//   whole limit; on an add-on or a module it is how many it adds to the plan's
//
// Nothing here is checked yet in step 23: gating starts in step 24. Branches have only a limit (one
// branch = no multi-branch), so there are never two ways to say the same thing.
export const PLAN_FEATURE_KEYS = [
  'feature.purchase',
  'feature.pos',
  'feature.approvals',
  'feature.storefront',
  'feature.scheduled_reports',
  'limit.users',
  'limit.branches',
  'limit.pos_registers',
  'limit.invoices_per_month',
] as const;
export type PlanFeatureKey = (typeof PLAN_FEATURE_KEYS)[number];

export const PLAN_FEATURE_KINDS = ['flag', 'limit'] as const;
export type PlanFeatureKind = (typeof PLAN_FEATURE_KINDS)[number];

// A Record, so a new key in the list above is a type error until it has its kind here
export const PLAN_FEATURE_KIND: Readonly<Record<PlanFeatureKey, PlanFeatureKind>> = {
  'feature.purchase': 'flag',
  'feature.pos': 'flag',
  'feature.approvals': 'flag',
  'feature.storefront': 'flag',
  'feature.scheduled_reports': 'flag',
  'limit.users': 'limit',
  'limit.branches': 'limit',
  'limit.pos_registers': 'limit',
  'limit.invoices_per_month': 'limit',
};

// The biggest limit a box takes: the column is an integer, and nine digits is a typo, not a plan
export const MAX_PLAN_LIMIT = 1_000_000;

export const planEntitlementSchema = z.object({
  key: z.enum(PLAN_FEATURE_KEYS),
  // null = no limit, and always null on a flag
  limit: z.number().int().min(0).max(MAX_PLAN_LIMIT).nullable(),
});
export type PlanEntitlement = z.infer<typeof planEntitlementSchema>;

// ---------------------------------------------------------------------------------------------
// The product's words, in English and Bangla (decision 7)

// English is required: the website is English today. Bangla may be empty ('' or null = show the
// English), so a new plan can go out before its translation
function localizedText(max: number) {
  return z.object({
    en: z.string().trim().min(1, errorCode('plan_text_required')).max(max),
    bn: optionalText(max),
  });
}

// The answer's side: what the API stored, without the input's trimming rules
export const localizedTextSchema = z.object({ en: z.string(), bn: z.string().nullable() });
export type LocalizedText = z.infer<typeof localizedTextSchema>;

export const PLAN_NAME_MAX = 40;
export const PLAN_AUDIENCE_MAX = 120;
export const PLAN_BULLET_MAX = 80;
export const PLAN_BADGE_MAX = 24;
// The lines on a pricing card. Twelve is already a long card; more means the card is a table
export const MAX_PLAN_BULLETS = 12;

// The code names the product in links and, from step 24, on every subscription (growth,
// payroll_addon). Lower case, digits and underscores, starting with a letter, so it is safe in a
// URL and in a log line
export const planCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, errorCode('plan_code_format'));

// ---------------------------------------------------------------------------------------------
// Prices

// Taka to the paisa, never more: a price is what a gateway charges, and no gateway takes a tenth
// of a paisa. ৳0 is a price (the Free plan); an empty box is no price for that interval
const PLAN_MONEY = /^\d{1,12}(?:\.\d{1,2})?$/;

const planPriceBoxSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || PLAN_MONEY.test(value), errorCode('money_format'))
  .transform((value) => (value === '' ? null : value))
  .nullable();

// What the form sends: one box per interval. The API turns a changed box into a new price row and
// never edits an old one (decision 4), so a subscriber keeps the price they bought
const planPricesInputSchema = z.object({ month: planPriceBoxSchema, year: planPriceBoxSchema });

// One price row, as the API answers it. Rows never change once made, so the id names one exact
// amount for good: a subscription (step 24) keeps the id it bought
export const planPriceSchema = z.object({
  id: z.uuid(),
  interval: z.enum(PLAN_INTERVALS),
  currency: z.enum(PLAN_CURRENCIES),
  amount: z.string(),
});
export type PlanPrice = z.infer<typeof planPriceSchema>;

// ---------------------------------------------------------------------------------------------
// The form

const planFieldsSchema = z.object({
  code: planCodeSchema,
  name: localizedText(PLAN_NAME_MAX),
  // The line under the name: who it is for ("For a shop or a small trader")
  audience: localizedText(PLAN_AUDIENCE_MAX),
  bullets: z.array(localizedText(PLAN_BULLET_MAX)).max(MAX_PLAN_BULLETS),
  // "Most popular" over the card; null = none
  badge: localizedText(PLAN_BADGE_MAX).nullable(),
  // The card the website draws in the brand's color (one at most is the design's idea, not a rule)
  highlight: z.boolean(),
  // Published but not on the pricing page: a plan for one client, bought by a direct link (§13.3)
  showOnWebsite: z.boolean(),
  // No price: the card says "Talk to us" (Enterprise)
  contactSales: z.boolean(),
  prices: planPricesInputSchema,
  entitlements: z.array(planEntitlementSchema).max(PLAN_FEATURE_KEYS.length),
});
type PlanFields = z.output<typeof planFieldsSchema>;

function planRules(input: PlanFields, ctx: z.RefinementCtx<PlanFields>) {
  // "Talk to us" and a price say two things: the card would show both
  if (input.contactSales) {
    for (const interval of PLAN_INTERVALS) {
      if (input.prices[interval] !== null) {
        ctx.addIssue({
          code: 'custom',
          path: ['prices', interval],
          message: errorCode('plan_price_not_allowed'),
        });
      }
    }
  } else if (input.prices.month === null && input.prices.year === null) {
    // Something sold needs a price for at least one interval. The error sits on the month's box,
    // the one most plans fill first
    ctx.addIssue({
      code: 'custom',
      path: ['prices', 'month'],
      message: errorCode('plan_price_required'),
    });
  }

  const seen = new Set<PlanFeatureKey>();
  input.entitlements.forEach((entitlement, index) => {
    // Two rows for one key: which one counts? Refused on the second row, where the person typed it
    if (seen.has(entitlement.key)) {
      ctx.addIssue({
        code: 'custom',
        path: ['entitlements', index, 'key'],
        message: errorCode('plan_entitlement_twice'),
      });
    }
    seen.add(entitlement.key);
    // A flag has no number: "POS: 5" means nothing, and step 24's can() would never read it
    if (PLAN_FEATURE_KIND[entitlement.key] === 'flag' && entitlement.limit !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['entitlements', index, 'limit'],
        message: errorCode('plan_flag_limit'),
      });
    }
  });
}

export const createPlanProductInputSchema = planFieldsSchema
  // The type is chosen once: a plan that became an add-on would change what every subscriber of it
  // has, so it is not in the update
  .extend({ type: z.enum(PLAN_PRODUCT_TYPES) })
  .superRefine(planRules);
export type CreatePlanProductInput = z.output<typeof createPlanProductInputSchema>;

export const updatePlanProductInputSchema = planFieldsSchema
  .extend({ version: versionSchema })
  .superRefine(planRules);
export type UpdatePlanProductInput = z.output<typeof updatePlanProductInputSchema>;
// The form's values: what the boxes hold before the schema checks them
export type PlanProductFormValues = z.input<typeof createPlanProductInputSchema>;

export const planVersionInputSchema = z.object({ version: versionSchema });

export const PLAN_MOVE_DIRECTIONS = ['up', 'down'] as const;
export const movePlanProductInputSchema = z.object({
  direction: z.enum(PLAN_MOVE_DIRECTIONS),
  version: versionSchema,
});

// ---------------------------------------------------------------------------------------------
// A product, as the console sees it: the draft

export const planProductSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  type: z.enum(PLAN_PRODUCT_TYPES),
  name: localizedTextSchema,
  audience: localizedTextSchema,
  bullets: z.array(localizedTextSchema),
  badge: localizedTextSchema.nullable(),
  highlight: z.boolean(),
  showOnWebsite: z.boolean(),
  contactSales: z.boolean(),
  // The draft's prices, one per interval it has, month first
  prices: z.array(planPriceSchema),
  // In PLAN_FEATURE_KEYS order
  entitlements: z.array(planEntitlementSchema),
  // The order on the pricing page, among the products that are not archived. Starts at 1
  sortOrder: z.number().int().min(1),
  // A release has had it: the code can no longer change, because links and (from step 24)
  // subscriptions name it (plan_code_locked)
  released: z.boolean(),
  archivedAt: z.iso.datetime().nullable(),
  version: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type PlanProduct = z.infer<typeof planProductSchema>;

export const PLAN_PRODUCT_VIEWS = ['current', 'archived'] as const;
export const planProductQuerySchema = z.object({
  view: z.enum(PLAN_PRODUCT_VIEWS).default('current'),
});

// One list, never paged: MAX_PLAN_PRODUCTS keeps it short. Current ones in their website order,
// archived ones newest first
export const planProductListSchema = z.object({ items: z.array(planProductSchema) });
export type PlanProductList = z.infer<typeof planProductListSchema>;

// Every price a product ever had, newest first, and where each one is now
export const planPriceHistoryRowSchema = planPriceSchema.extend({
  createdAt: z.iso.datetime(),
  createdBy: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  // The draft's price for its interval now
  draft: z.boolean(),
  // In the newest release: what the website sells now
  live: z.boolean(),
});
export const planPriceHistorySchema = z.object({ items: z.array(planPriceHistoryRowSchema) });
export type PlanPriceHistory = z.infer<typeof planPriceHistorySchema>;

// ---------------------------------------------------------------------------------------------
// Releases (decision 3)
//
// "Publish" copies the whole draft into one release: an unchangeable snapshot. The website shows
// the newest release, so it never shows half of a change. Putting an earlier release back is a new
// release with that release's snapshot; the draft does not change.

// A product in a release. Archived products are left out; hidden ones stay in (with showOnWebsite
// false), because step 24 sells them by a direct link
export const planSnapshotProductSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  type: z.enum(PLAN_PRODUCT_TYPES),
  name: localizedTextSchema,
  audience: localizedTextSchema,
  bullets: z.array(localizedTextSchema),
  badge: localizedTextSchema.nullable(),
  highlight: z.boolean(),
  showOnWebsite: z.boolean(),
  contactSales: z.boolean(),
  prices: z.array(planPriceSchema),
  entitlements: z.array(planEntitlementSchema),
});
export type PlanSnapshotProduct = z.infer<typeof planSnapshotProductSchema>;

// What the release's JSON column holds, in the website's order. `format` lets a later step change
// the shape and still read the old releases
export const planSnapshotSchema = z.object({
  format: z.literal(1),
  products: z.array(planSnapshotProductSchema),
});
export type PlanSnapshot = z.infer<typeof planSnapshotSchema>;

const staffRefSchema = z.object({ id: z.uuid(), name: z.string() });

export const PLAN_RELEASE_NOTE_MAX = 200;

export const planReleaseSummarySchema = z.object({
  id: z.uuid(),
  // 1, 2, 3…: what the console and the audit log call it ("Release 4")
  number: z.number().int().min(1),
  publishedAt: z.iso.datetime(),
  // null once that person's account is gone; the release stays
  publishedBy: staffRefSchema.nullable(),
  note: z.string().nullable(),
  // Set when the release put an earlier one back ("Release 2 again")
  restoredFrom: z.number().int().min(1).nullable(),
  products: z.number().int().min(0),
});
export type PlanReleaseSummary = z.infer<typeof planReleaseSummarySchema>;

export const planReleasePageSchema = pageOf(planReleaseSummarySchema);
export type PlanReleasePage = z.infer<typeof planReleasePageSchema>;

export const planReleaseSchema = planReleaseSummarySchema.extend({ snapshot: planSnapshotSchema });
export type PlanRelease = z.infer<typeof planReleaseSchema>;

// What changes between the release on the website and the draft, per product: what "Publish"
// would do. Worked out by the API, so the console and the confirm dialog say the same
export const PLAN_CHANGE_KINDS = ['added', 'removed', 'changed'] as const;
export type PlanChangeKind = (typeof PLAN_CHANGE_KINDS)[number];

// The fields a change names. 'order' = it moved on the pricing page
export const PLAN_CHANGE_FIELDS = [
  'code',
  'name',
  'audience',
  'bullets',
  'badge',
  'highlight',
  'showOnWebsite',
  'contactSales',
  'prices',
  'entitlements',
  'order',
] as const;
export type PlanChangeField = (typeof PLAN_CHANGE_FIELDS)[number];

export const planChangeSchema = z.object({
  productId: z.uuid(),
  code: z.string(),
  name: z.string(),
  kind: z.enum(PLAN_CHANGE_KINDS),
  // Empty on added and removed: all of it changes
  fields: z.array(z.enum(PLAN_CHANGE_FIELDS)),
  // A price that changes, from the website's to the draft's (null = none on that side), so the
  // confirm dialog can say "৳1,500 → ৳1,800 a month"
  prices: z.array(
    z.object({
      interval: z.enum(PLAN_INTERVALS),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
});
export type PlanChange = z.infer<typeof planChangeSchema>;

export const planDraftSchema = z.object({
  // The release on the website now; null before the first publish
  live: planReleaseSummarySchema.nullable(),
  snapshot: planSnapshotSchema,
  // Empty = nothing to publish
  changes: z.array(planChangeSchema),
});
export type PlanDraft = z.infer<typeof planDraftSchema>;

// `basedOn` is the live release's number the person saw when they pressed Publish (null = none
// yet). If someone published in the meantime, the API refuses (plan_release_conflict), so nobody
// publishes over a release they never saw
export const publishPlansInputSchema = z.object({
  note: optionalText(PLAN_RELEASE_NOTE_MAX),
  basedOn: z.number().int().min(1).nullable(),
});
export type PublishPlansInput = z.output<typeof publishPlansInputSchema>;

export const restorePlanReleaseInputSchema = publishPlansInputSchema;
export type RestorePlanReleaseInput = z.output<typeof restorePlanReleaseInputSchema>;

export const planReleaseQuerySchema = pageQuerySchema;

// ---------------------------------------------------------------------------------------------
// The website's side (decision 13): the newest release, as the pricing page needs it

// A product on the pricing page. No entitlements (the card's lines are the bullets) and no ids but
// the prices', which step 24's sign-up sends back
export const publicPlanSchema = z.object({
  code: z.string(),
  type: z.enum(PLAN_PRODUCT_TYPES),
  name: localizedTextSchema,
  audience: localizedTextSchema,
  bullets: z.array(localizedTextSchema),
  badge: localizedTextSchema.nullable(),
  highlight: z.boolean(),
  contactSales: z.boolean(),
  prices: z.array(planPriceSchema),
});
export type PublicPlan = z.infer<typeof publicPlanSchema>;

export const publicPlanCatalogSchema = z.object({
  // null before the first publish: the website then hides its pricing section
  release: z.number().int().min(1).nullable(),
  publishedAt: z.iso.datetime().nullable(),
  // true only for a preview: the website then never caches the page and says it is a preview
  preview: z.boolean(),
  // Only the ones shown on the website, in its order
  products: z.array(publicPlanSchema),
});
export type PublicPlanCatalog = z.infer<typeof publicPlanCatalogSchema>;

// A preview link lets the website draw the draft before it is published, for 15 minutes. The
// token goes to the API in a POST body, never in the API's address (it would land in its logs)
export const PLAN_PREVIEW_MINUTES = 15;
export const planPreviewTokenSchema = z
  .string()
  .min(20, errorCode('plan_preview_invalid'))
  .max(512, errorCode('plan_preview_invalid'));
export const planPreviewInputSchema = z.object({ token: planPreviewTokenSchema });
export const planPreviewLinkSchema = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
});
export type PlanPreviewLink = z.infer<typeof planPreviewLinkSchema>;

// ---------------------------------------------------------------------------------------------
// The routes

const idParamsSchema = z.object({ id: z.uuid() });

// The Admin console's. Under /admin, and every one 'staff': a workspace member's token never
// opens them (contracts' plans.spec.ts checks both)
export const adminPlanRoutes = {
  listProducts: defineRoute({
    method: 'GET',
    path: '/admin/plans',
    summary: "The plans, modules and add-ons: the draft's current ones in order, or the archived",
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 200,
    query: planProductQuerySchema,
    response: planProductListSchema,
  }),
  getProduct: defineRoute({
    method: 'GET',
    path: '/admin/plans/:id',
    summary: 'One product as the draft has it',
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 200,
    params: idParamsSchema,
    response: planProductSchema,
  }),
  priceHistory: defineRoute({
    method: 'GET',
    path: '/admin/plans/:id/prices',
    summary: 'Every price the product ever had, newest first',
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 200,
    params: idParamsSchema,
    response: planPriceHistorySchema,
  }),
  createProduct: defineRoute({
    method: 'POST',
    path: '/admin/plans',
    summary: 'Add a product to the draft, at the end of the order',
    auth: 'staff',
    staffPermission: 'platform.plans.manage',
    status: 201,
    body: createPlanProductInputSchema,
    response: planProductSchema,
  }),
  updateProduct: defineRoute({
    method: 'PUT',
    path: '/admin/plans/:id',
    summary: 'Change a product in the draft; a changed price is a new price row',
    auth: 'staff',
    staffPermission: 'platform.plans.manage',
    status: 200,
    params: idParamsSchema,
    body: updatePlanProductInputSchema,
    response: planProductSchema,
  }),
  moveProduct: defineRoute({
    method: 'POST',
    path: '/admin/plans/:id/move',
    summary: 'Move a product up or down the pricing page in the draft',
    auth: 'staff',
    staffPermission: 'platform.plans.manage',
    status: 200,
    params: idParamsSchema,
    body: movePlanProductInputSchema,
    response: planProductListSchema,
  }),
  archiveProduct: defineRoute({
    method: 'POST',
    path: '/admin/plans/:id/archive',
    summary: 'Take a product out of the draft; the next release leaves it out',
    auth: 'staff',
    staffPermission: 'platform.plans.manage',
    status: 200,
    params: idParamsSchema,
    body: planVersionInputSchema,
    response: planProductSchema,
  }),
  restoreProduct: defineRoute({
    method: 'POST',
    path: '/admin/plans/:id/restore',
    summary: 'Put an archived product back in the draft, at the end of the order',
    auth: 'staff',
    staffPermission: 'platform.plans.manage',
    status: 200,
    params: idParamsSchema,
    body: planVersionInputSchema,
    response: planProductSchema,
  }),
};

export const adminPlanReleaseRoutes = {
  draft: defineRoute({
    method: 'GET',
    path: '/admin/plan-draft',
    summary: 'The draft as a release would hold it, and what publishing it would change',
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 200,
    response: planDraftSchema,
  }),
  previewLink: defineRoute({
    method: 'POST',
    path: '/admin/plan-draft/preview',
    summary: 'A 15-minute token that lets the website draw the draft',
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 201,
    response: planPreviewLinkSchema,
  }),
  listReleases: defineRoute({
    method: 'GET',
    path: '/admin/plan-releases',
    summary: 'The releases, newest first',
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 200,
    query: planReleaseQuerySchema,
    response: planReleasePageSchema,
  }),
  getRelease: defineRoute({
    method: 'GET',
    path: '/admin/plan-releases/:id',
    summary: 'One release with its snapshot',
    auth: 'staff',
    staffPermission: 'platform.plans.read',
    status: 200,
    params: idParamsSchema,
    response: planReleaseSchema,
  }),
  publish: defineRoute({
    method: 'POST',
    path: '/admin/plan-releases',
    summary: 'Publish the draft as the next release; the website shows it',
    auth: 'staff',
    staffPermission: 'platform.plans.publish',
    status: 201,
    body: publishPlansInputSchema,
    response: planReleaseSummarySchema,
  }),
  restore: defineRoute({
    method: 'POST',
    path: '/admin/plan-releases/:id/restore',
    summary: "Publish an earlier release's snapshot again, as the next release",
    auth: 'staff',
    staffPermission: 'platform.plans.publish',
    status: 201,
    params: idParamsSchema,
    body: restorePlanReleaseInputSchema,
    response: planReleaseSummarySchema,
  }),
};

// The website's server calls these. Public: the prices are on the website anyway
export const publicPlanRoutes = {
  plans: defineRoute({
    method: 'GET',
    path: '/public/v1/plans',
    summary: 'The newest release, as the pricing page shows it',
    auth: 'public',
    status: 200,
    response: publicPlanCatalogSchema,
  }),
  preview: defineRoute({
    method: 'POST',
    path: '/public/v1/plans/preview',
    summary: 'The draft, as the pricing page would show it, for a preview token',
    auth: 'public',
    status: 200,
    body: planPreviewInputSchema,
    response: publicPlanCatalogSchema,
  }),
};
```

The file follows the order of the work: the words, the entitlements, the product's texts, the prices, the form, the
product as the console sees it, the releases, the website's side, then the routes.

**Types, currency and intervals.** `PLAN_CURRENCIES` has only `'BDT'` (decision 6), but it is a list already. When
USD comes with Stripe, it is one more value here and in the database's check, and every schema that uses the list
follows.

**Entitlements.** `PLAN_FEATURE_KEYS` is the fixed list of decision 5. There is no `feature.multi_branch`:
`limit.branches` already says it (a limit of 1 is "no multi-branch"), and two ways to say one thing would one day
disagree. There is no `feature.api` either, although the README's Growth plan lists API access: Omnivo has no
public API yet, so nothing could check the key. `PLAN_FEATURE_KIND` is a `Record<PlanFeatureKey, …>`, so a new key
in the list is a type error until it has its kind. A limit's `null` means "no limit"; on a plan the number is the
whole limit, on an add-on or a module it is how many it adds (step 24 adds them up).

**Texts.** `localizedText()` requires English and lets Bangla be empty (`optionalText` turns `''` into `null`). The
website is English today; if Bangla were required, a new plan could not go out before its translation. The answer's
side, `localizedTextSchema`, has no rules: what the API sends back was already checked when it was saved.

**The code.** `planCodeSchema` lower-cases and trims first, then checks `^[a-z][a-z0-9_]{1,39}$`. The code goes into
links and, from step 24, into every subscription, so it must be safe in a URL and a log line. It starts with a
letter so it never looks like a number or an id.

**Prices.** `PLAN_MONEY` allows at most 2 decimals, not the 4 that money columns hold elsewhere: a price is what a
payment gateway charges, and no gateway takes a tenth of a paisa. An empty box is `null` ("no price for this
interval"), while `'0'` is a real price (the Free plan). Keeping the two apart is the same rule as `priceSchema` in
`money.ts`.

**The form's rules.** `planRules` runs after every field is parsed:

- A "Talk to us" product with a price is refused on each priced box (`plan_price_not_allowed`): the card would show
  a price and "Talk to us" at once.
- A product that is not "Talk to us" needs a price for at least one interval (`plan_price_required`). The error goes
  on the month's box because that is the box most plans fill first, so the person sees it where they will type.
- A feature twice is refused on the second row (`plan_entitlement_twice`), the row the person just added. A flag
  with a number is refused (`plan_flag_limit`): "POS: 5" means nothing, and step 24's `can()` would never read it.

The type (plan, module or add-on) is only in the create schema. A plan that became an add-on would change what
every subscriber of it has. The test checks that a `type` sent with an update is dropped (Zod drops unknown keys),
so a client that sends one changes nothing.

`movePlanProductInputSchema` carries the version like every other change, so moving a product that someone just
changed is a `version_conflict`, not a silent reorder.

**The product as the console sees it.** `planProductSchema` is the draft. `released` says that a release has had the
product; from then on its code cannot change (`plan_code_locked`), because links and subscriptions name it.
`sortOrder` is the position on the pricing page among the products that are not archived.

The list (`planProductListSchema`) is one page, never paged: `MAX_PLAN_PRODUCTS` (100, archived ones included)
keeps it short. Paging a list of ten rows would only add code.

`planPriceHistoryRowSchema` shows every price a product ever had, with two flags: `draft` (the draft's price for its
interval now) and `live` (in the newest release: what the website sells). That is the answer to "what did Growth
cost in March?", which a support person will be asked.

**Releases.** A release's snapshot (`planSnapshotSchema`) holds every product that is not archived, in the website's
order. Hidden products (`showOnWebsite: false`) stay in it, because step 24 sells them by a direct link. `format:
z.literal(1)` is there so that a later step can change the snapshot's shape and still read the old releases: it
checks the format first.

`planChangeSchema` is what Publish would change, per product: added, removed or changed, which fields, and the
prices from and to. The API works it out (in 23a.3), so the console's list and its confirm dialog say exactly the
same thing. The prices are listed apart because a price change is the one a person must not miss ("৳1,500 → ৳1,800
a month").

`publishPlansInputSchema` has `basedOn`: the number of the release on the website when the person pressed Publish.
If someone else published in the meantime, the API refuses (`plan_release_conflict`). Without it, two people could
each publish the draft they saw, and the second would put out a release they never looked at. The same schema is
used to put an earlier release back.

**The website's side.** `publicPlanSchema` is a product as the pricing page needs it: no entitlements (the card's
lines are the bullets) and no product id. The price ids stay, because step 24's sign-up sends one back. `release:
null` means nothing was published yet, and the website then hides its pricing section. `preview: true` tells the
website never to cache the page and to say it is a preview.

The preview token goes to the API in a POST body (`publicPlans.preview`), never in the API's address. The website
gets it in its own address (`?preview=…`), which cannot be helped, but the API's logs never see it.

**The routes.** Every console route is under `/admin` and is `auth: 'staff'`. Reading needs `platform.plans.read`,
changing the draft `platform.plans.manage`, and publishing or putting a release back `platform.plans.publish`.
Asking for a preview link needs only `read`: a support person may look at what is coming. The two public routes have
no auth: the prices are on the website anyway.

### The registry, the OpenAPI document and the exports

```diff
@@ -15,6 +15,7 @@ import { journalRoutes, ledgerRoutes, openingBalanceRoutes, periodLockRoutes } f
 import { memberRoutes } from './members.js';
 import { notificationRoutes } from './notifications.js';
 import { numberSeriesRoutes } from './numbering.js';
+import { adminPlanReleaseRoutes, adminPlanRoutes, publicPlanRoutes } from './plans.js';
 import { meRoutes } from './preferences.js';
 import { reportScheduleRoutes } from './report-schedules.js';
 import { fiscalYearRoutes, reportExportRoutes, reportRoutes } from './reports.js';
@@ -175,6 +176,10 @@ type Routes = Readonly<{
   storefrontPayments: typeof storefrontPaymentRoutes;
   storefrontPayouts: typeof storefrontPayoutRoutes;
   shipping: typeof shippingRoutes;
+  // Step 23: the platform's plans. The Admin console's (auth 'staff') and the website's
+  adminPlans: typeof adminPlanRoutes;
+  adminPlanReleases: typeof adminPlanReleaseRoutes;
+  publicPlans: typeof publicPlanRoutes;
 }>;
 
 // API-র প্রতিটা endpoint এখানে। নতুন মডিউল = এখানে এক লাইন; API-র টেস্ট দেখে যে Nest-এর রুট আর
@@ -263,4 +268,7 @@ export const routes: Routes = {
   storefrontPayments: storefrontPaymentRoutes,
   storefrontPayouts: storefrontPayoutRoutes,
   shipping: shippingRoutes,
+  adminPlans: adminPlanRoutes,
+  adminPlanReleases: adminPlanReleaseRoutes,
+  publicPlans: publicPlanRoutes,
 };
```

Three new groups in the registry. The `Routes` type names each group's type on its own line (the comment above it
says why), so a group missing from either the type or the object is a type error. The API's `contract.spec.ts`
compares the registry with the routes Nest serves, so from now until part 3 that test fails: the routes are in the
contract but not served yet. That is expected.

```diff
@@ -37,22 +37,36 @@ function parameters(schema: z.ZodObject | undefined, location: 'query' | 'path')
   }));
 }
 
+// খালি array = লগইন লাগে না; নাহলে global Bearer
+// Step 27a: 'shop' routes name the shop server's key, so a reader of the document sees that they
+// are not open to everyone like the 'public' ones. Step 23: 'staff' routes name the Admin console's
+// token, a JWT like the app's but for another audience, so a member's token does not open them.
+// A Record, so a new kind of auth is a type error here until the document can say it
+const SECURITY: Readonly<Record<RouteDef['auth'], Record<string, []>[]>> = {
+  public: [],
+  shop: [{ shopKey: [] }],
+  bearer: [{ bearer: [] }],
+  staff: [{ staffBearer: [] }],
+};
+
 function operation(tag: string, name: string, route: RouteDef) {
   return {
     operationId: `${tag}.${name}`,
     tags: [tag],
     summary: route.summary,
-    // খালি array = লগইন লাগে না; নাহলে global Bearer
-    // Step 27a: 'shop' routes name the shop server's key, so a reader of the document sees that
-    // they are not open to everyone like the 'public' ones
-    security:
-      route.auth === 'public' ? [] : route.auth === 'shop' ? [{ shopKey: [] }] : [{ bearer: [] }],
+    security: SECURITY[route.auth],
     // OpenAPI-র নিজের "কোন permission" ঘর নেই; x- দিয়ে শুরু হওয়া extension যেকোনো tool মেনে নেয়।
     // description-এও লেখা, কারণ Scalar-এর মতো viewer extension দেখায় না
     ...(route.permission !== undefined && {
       description: `Requires the \`${route.permission}\` permission.`,
       'x-permission': route.permission,
     }),
+    // Step 23: a staff route's permission is a staff key (platform.ts), named apart so nobody reads
+    // it as a workspace role's
+    ...(route.staffPermission !== undefined && {
+      description: `Requires a staff role with \`${route.staffPermission}\`.`,
+      'x-staff-permission': route.staffPermission,
+    }),
     parameters: [...parameters(route.params, 'path'), ...parameters(route.query, 'query')],
     ...(route.body && {
       requestBody: {
@@ -104,6 +118,7 @@ export function buildOpenApiDocument(registry: RouteRegistry, options: OpenApiOp
         // The header's name is written out, not imported from storefront.ts: this file knows only
         // routes, and openapi.spec.ts checks that the two names agree
         shopKey: { type: 'apiKey', in: 'header', name: 'x-shop-key' },
+        staffBearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
       },
       schemas: { Problem: jsonSchema(problemSchema, 'output') },
       responses: {
```

The `security` of an operation was a chain of `? :`. With a fourth kind of auth it becomes `SECURITY`, a `Record`
keyed by `RouteDef['auth']`: a fifth kind would be a type error here until the document knows how to describe it,
where a chain would quietly give it the last branch (`bearer`). Staff routes name a scheme of their own,
`staffBearer`. On the wire it is the same "Bearer JWT", but a reader of the document must see that a member's token
does not open these routes. The staff permission is `x-staff-permission`, not `x-permission`, for the same reason.

```diff
@@ -31,6 +31,8 @@ export * from './pos.js';
 export * from './pos-returns.js';
 export * from './pos-shifts.js';
 export * from './permissions.js';
+export * from './plans.js';
+export * from './platform.js';
 export * from './preferences.js';
 export * from './price-lists.js';
 export * from './product-categories.js';
```

### The error codes and their words

```diff
@@ -858,6 +858,37 @@ export const ERROR_CODES = [
   // money out of the COD account already, so the payout is voided first
   'payout_voided',
   'receipt_paid_out',
+  // Step 23: the platform's plans (plans.ts). An English name, audience, bullet or badge left empty
+  'plan_text_required',
+  'plan_code_format',
+  'plan_code_taken',
+  // A release has had the product: links and (from step 24) subscriptions name its code
+  'plan_code_locked',
+  // Neither interval has a price, on a product that is not "Talk to us"
+  'plan_price_required',
+  // A price on a "Talk to us" product: the card would say both
+  'plan_price_not_allowed',
+  'plan_entitlement_twice',
+  // A number on a flag (POS: 5)
+  'plan_flag_limit',
+  // MAX_PLAN_PRODUCTS already, archived ones included
+  'plan_too_many',
+  // An archived product is changed or moved, or one that is not archived is restored
+  'plan_archived',
+  'plan_not_archived',
+  // Move up on the first product, or down on the last
+  'plan_move_edge',
+  // Someone published while this person looked at the draft: they reload and look again
+  'plan_release_conflict',
+  // Publishing would change nothing on the website
+  'plan_release_unchanged',
+  // A preview token that is wrong, or more than PLAN_PREVIEW_MINUTES old
+  'plan_preview_invalid',
+  // A staff route with no staff token (a member's token, or none), and a staff member whose role
+  // lacks the route's staff permission. Not permission_missing: its words send a member to the
+  // workspace's owner, and no workspace owner grants a staff role
+  'staff_only',
+  'staff_permission_missing',
 ] as const;
 
 export type ErrorCode = (typeof ERROR_CODES)[number];
```

`staff_only` and `staff_permission_missing` are new, rather than reusing `sign_in_required` and
`permission_missing`, because the words differ. `permission_missing` tells a member to ask the workspace's owner;
no workspace owner grants a staff role.

```diff
@@ -9336,6 +9336,28 @@ export const en = {
     payout_voided: 'This payout is voided and can no longer change. Reload the page.',
     receipt_paid_out:
       'A courier payout paid this COD money out to the bank. Void the payout first, then this receipt.',
+    plan_text_required: 'Type it in English. The Bangla may wait.',
+    plan_code_format:
+      'Use 2 to 40 lower-case letters, digits or underscores, starting with a letter, like growth or payroll_addon.',
+    plan_code_taken: 'Another product has this code. Pick another.',
+    plan_code_locked:
+      'This product was published, so its code can’t change: links and subscriptions name it.',
+    plan_price_required: 'Type a price for a month or a year, or tick “Talk to us”.',
+    plan_price_not_allowed:
+      'A “Talk to us” product has no price. Empty the box, or untick “Talk to us”.',
+    plan_entitlement_twice: 'This feature is in the list already. Remove one of the two.',
+    plan_flag_limit: 'This feature is on or off, so it takes no number. Empty the box.',
+    plan_too_many: 'There are 100 products already, archived ones too. Change one instead.',
+    plan_archived: 'This product is archived. Restore it first.',
+    plan_not_archived: 'This product is not archived. Reload the page.',
+    plan_move_edge: 'It can’t move that way: it is at the end already.',
+    plan_release_conflict:
+      'Someone published the plans while you were looking. Reload, check the changes again, then publish.',
+    plan_release_unchanged: 'The website shows this already, so there is nothing to publish.',
+    plan_preview_invalid: 'This preview link has ended. Make a new one in the Admin console.',
+    staff_only: 'Only the Omnivo team signs in here. Sign in with your staff account.',
+    staff_permission_missing:
+      'Your staff role can’t do this. Ask a super admin to change your role.',
   } satisfies Record<ErrorCode, string>,
   ui: {
     dataTable: {
```
```diff
@@ -8633,6 +8633,28 @@ export const bn: Messages = {
     payout_voided: 'এই পেআউট বাতিল হয়েছে, এটা আর বদলানো যায় না। পেজটা রিলোড করুন।',
     receipt_paid_out:
       'একটা কুরিয়ার পেআউট এই COD-র টাকা ব্যাংকে তুলে দিয়েছে। আগে পেআউটটা বাতিল করুন, তারপর এই রিসিট।',
+    plan_text_required: 'ইংরেজিতে লিখুন। বাংলা পরে দিলেও চলবে।',
+    plan_code_format:
+      '২ থেকে ৪০টা ছোট হাতের অক্ষর, সংখ্যা বা underscore দিন, শুরুতে অক্ষর, যেমন growth বা payroll_addon।',
+    plan_code_taken: 'আরেকটা প্রোডাক্টের এই কোড আছে। অন্য কোড দিন।',
+    plan_code_locked:
+      'এই প্রোডাক্টটা publish হয়েছে, তাই এর কোড আর বদলায় না: লিংক আর subscription এই কোড ধরে।',
+    plan_price_required: 'মাসের বা বছরের দাম দিন, নাহলে “Talk to us” টিক দিন।',
+    plan_price_not_allowed:
+      '“Talk to us” প্রোডাক্টের দাম থাকে না। ঘরটা খালি করুন, নাহলে “Talk to us” তুলে দিন।',
+    plan_entitlement_twice: 'এই ফিচারটা তালিকায় আগেই আছে। দুটোর একটা সরান।',
+    plan_flag_limit: 'এই ফিচার শুধু চালু বা বন্ধ, তাই সংখ্যা নেয় না। ঘরটা খালি করুন।',
+    plan_too_many: 'আর্কাইভ করাগুলো সহ ১০০টা প্রোডাক্ট হয়ে গেছে। নতুন না বানিয়ে একটা বদলান।',
+    plan_archived: 'এই প্রোডাক্টটা আর্কাইভ করা। আগে restore করুন।',
+    plan_not_archived: 'এই প্রোডাক্টটা আর্কাইভ করা নয়। পেজটা রিলোড করুন।',
+    plan_move_edge: 'ওদিকে আর সরানো যায় না: এটা আগে থেকেই শেষ মাথায়।',
+    plan_release_conflict:
+      'আপনি দেখার মধ্যে আরেকজন প্ল্যানগুলো publish করেছেন। রিলোড করে বদলগুলো আবার দেখুন, তারপর publish করুন।',
+    plan_release_unchanged: 'ওয়েবসাইটে এটাই দেখাচ্ছে, তাই publish করার কিছু নেই।',
+    plan_preview_invalid: 'এই preview লিংকের মেয়াদ শেষ। Admin console থেকে নতুন একটা বানান।',
+    staff_only: 'এখানে শুধু Omnivo টিম লগইন করে। আপনার staff অ্যাকাউন্ট দিয়ে লগইন করুন।',
+    staff_permission_missing:
+      'আপনার staff role দিয়ে এটা করা যায় না। একজন super admin-কে আপনার role বদলাতে বলুন।',
   },
   ui: {
     dataTable: {
```

Every error code needs its words in `en.ts` and `bn.ts`; the `satisfies Record<ErrorCode, string>` on the errors
block makes a missing one a type error. These are the only words of step 23 in the ERP's files. The console's own
words come in 23b, in a separate `@omnivo/i18n/admin` entry, so the ERP never loads them.

### Tests

```ts
import { describe, expect, it } from 'vitest';

import type { RouteDef } from './http.js';
import {
  createPlanProductInputSchema,
  PLAN_FEATURE_KEYS,
  PLAN_FEATURE_KIND,
  planCodeSchema,
  planPreviewInputSchema,
  type PlanProductFormValues,
  publishPlansInputSchema,
  updatePlanProductInputSchema,
} from './plans.js';
import {
  STAFF_PERMISSIONS,
  STAFF_ROLE_PERMISSIONS,
  STAFF_ROLES,
  staffRoleCan,
} from './platform.js';
import { routes } from './routes.js';

// The field paths and codes of a failed parse, the way the forms show them
function errorsOf(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of result.error?.issues ?? []) {
    const key = issue.path.map(String).join('.');
    errors[key] = [...(errors[key] ?? []), issue.message];
  }
  return errors;
}

// The README's Starter plan, as the console's form sends it
const STARTER: PlanProductFormValues = {
  type: 'plan',
  code: 'starter',
  name: { en: 'Starter', bn: 'স্টার্টার' },
  audience: { en: 'For a shop or a small trader', bn: '' },
  bullets: [
    { en: 'Up to 5 users', bn: '' },
    { en: 'POS counter with shifts', bn: '' },
  ],
  badge: null,
  highlight: false,
  showOnWebsite: true,
  contactSales: false,
  prices: { month: '1500', year: '15000' },
  entitlements: [
    { key: 'feature.pos', limit: null },
    { key: 'limit.users', limit: 5 },
  ],
};

describe('a product in the console', () => {
  it('takes a whole plan, and keeps an empty Bangla as null', () => {
    const parsed = createPlanProductInputSchema.parse(STARTER);
    expect(parsed.audience).toEqual({ en: 'For a shop or a small trader', bn: null });
    expect(parsed.name.bn).toBe('স্টার্টার');
    expect(parsed.prices).toEqual({ month: '1500', year: '15000' });
  });

  it('needs the English words, not the Bangla', () => {
    const result = createPlanProductInputSchema.safeParse({
      ...STARTER,
      name: { en: '  ', bn: 'স্টার্টার' },
    });
    expect(errorsOf(result)).toEqual({ 'name.en': ['plan_text_required'] });
  });

  it('takes a code in lower case, digits and underscores, starting with a letter', () => {
    expect(planCodeSchema.parse(' Payroll_Addon ')).toBe('payroll_addon');
    for (const code of ['g', '2growth', 'growth-plan', 'growth plan', 'a'.repeat(41)]) {
      expect(planCodeSchema.safeParse(code).success, code).toBe(false);
    }
  });

  it('takes ৳0 as a price and an empty box as none, to the paisa at most', () => {
    const free = createPlanProductInputSchema.parse({
      ...STARTER,
      code: 'free',
      prices: { month: '0', year: '' },
    });
    expect(free.prices).toEqual({ month: '0', year: null });
    const result = createPlanProductInputSchema.safeParse({
      ...STARTER,
      prices: { month: '1500.505', year: '-1' },
    });
    expect(errorsOf(result)).toEqual({
      'prices.month': ['money_format'],
      'prices.year': ['money_format'],
    });
  });

  it('needs a price for one interval at least, unless it says "Talk to us"', () => {
    const none = createPlanProductInputSchema.safeParse({
      ...STARTER,
      prices: { month: '', year: '' },
    });
    expect(errorsOf(none)).toEqual({ 'prices.month': ['plan_price_required'] });
    const yearOnly = createPlanProductInputSchema.safeParse({
      ...STARTER,
      prices: { month: '', year: '15000' },
    });
    expect(yearOnly.success).toBe(true);
  });

  it('takes no price on a "Talk to us" product', () => {
    const enterprise = createPlanProductInputSchema.safeParse({
      ...STARTER,
      code: 'enterprise',
      contactSales: true,
      prices: { month: '', year: '' },
    });
    expect(enterprise.success).toBe(true);
    const priced = createPlanProductInputSchema.safeParse({
      ...STARTER,
      contactSales: true,
    });
    expect(errorsOf(priced)).toEqual({
      'prices.month': ['plan_price_not_allowed'],
      'prices.year': ['plan_price_not_allowed'],
    });
  });

  it('refuses a feature twice and a number on a flag, on the row that has it', () => {
    const result = createPlanProductInputSchema.safeParse({
      ...STARTER,
      entitlements: [
        { key: 'limit.users', limit: 5 },
        { key: 'feature.pos', limit: 3 },
        { key: 'limit.users', limit: 25 },
      ],
    });
    expect(errorsOf(result)).toEqual({
      'entitlements.1.limit': ['plan_flag_limit'],
      'entitlements.2.key': ['plan_entitlement_twice'],
    });
  });

  it('takes null as no limit, and refuses a key the code does not know', () => {
    const unlimited = createPlanProductInputSchema.safeParse({
      ...STARTER,
      entitlements: [{ key: 'limit.users', limit: null }],
    });
    expect(unlimited.success).toBe(true);
    const unknown = createPlanProductInputSchema.safeParse({
      ...STARTER,
      entitlements: [{ key: 'feature.payroll', limit: null }],
    });
    expect(unknown.success).toBe(false);
  });

  it('gives every feature key its kind', () => {
    // A Record already makes this a type error; the test names the rule for a reader
    for (const key of PLAN_FEATURE_KEYS) {
      expect(PLAN_FEATURE_KIND[key]).toBe(key.startsWith('limit.') ? 'limit' : 'flag');
    }
  });

  it('never changes the type in an update, and needs the version', () => {
    expect(updatePlanProductInputSchema.safeParse(STARTER).success).toBe(false);
    const parsed = updatePlanProductInputSchema.parse({ ...STARTER, version: 3, type: 'addon' });
    // An unknown key is dropped, so a client that sends a type changes nothing
    expect('type' in parsed).toBe(false);
  });
});

describe('publishing', () => {
  it('takes an optional note and the release the person saw', () => {
    expect(publishPlansInputSchema.parse({ note: '  ', basedOn: null })).toEqual({
      note: null,
      basedOn: null,
    });
    expect(publishPlansInputSchema.safeParse({ note: null, basedOn: 0 }).success).toBe(false);
  });

  it('refuses a preview token that is not one', () => {
    const result = planPreviewInputSchema.safeParse({ token: 'short' });
    expect(errorsOf(result)).toEqual({ token: ['plan_preview_invalid'] });
  });
});

describe('staff', () => {
  it('gives each role only real keys, and only super admins and catalog managers publish', () => {
    for (const role of STAFF_ROLES) {
      for (const key of STAFF_ROLE_PERMISSIONS[role]) expect(STAFF_PERMISSIONS).toContain(key);
    }
    const publishers = STAFF_ROLES.filter((role) => staffRoleCan(role, 'platform.plans.publish'));
    expect(publishers).toEqual(['super_admin', 'catalog_manager']);
    expect(staffRoleCan('support', 'platform.plans.read')).toBe(true);
    expect(staffRoleCan('finance', 'platform.plans.manage')).toBe(false);
  });
});

describe('routes', () => {
  const registry: Record<string, Record<string, RouteDef>> = routes;
  const all = Object.values(registry).flatMap((group) => Object.values(group));

  it('puts every staff route under /admin, and only staff routes there', () => {
    // One rule both ways: a staff route outside /admin would be easy to miss in a review, and a
    // workspace route under /admin would open the console's address to a member's token
    for (const route of all) {
      expect(route.auth === 'staff', `${route.method} ${route.path}`).toBe(
        route.path.startsWith('/admin/'),
      );
    }
  });

  it('gives every staff route a staff permission and never a workspace one', () => {
    for (const route of all) {
      if (route.auth !== 'staff') continue;
      expect(STAFF_PERMISSIONS).toContain(route.staffPermission);
      expect('permission' in route).toBe(false);
    }
  });

  it('never puts the preview token in an address', () => {
    expect(routes.publicPlans.preview.method).toBe('POST');
    expect('query' in routes.publicPlans.preview).toBe(false);
  });
});
```

The tests use the README's Starter plan as the form would send it. Beyond the form's rules, three tests guard the
staff routes for the future: every staff route is under `/admin/` and every `/admin/` route is a staff route (a
workspace route under `/admin` would open the console's address to a member's token); every staff route has a staff
permission and no workspace one; and the preview token is never in an address.

```diff
@@ -34,6 +34,19 @@ describe('OpenAPI document', () => {
     expect(logout?.responses['204']).toEqual({ description: 'No content' });
   });
 
+  it("marks the Admin console's routes with the staff token and the staff permission", () => {
+    const publish = document.paths['/admin/plan-releases']?.post;
+    expect(publish?.security).toEqual([{ staffBearer: [] }]);
+    expect(publish).toMatchObject({ 'x-staff-permission': 'platform.plans.publish' });
+    expect(publish).not.toHaveProperty('x-permission');
+    expect(document.components.securitySchemes.staffBearer).toEqual({
+      type: 'http',
+      scheme: 'bearer',
+      bearerFormat: 'JWT',
+    });
+    expect(document.paths['/public/v1/plans']?.get?.security).toEqual([]);
+  });
+
   it("marks the shop server's routes with its key, and names the key's header", () => {
     expect(document.paths['/public/v1/orders']?.post?.security).toEqual([{ shopKey: [] }]);
     expect(document.paths['/public/v1/shop']?.get?.security).toEqual([]);
```

### Check

```sh
pnpm --filter @omnivo/contracts build
pnpm --filter @omnivo/contracts typecheck
pnpm --filter @omnivo/i18n typecheck
pnpm --filter @omnivo/contracts test
pnpm turbo typecheck
```

All of them pass, and so do the app's and the shop's unit tests. In `pnpm --filter @omnivo/api test`, one test
fails on purpose until part 3: `contract.spec.ts` ("serves exactly the routes in @omnivo/contracts"), because the new
routes are in the contract but not served yet. The other 283 pass.

Broken on purpose, and caught: `permission: 'storefront.manage'` on a staff route (a type error), and a missing
Bangla message (a type error in `bn.ts`).

<!-- END PART 23a.1 -->

<!-- PART 23a.2 -->

## Part 2: The database

Seven new tables, one new database role, and two migrations: `0090` is made by drizzle-kit from the schema files,
`0091` is written by hand for what drizzle cannot write (grants, a role, triggers and a deferrable key).

None of the seven tables has a `tenant_id`. Their rows belong to the platform, not to a workspace, so there is no
row-level security to write, and the coverage test (`rls-coverage.tenant-leak.int.spec.ts`) does not look at them:
it checks only tables with a `tenant_id`. The guard is a different one: **which database role may touch the table
at all**. The ERP's role (`omnivo_app`) gets nothing; the console's new role (`omnivo_platform`) gets exactly what
step 23a's routes need.

### Two small changes to part 1

```diff
@@ -254,8 +254,9 @@ export const planProductSchema = z.object({
   prices: z.array(planPriceSchema),
   // In PLAN_FEATURE_KEYS order
   entitlements: z.array(planEntitlementSchema),
-  // The order on the pricing page, among the products that are not archived. Starts at 1
-  sortOrder: z.number().int().min(1),
+  // The order on the pricing page, among the products that are not archived. Starts at 1; null
+  // once archived (an archived product has no place on the page, and restoring it puts it last)
+  sortOrder: z.number().int().min(1).nullable(),
   // A release has had it: the code can no longer change, because links and (from step 24)
   // subscriptions name it (plan_code_locked)
   released: z.boolean(),
```

An archived product has no place on the pricing page, so its `sortOrder` is now `null`. Part 1 gave every product a
number. The table showed why that does not work: the place must be unique among the products on the page, and the
only way to keep it unique while archived rows keep an old number would be to skip numbers, so "the third card"
would no longer be number 3. With `null`, archived rows never clash (two NULLs are never equal in a unique key), and
restoring a product puts it last.

```diff
@@ -39,3 +39,28 @@ export function staffRoleCan(role: StaffRole, permission: StaffPermission): bool
   const granted: readonly StaffPermission[] = STAFF_ROLE_PERMISSIONS[role];
   return granted.includes(permission);
 }
+
+// ---------------------------------------------------------------------------------------------
+// The platform's audit log (decision 11)
+//
+// What the Omnivo team did, in platform_audit_logs, apart from the workspaces' audit_logs: these
+// rows belong to no workspace, so a workspace's owner must never see them, and a staff member's
+// change must never land in a workspace's log. The same shape as a workspace's entry (audit.ts):
+// an action, the thing it was done to, and the changed fields' old and new values.
+
+// Only what step 23a writes. 23b adds the staff's own (sign-in, a role given)
+export const PLATFORM_AUDIT_ACTIONS = [
+  'plan.created',
+  'plan.updated',
+  'plan.moved',
+  'plan.archived',
+  'plan.restored',
+  'plan_release.published',
+  'plan_release.restored',
+  // Who could see the draft before it was published, and until when
+  'plan_preview.created',
+] as const;
+export type PlatformAuditAction = (typeof PLATFORM_AUDIT_ACTIONS)[number];
+
+export const PLATFORM_AUDIT_ENTITY_TYPES = ['plan', 'plan_release', 'plan_preview'] as const;
+export type PlatformAuditEntityType = (typeof PLATFORM_AUDIT_ENTITY_TYPES)[number];
```

The platform's audit log needs its own list of actions and things, like `AUDIT_ACTIONS` for a workspace. They are
separate lists, not more values in `AUDIT_ACTIONS`: a workspace's audit screen reads that list, and a staff action
must never look like something that happened inside a workspace. Only what 23a writes is in it. `plan_preview.created`
is there because a preview link shows prices before they are public: the log says who made one and when.

```diff
@@ -152,9 +152,11 @@ describe('a product in the console', () => {
     expect(unknown.success).toBe(false);
   });
 
-  it('gives every feature key its kind', () => {
-    // A Record already makes this a type error; the test names the rule for a reader
+  it('names every feature key by its kind, as the database checks it', () => {
+    // feature.* is a flag and limit.* a limit: plan_entitlements' checks (migration 0090) read the
+    // kind from the prefix, so a key that broke the rule could not be saved at all
     for (const key of PLAN_FEATURE_KEYS) {
+      expect(key).toMatch(/^(feature|limit)\.[a-z][a-z0-9_]*$/);
       expect(PLAN_FEATURE_KIND[key]).toBe(key.startsWith('limit.') ? 'limit' : 'flag');
     }
   });
```

The test now also checks that every feature key starts with `feature.` or `limit.`. The database reads the kind from
that prefix (below), so a key named any other way could not be saved at all. Before this, a key like `pos.enabled`
would have passed the test as a flag.

### The plans

```ts
import {
  MAX_PLAN_BULLETS,
  MAX_PLAN_LIMIT,
  PLAN_AUDIENCE_MAX,
  PLAN_BADGE_MAX,
  PLAN_CURRENCIES,
  PLAN_INTERVALS,
  PLAN_NAME_MAX,
  PLAN_PRODUCT_TYPES,
  PLAN_RELEASE_NOTE_MAX,
  type LocalizedText,
  type PlanFeatureKey,
  type PlanSnapshot,
} from '@omnivo/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';

// Step 23a: what Omnivo sells — its plans, modules and add-ons ("products"), their prices, what
// each one gives a workspace, and the releases the website shows (decisions 2–7).
//
// No tenant_id anywhere here: these rows belong to the platform, not to a workspace, so there is
// no row-level security to write. They are guarded by grants instead: migration 0091 takes every
// right on them away from omnivo_app (the ERP's role) and gives the console's role,
// omnivo_platform, only the rights its routes need. A bug in a workspace's screen therefore
// cannot read or change a price, and a bug in the console cannot touch a workspace.

// A list from the contracts as SQL. Written by code only, never by a person, so sql.raw is safe
// here (as in storefront-payouts.ts). Numbers go in the same way: a parameter ($1) is not allowed
// in a CHECK, and a limit changed in the contracts then makes drizzle-kit write the new check
function sqlList(values: readonly string[]): SQL {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}
function sqlNumber(value: number): SQL {
  return sql.raw(String(value));
}

// English is required and trimmed by the schema (localizedText); Bangla is NULL when empty, never
// ''. The checks repeat the contract's lengths so a bug in the API cannot store a 10,000-letter
// name that the console's form could then never save again
function requiredText(column: AnyPgColumn, max: number): SQL {
  return sql`char_length(${column}) BETWEEN 1 AND ${sqlNumber(max)}`;
}
function optionalText(column: AnyPgColumn, max: number): SQL {
  return sql`${column} IS NULL OR char_length(${column}) BETWEEN 1 AND ${sqlNumber(max)}`;
}

export const planProducts = pgTable(
  'plan_products',
  {
    // Never deleted: from step 24 a subscription names it. A product the team stops selling is
    // archived (archived_at), and the next release leaves it out
    id: baseColumns().id,
    // The name in links and on every subscription. Unique over archived ones too: an old
    // subscription to "growth" must never point at a new product of that name. Fixed once a
    // release had it (released_at, 0091's guard)
    code: text('code').notNull(),
    // Chosen once (0091's guard, and the column is not in omnivo_platform's UPDATE grant)
    type: text('type', { enum: PLAN_PRODUCT_TYPES }).notNull(),
    // The card's words, one column per language: the checks can then refuse an empty English name,
    // which a JSON object { en, bn } would let through
    nameEn: text('name_en').notNull(),
    nameBn: text('name_bn'),
    audienceEn: text('audience_en').notNull(),
    audienceBn: text('audience_bn'),
    // The card's lines, in their order, each { en, bn }. JSON, not a table of its own: the list is
    // always read and written whole, and nothing ever looks for one line
    bullets: jsonb('bullets').$type<LocalizedText[]>().notNull().default([]),
    // "Most popular" over the card. NULL = no badge; a Bangla badge needs the English one
    badgeEn: text('badge_en'),
    badgeBn: text('badge_bn'),
    highlight: boolean('highlight').notNull().default(false),
    showOnWebsite: boolean('show_on_website').notNull().default(true),
    contactSales: boolean('contact_sales').notNull().default(false),
    // The draft's price for each interval: a pointer to one row of plan_prices, never an amount.
    // A changed price is a new row and the pointer moves (decision 4); NULL = no price for that
    // interval. The foreign keys below make sure the row is this product's own; 0091's trigger
    // makes sure it is for this interval
    monthPriceId: uuid('month_price_id'),
    yearPriceId: uuid('year_price_id'),
    // The place on the pricing page, 1, 2, 3… among the products that are not archived. NULL once
    // archived. Unique, but checked at the end of each statement, not after each row (0091), so
    // one UPDATE can swap two products or close the gap an archived one left
    sortOrder: integer('sort_order'),
    // When a release first had it. From then on the code is fixed (plan_code_locked)
    releasedAt: timestamp('released_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    // Staff users, without a foreign key, like audit_logs.actor_user_id: the product stays when
    // that person's account goes
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    unique('plan_products_code_key').on(table.code),
    // (id, month_price_id) → plan_prices (product_id, id): the price must be this product's own,
    // not another product's. A NULL price id skips the check (MATCH SIMPLE): no price, nothing to
    // check
    foreignKey({
      name: 'plan_products_month_price_fk',
      columns: [table.id, table.monthPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    foreignKey({
      name: 'plan_products_year_price_fk',
      columns: [table.id, table.yearPriceId],
      foreignColumns: [planPrices.productId, planPrices.id],
    }),
    check('plan_products_type_check', sql`${table.type} IN (${sqlList(PLAN_PRODUCT_TYPES)})`),
    // The contract's planCodeSchema, after its lower-casing
    check('plan_products_code_check', sql`${table.code} ~ '^[a-z][a-z0-9_]{1,39}$'`),
    check('plan_products_name_en_check', requiredText(table.nameEn, PLAN_NAME_MAX)),
    check('plan_products_name_bn_check', optionalText(table.nameBn, PLAN_NAME_MAX)),
    check('plan_products_audience_en_check', requiredText(table.audienceEn, PLAN_AUDIENCE_MAX)),
    check('plan_products_audience_bn_check', optionalText(table.audienceBn, PLAN_AUDIENCE_MAX)),
    check('plan_products_badge_en_check', optionalText(table.badgeEn, PLAN_BADGE_MAX)),
    check(
      'plan_products_badge_bn_check',
      sql`(${optionalText(table.badgeBn, PLAN_BADGE_MAX)}) AND (${table.badgeEn} IS NOT NULL OR ${table.badgeBn} IS NULL)`,
    ),
    // Only the list's shape: each line's words are the API's (the schema checked them)
    check(
      'plan_products_bullets_check',
      sql`jsonb_typeof(${table.bullets}) = 'array' AND jsonb_array_length(${table.bullets}) <= ${sqlNumber(MAX_PLAN_BULLETS)}`,
    ),
    // "Talk to us" has no price (plan_price_not_allowed). The other half of the rule ("anything
    // else needs a price") cannot be a check: a new product is saved before its prices, because
    // each price points at its product
    check(
      'plan_products_contact_sales_check',
      sql`NOT ${table.contactSales} OR (${table.monthPriceId} IS NULL AND ${table.yearPriceId} IS NULL)`,
    ),
    // A place on the page (1 or more) exactly while not archived. "IS NOT NULL" is needed: NULL >= 1
    // is NULL, not false, and a CHECK lets NULL through
    check(
      'plan_products_sort_order_check',
      sql`(${table.archivedAt} IS NULL AND ${table.sortOrder} IS NOT NULL AND ${table.sortOrder} >= 1) OR (${table.archivedAt} IS NOT NULL AND ${table.sortOrder} IS NULL)`,
    ),
  ],
);

// Every price a product ever had. A row is never changed and never deleted (0091's trigger, and
// omnivo_platform may only INSERT): from step 24 a subscription keeps the id of the price it
// bought, and that id must mean the same amount for good
export const planPrices = pgTable(
  'plan_prices',
  {
    id: baseColumns().id,
    productId: uuid('product_id')
      .notNull()
      .references((): AnyPgColumn => planProducts.id),
    interval: text('interval', { enum: PLAN_INTERVALS }).notNull(),
    // Taka only for now (decision 6); the column is here so USD is one more value in the check
    currency: text('currency', { enum: PLAN_CURRENCIES }).notNull().default('BDT'),
    // numeric(19,4) like every amount in Omnivo, and a check for the paisa: a price is what a
    // gateway charges, so a third decimal is refused here instead of being rounded away
    amount: numeric('amount', { precision: 19, scale: 4 }).notNull(),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
  },
  (table) => [
    // The target of plan_products' two price keys: a product can only point at its own prices
    unique('plan_prices_product_id_key').on(table.productId, table.id),
    // The price history: one product's rows, newest first (keyset on created_at, id)
    index('plan_prices_product_created_idx').on(table.productId, table.createdAt, table.id),
    check('plan_prices_interval_check', sql`${table.interval} IN (${sqlList(PLAN_INTERVALS)})`),
    check('plan_prices_currency_check', sql`${table.currency} IN (${sqlList(PLAN_CURRENCIES)})`),
    check(
      'plan_prices_amount_check',
      sql`${table.amount} >= 0 AND ${table.amount} < 1000000000000 AND ${table.amount} = round(${table.amount}, 2)`,
    ),
  ],
);

// What a product gives (decision 5): one row per feature key it has. Draft data: the API replaces
// a product's rows whole when the product is saved. A release copies them into its snapshot, so a
// change here never changes what the website or (from step 24) a subscriber already has
export const planEntitlements = pgTable(
  'plan_entitlements',
  {
    productId: uuid('product_id')
      .notNull()
      .references(() => planProducts.id),
    // A key from PLAN_FEATURE_KEYS. Not a check of the list: a key is added in code, and a check
    // would need a migration for each one. The check below holds the keys' naming rule instead
    featureKey: text('feature_key').$type<PlanFeatureKey>().notNull(),
    // A limit's number; NULL = no limit, and always NULL on a flag. "limit" is an SQL word
    limitValue: integer('limit_value'),
  },
  (table) => [
    // One row per key (plan_entitlement_twice, held by the database too)
    primaryKey({ name: 'plan_entitlements_pkey', columns: [table.productId, table.featureKey] }),
    // The prefix says the kind: feature.* is a flag, limit.* a limit (contracts' plans.spec.ts
    // checks that PLAN_FEATURE_KIND follows it). So the database can refuse a flag with a number
    check(
      'plan_entitlements_key_check',
      sql`${table.featureKey} ~ '^(feature|limit)\\.[a-z][a-z0-9_]*$'`,
    ),
    check(
      'plan_entitlements_limit_check',
      sql`(${table.featureKey} LIKE 'feature.%' AND ${table.limitValue} IS NULL) OR (${table.featureKey} LIKE 'limit.%' AND (${table.limitValue} IS NULL OR ${table.limitValue} BETWEEN 0 AND ${sqlNumber(MAX_PLAN_LIMIT)}))`,
    ),
  ],
);

// A release: the whole draft as one unchangeable snapshot (decision 3). The website shows the
// one with the highest number. Never changed and never deleted (0091's trigger)
export const planReleases = pgTable(
  'plan_releases',
  {
    id: baseColumns().id,
    // 1, 2, 3… with no gap: 0091's trigger allows only the next number, so two people publishing
    // at once both ask for the same one, and the unique key refuses the second
    number: integer('number').notNull(),
    // What the website draws: every product that was not archived, in the page's order
    snapshot: jsonb('snapshot').$type<PlanSnapshot>().notNull(),
    note: text('note'),
    // Set when this release put an earlier one back: that release's number
    restoredFrom: integer('restored_from'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
    // A staff user, without a foreign key (see plan_products.created_by)
    publishedBy: uuid('published_by'),
  },
  (table) => [
    unique('plan_releases_number_key').on(table.number),
    foreignKey({
      name: 'plan_releases_restored_from_fk',
      columns: [table.restoredFrom],
      foreignColumns: [table.number],
    }),
    check('plan_releases_number_check', sql`${table.number} >= 1`),
    // Only an earlier release can be put back
    check('plan_releases_restored_from_check', sql`${table.restoredFrom} < ${table.number}`),
    check('plan_releases_note_check', optionalText(table.note, PLAN_RELEASE_NOTE_MAX)),
    // The snapshot's outer shape. The products are checked by the API's planSnapshotSchema when it
    // makes one; the format lets a later step read an older shape. coalesce: a missing key gives
    // NULL, and a CHECK lets NULL through, so { "format": 1 } alone would pass without it
    check(
      'plan_releases_snapshot_check',
      sql`coalesce(${table.snapshot} ->> 'format', '') = '1' AND coalesce(jsonb_typeof(${table.snapshot} -> 'products'), '') = 'array'`,
    ),
  ],
);

// A preview link (PLAN_PREVIEW_MINUTES): the website may draw the draft for whoever holds the
// token, until it ends. Only the token's SHA-256 is kept, like a share link's: a database dump
// opens no preview. A row, not a signed token, so no new secret goes into the two .env files, and
// a link can be ended by deleting its row. The API deletes the ended ones when it makes a new one
export const planPreviewTokens = pgTable(
  'plan_preview_tokens',
  {
    id: baseColumns().id,
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
  },
  (table) => [
    unique('plan_preview_tokens_token_hash_key').on(table.tokenHash),
    check('plan_preview_tokens_expires_check', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);
```

**`sqlList()` and `sqlNumber()`.** A `CHECK` cannot hold a query parameter (`$1`), so the lists and the lengths from
the contracts go into the SQL as text with `sql.raw`. That is safe only because code writes these values, never a
person. The gain is that the database follows the contracts: when `PLAN_NAME_MAX` changes, `drizzle-kit generate`
sees a different check and writes the migration by itself.

**One column per language.** `name_en` and `name_bn`, not one JSON column `name: { en, bn }`. With columns, the
database can refuse an empty English name and a name longer than the form allows. A JSON object would accept
`{ "en": "" }`, or a typo like `{ "eng": "Growth" }`, without a word. Bangla is `NULL` when empty, never `''`
(`optionalText` in the contracts turns `''` into `null`), and the check refuses `''`, so "no Bangla" has one spelling.
The Bangla badge needs the English one: a card with only a Bangla badge would show no badge on the English website.

**The bullets are JSON.** A pricing card's lines are always read and written as one list, in order, and nothing ever
looks for one line. A table of its own would add a join and an order column for no gain. The check holds only the
shape (an array of at most 12): the words of each line were checked by the schema.

**The prices are pointers.** `month_price_id` and `year_price_id` point at one row each of `plan_prices`; the
product never holds an amount. Changing a price means a new row and moving the pointer (decision 4). `NULL` means
no price for that interval. Each pointer has a two-column foreign key, `(id, month_price_id)` →
`plan_prices (product_id, id)`, so a product can only point at its **own** prices. A one-column key on
`month_price_id` alone would let a bug point Starter at Growth's price. When the pointer is `NULL`, the key is not
checked (Postgres's default, `MATCH SIMPLE`), which is exactly "no price". The other half, "a month pointer points at
a month price", cannot be a foreign key (a key compares columns, not a column with the word `'month'`), so a
trigger in `0091` holds it.

The two tables point at each other: a product points at its prices, a price at its product. In TypeScript this is
the `(): AnyPgColumn => planProducts.id` on `plan_prices.product_id`. Without the return type, TypeScript would
have to know `planProducts`' type to work out `planPrices`' type and the other way round, and it stops with "implicitly
has type any because it references itself".

**What no check can say.** "A product that is not 'Talk to us' needs a price" is the contract's rule
(`plan_price_required`), not a check. A new product is saved before its prices exist (a price needs its product's id
first), so for one moment every new product has no price. The other direction, "Talk to us has no price", is a check
(`plan_products_contact_sales_check`): it can never be true for a moment.

**The place on the page.** `sort_order` is `NULL` exactly while the product is archived. The check is written out
with `IS NOT NULL`, and the comment says why: `NULL >= 1` is `NULL`, not false, and a `CHECK` lets `NULL` through.
The first version of this check did not have it, and the database test below found that a product on the page could
lose its place. The unique key on `sort_order` is in `0091`, not here: it must be deferrable (see below), and drizzle
cannot write that.

**`released_at`.** When a release first had the product. From then on its code is fixed (a trigger in `0091`),
because links and, from step 24, subscriptions name it. A column, not a search of every release's JSON for the
product's id: the console asks "may the code change?" on every save.

**`created_by` and the other staff columns have no foreign key**, like `audit_logs.actor_user_id`: a product, a price
or a release stays when the person who made it leaves. The API joins `users` for the name and shows nothing when the
account is gone (`createdBy: null` in the contract).

**`plan_prices`.** `numeric(19, 4)` like every amount in Omnivo, plus a check that the amount has at most two
decimals. The column type alone (`numeric(14, 2)`) would round `1.005` to `1.01` without a word; the check refuses it
instead. The upper bound (`< 1000000000000`) is the contract's 12 digits. The currency column exists although its
only value is `'BDT'` (decision 6): adding USD is one more value in the list, not a new column on a table full of rows.
The unique key `(product_id, id)` looks pointless (the id is unique already), but a foreign key must point at a unique
key with exactly its columns: it is the target of the products' two price keys.

**`plan_entitlements`.** One row per feature key a product has, with the primary key `(product_id, feature_key)`, so
"the same key twice" (`plan_entitlement_twice`) is refused by the database too. The column is `limit_value` because
`limit` is an SQL word. There is no check against the list of keys: keys are added in code (decision 5), and a check
would need a migration for every new key. The check holds the keys' naming rule instead: `feature.*` is a flag and
must have no number, `limit.*` is a limit with a number from 0 to `MAX_PLAN_LIMIT` or `NULL` (no limit). That is why
part 1's test now checks the prefix of every key. These rows are draft data: the API replaces a product's rows whole
on every save. A release copies them into its snapshot, so a change here never changes what the website shows.

**`plan_releases`.** The number has no gap and only goes up (a trigger in `0091`). `restored_from` points at the
release that was put back, by number (a foreign key to the unique `number`), and must be smaller than the release's
own number: only an earlier release can be put back. The snapshot check is written with `coalesce`, for the same NULL
reason as the place on the page: `snapshot ->> 'format'` is `NULL` when the key is missing, and `NULL = '1'` is
`NULL`, which a `CHECK` accepts. The test below found that `{ "format": 1 }` with no products passed the first version.

**`plan_preview_tokens`.** A row per preview link, holding only the SHA-256 of the token, like share links and
invitations: a copy of the database opens no preview. A row, not a signed token (an HMAC with a secret), for two
reasons: a signed token needs a new secret in both servers' `.env` files, and it cannot be ended early, while a row
can be deleted. The table stays small because the API deletes the ended rows whenever it makes a new one (part 3).

### The staff and their log

```ts
import {
  STAFF_ROLES,
  type AuditChanges,
  type PlatformAuditAction,
  type PlatformAuditEntityType,
} from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { check, index, inet, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { baseColumns } from '../base-columns.js';
import { users } from './users.js';

// Step 23: the Omnivo team's own people (staff) and what they did. Like plans.ts, no tenant_id
// and no row-level security: migration 0091 closes both tables to omnivo_app and opens them to
// omnivo_platform only.

// A staff member is a user like everyone else (one email, one password, one sign-in) plus this
// row (decision 8). No row = not staff, whatever the person's workspaces say. One role each
// (decision 15). Step 23a only reads it; 23b's server command adds the first super admin
export const platformStaff = pgTable(
  'platform_staff',
  {
    // The account goes, the role goes with it
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: STAFF_ROLES }).notNull(),
    createdAt: baseColumns().createdAt,
    createdBy: baseColumns().createdBy,
    updatedAt: baseColumns().updatedAt,
    updatedBy: baseColumns().updatedBy,
    version: baseColumns().version,
  },
  (table) => [
    // The list from the contracts, as SQL (sql.raw is safe: code writes it, never a person)
    check(
      'platform_staff_role_check',
      sql`${table.role} IN (${sql.raw(STAFF_ROLES.map((role) => `'${role}'`).join(', '))})`,
    ),
  ],
);

// What a staff member changed, in the shape of a workspace's entry (audit_logs): the action, the
// thing it was done to, and the changed fields' old and new values. Append-only: omnivo_platform
// may INSERT and SELECT, nothing else (0091), so a row says for good who did what
export const platformAuditLogs = pgTable(
  'platform_audit_logs',
  {
    id: baseColumns().id,
    // NULL when no person did it (23b's server command). No foreign key, as in audit_logs: the
    // row records what happened, and stays when the account goes
    actorUserId: uuid('actor_user_id'),
    action: text('action').$type<PlatformAuditAction>().notNull(),
    entityType: text('entity_type').$type<PlatformAuditEntityType>().notNull(),
    entityId: uuid('entity_id').notNull(),
    payload: jsonb('payload').$type<{ changes: AuditChanges }>(),
    requestId: text('request_id'),
    ipAddress: inet('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Newest first, keyset on (created_at, id)
    index('platform_audit_logs_created_id_idx').on(table.createdAt, table.id),
    // One thing's history ("who changed Growth's price?")
    index('platform_audit_logs_entity_idx').on(
      table.entityType,
      table.entityId,
      table.createdAt,
      table.id,
    ),
  ],
);
```

`platform_staff` has the user's id as its primary key: one row per person, one role each (decision 15). When the
account is deleted, the row goes with it (`onDelete: 'cascade'`): a role without a person is a door nobody watches.
23a only reads this table (the guard asks for the role); 23b's server command adds the first super admin.

`platform_audit_logs` has the shape of a workspace's `audit_logs` without the workspace and the device. Its two
indexes are the two questions it answers: "what happened last" (newest first, keyset on `created_at, id`) and "what
happened to this one" (`entity_type, entity_id`). It is append-only by its grants, as `audit_logs` is.

```diff
@@ -59,3 +59,5 @@ export * from './storefront-coupons.js';
 export * from './storefront-payments.js';
 export * from './storefront-shipping.js';
 export * from './storefront-payouts.js';
+export * from './platform.js';
+export * from './plans.js';
```

### The migrations

```sql
CREATE TABLE "platform_audit_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"payload" jsonb,
	"request_id" text,
	"ip_address" "inet",
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_staff" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "platform_staff_role_check" CHECK ("platform_staff"."role" IN ('super_admin', 'catalog_manager', 'support', 'finance'))
);
--> statement-breakpoint
CREATE TABLE "plan_entitlements" (
	"product_id" uuid NOT NULL,
	"feature_key" text NOT NULL,
	"limit_value" integer,
	CONSTRAINT "plan_entitlements_pkey" PRIMARY KEY("product_id","feature_key"),
	CONSTRAINT "plan_entitlements_key_check" CHECK ("plan_entitlements"."feature_key" ~ '^(feature|limit)\.[a-z][a-z0-9_]*$'),
	CONSTRAINT "plan_entitlements_limit_check" CHECK (("plan_entitlements"."feature_key" LIKE 'feature.%' AND "plan_entitlements"."limit_value" IS NULL) OR ("plan_entitlements"."feature_key" LIKE 'limit.%' AND ("plan_entitlements"."limit_value" IS NULL OR "plan_entitlements"."limit_value" BETWEEN 0 AND 1000000)))
);
--> statement-breakpoint
CREATE TABLE "plan_preview_tokens" (
	"id" uuid PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "plan_preview_tokens_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "plan_preview_tokens_expires_check" CHECK ("plan_preview_tokens"."expires_at" > "plan_preview_tokens"."created_at")
);
--> statement-breakpoint
CREATE TABLE "plan_prices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"product_id" uuid NOT NULL,
	"interval" text NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "plan_prices_product_id_key" UNIQUE("product_id","id"),
	CONSTRAINT "plan_prices_interval_check" CHECK ("plan_prices"."interval" IN ('month', 'year')),
	CONSTRAINT "plan_prices_currency_check" CHECK ("plan_prices"."currency" IN ('BDT')),
	CONSTRAINT "plan_prices_amount_check" CHECK ("plan_prices"."amount" >= 0 AND "plan_prices"."amount" < 1000000000000 AND "plan_prices"."amount" = round("plan_prices"."amount", 2))
);
--> statement-breakpoint
CREATE TABLE "plan_products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"type" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text,
	"audience_en" text NOT NULL,
	"audience_bn" text,
	"bullets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"badge_en" text,
	"badge_bn" text,
	"highlight" boolean DEFAULT false NOT NULL,
	"show_on_website" boolean DEFAULT true NOT NULL,
	"contact_sales" boolean DEFAULT false NOT NULL,
	"month_price_id" uuid,
	"year_price_id" uuid,
	"sort_order" integer,
	"released_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "plan_products_code_key" UNIQUE("code"),
	CONSTRAINT "plan_products_type_check" CHECK ("plan_products"."type" IN ('plan', 'module', 'addon')),
	CONSTRAINT "plan_products_code_check" CHECK ("plan_products"."code" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "plan_products_name_en_check" CHECK (char_length("plan_products"."name_en") BETWEEN 1 AND 40),
	CONSTRAINT "plan_products_name_bn_check" CHECK ("plan_products"."name_bn" IS NULL OR char_length("plan_products"."name_bn") BETWEEN 1 AND 40),
	CONSTRAINT "plan_products_audience_en_check" CHECK (char_length("plan_products"."audience_en") BETWEEN 1 AND 120),
	CONSTRAINT "plan_products_audience_bn_check" CHECK ("plan_products"."audience_bn" IS NULL OR char_length("plan_products"."audience_bn") BETWEEN 1 AND 120),
	CONSTRAINT "plan_products_badge_en_check" CHECK ("plan_products"."badge_en" IS NULL OR char_length("plan_products"."badge_en") BETWEEN 1 AND 24),
	CONSTRAINT "plan_products_badge_bn_check" CHECK (("plan_products"."badge_bn" IS NULL OR char_length("plan_products"."badge_bn") BETWEEN 1 AND 24) AND ("plan_products"."badge_en" IS NOT NULL OR "plan_products"."badge_bn" IS NULL)),
	CONSTRAINT "plan_products_bullets_check" CHECK (jsonb_typeof("plan_products"."bullets") = 'array' AND jsonb_array_length("plan_products"."bullets") <= 12),
	CONSTRAINT "plan_products_contact_sales_check" CHECK (NOT "plan_products"."contact_sales" OR ("plan_products"."month_price_id" IS NULL AND "plan_products"."year_price_id" IS NULL)),
	CONSTRAINT "plan_products_sort_order_check" CHECK (("plan_products"."archived_at" IS NULL AND "plan_products"."sort_order" IS NOT NULL AND "plan_products"."sort_order" >= 1) OR ("plan_products"."archived_at" IS NOT NULL AND "plan_products"."sort_order" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "plan_releases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"note" text,
	"restored_from" integer,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by" uuid,
	CONSTRAINT "plan_releases_number_key" UNIQUE("number"),
	CONSTRAINT "plan_releases_number_check" CHECK ("plan_releases"."number" >= 1),
	CONSTRAINT "plan_releases_restored_from_check" CHECK ("plan_releases"."restored_from" < "plan_releases"."number"),
	CONSTRAINT "plan_releases_note_check" CHECK ("plan_releases"."note" IS NULL OR char_length("plan_releases"."note") BETWEEN 1 AND 200),
	CONSTRAINT "plan_releases_snapshot_check" CHECK (coalesce("plan_releases"."snapshot" ->> 'format', '') = '1' AND coalesce(jsonb_typeof("plan_releases"."snapshot" -> 'products'), '') = 'array')
);
--> statement-breakpoint
ALTER TABLE "platform_staff" ADD CONSTRAINT "platform_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_entitlements" ADD CONSTRAINT "plan_entitlements_product_id_plan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_product_id_plan_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."plan_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_products" ADD CONSTRAINT "plan_products_month_price_fk" FOREIGN KEY ("id","month_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_products" ADD CONSTRAINT "plan_products_year_price_fk" FOREIGN KEY ("id","year_price_id") REFERENCES "public"."plan_prices"("product_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_releases" ADD CONSTRAINT "plan_releases_restored_from_fk" FOREIGN KEY ("restored_from") REFERENCES "public"."plan_releases"("number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_audit_logs_created_id_idx" ON "platform_audit_logs" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "platform_audit_logs_entity_idx" ON "platform_audit_logs" USING btree ("entity_type","entity_id","created_at","id");--> statement-breakpoint
CREATE INDEX "plan_prices_product_created_idx" ON "plan_prices" USING btree ("product_id","created_at","id");
```

Made by `pnpm --filter @omnivo/db generate` (`drizzle-kit generate --name=plans`), not edited. It only adds tables,
so it is safe while the old API still runs on production during the deploy: the old code never reads them.

```sql
-- Custom SQL migration file, put your code below! --
-- Step 23a: who may read and write the platform's plans. 0090 made the seven tables; this file
-- closes them to the ERP, makes the role the Admin console's routes run as (omnivo_platform), lets
-- the website's read see the releases, and adds the rules a CHECK cannot hold.
--
-- No row-level security: none of the seven tables has a tenant_id (rls-coverage's test looks only
-- at tables that have one). Their rows belong to the platform, so the guard is who may touch the
-- table at all. Safe while the old API still runs: it never reads these tables.

-- 1) Closed to omnivo_app. The init script's default privileges (01-roles.sql) gave it SELECT,
--    INSERT, UPDATE and DELETE on every new table, these seven too. Without this, a bug in any
--    workspace's route could read the draft or point a plan at another price
REVOKE ALL ON plan_products, plan_prices, plan_entitlements, plan_releases, plan_preview_tokens,
  platform_staff, platform_audit_logs FROM omnivo_app;

-- 2) The console's role (decision 11). NOLOGIN, made here, and IF NOT EXISTS, for 0064's reasons
--    (roles are the whole server's; an init script runs only on a new volume). The API connects
--    as omnivo_app and a staff route's transaction starts with SET LOCAL ROLE omnivo_platform, so
--    the database, not only the route's guard, says which code may touch a price
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'omnivo_platform') THEN
    CREATE ROLE omnivo_platform NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO omnivo_platform;
-- SET TRUE: omnivo_app may become it. INHERIT FALSE: omnivo_app does not get these rights by being
-- a member, which would undo step 1
GRANT omnivo_platform TO omnivo_app WITH INHERIT FALSE, SET TRUE;

-- 3) What omnivo_platform may do: only what step 23a's routes need. No default privileges, so a
--    table added later is closed to it, and it gets no workspace table at all: a bug in the
--    console cannot read a workspace's books (step 24 opens what it needs, by name)
--
-- A product is added, changed, archived and restored, never deleted (from step 24 a subscription
-- names it). Every column may change but the id, the type (chosen once) and who made it
GRANT SELECT, INSERT ON plan_products TO omnivo_platform;
GRANT UPDATE (code, name_en, name_bn, audience_en, audience_bn, bullets, badge_en, badge_bn,
  highlight, show_on_website, contact_sales, month_price_id, year_price_id, sort_order, released_at,
  archived_at, updated_at, updated_by, version) ON plan_products TO omnivo_platform;
-- A price is made, never changed or deleted (decision 4; the trigger below holds it for everyone)
GRANT SELECT, INSERT ON plan_prices TO omnivo_platform;
-- A product's entitlements are replaced whole when it is saved: DELETE, then INSERT
GRANT SELECT, INSERT, DELETE ON plan_entitlements TO omnivo_platform;
-- A release is made, never changed or deleted (the trigger below)
GRANT SELECT, INSERT ON plan_releases TO omnivo_platform;
-- A preview link is made, read, and deleted once it has ended
GRANT SELECT, INSERT, DELETE ON plan_preview_tokens TO omnivo_platform;
-- The staff guard reads a person's role. Only read in 23a: 23b's command adds the first super admin
GRANT SELECT ON platform_staff TO omnivo_platform;
-- The audit log is append-only, like a workspace's (0004 took UPDATE and DELETE from omnivo_app)
GRANT SELECT, INSERT ON platform_audit_logs TO omnivo_platform;
-- Names for "changed by" and the guard's "is this account still there". Four columns: never a
-- password (that is in accounts, closed to it) and never the workspace a person was in last
GRANT SELECT (id, email, full_name, deleted_at) ON users TO omnivo_platform;

-- 4) The website's read (GET /public/v1/plans) runs as omnivo_public, like every public route. It
--    sees what the website shows: a release's number, snapshot and day. Not the note or who
--    published it, which are the team's. omnivo_shop inherits this (0071), which is harmless: the
--    prices are on the website for everyone anyway
GRANT SELECT (number, snapshot, published_at) ON plan_releases TO omnivo_public;

-- 5) The place on the pricing page is unique among the products that are not archived (archived
--    ones have NULL, and NULLs never clash). DEFERRABLE, even though it is checked at once
--    (INITIALLY IMMEDIATE): a deferrable unique key is checked at the end of each statement, not
--    after each row. So one UPDATE can swap two products (2 → 3 and 3 → 2), and archiving can close
--    its gap (every later one minus 1); a plain unique key would refuse both halfway. Here and not
--    in the schema file: drizzle cannot write a deferrable key
ALTER TABLE plan_products ADD CONSTRAINT plan_products_sort_order_key UNIQUE (sort_order)
  DEFERRABLE INITIALLY IMMEDIATE;

-- 6) What a product may never change. The type is chosen once: a plan that became an add-on would
--    change what every subscriber of it has. Once a release has had the product (released_at), its
--    code is fixed, because the website's links and (from step 24) subscriptions name it, and
--    released_at itself stays. The API checks the code first, to answer plan_code_locked on the
--    box; this is the guard for a bug that skips that check
CREATE FUNCTION plan_products_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type <> OLD.type THEN
    RAISE EXCEPTION 'plan product % cannot change its type', OLD.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_type_fixed';
  END IF;
  IF OLD.released_at IS NOT NULL THEN
    IF NEW.code <> OLD.code THEN
      RAISE EXCEPTION 'plan product % was released, so its code cannot change', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_code_locked';
    END IF;
    IF NEW.released_at IS DISTINCT FROM OLD.released_at THEN
      RAISE EXCEPTION 'plan product % keeps the day it was first released', OLD.id
        USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_released_fixed';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_products_guard
  BEFORE UPDATE ON plan_products
  FOR EACH ROW EXECUTE FUNCTION plan_products_guard();

-- 7) A product's month price is a month price, and its year price a year price. The foreign keys
--    already make sure each one is this product's own; a key cannot also hold "interval = 'month'"
--    (it compares columns, not values). A price that does not exist is left to the foreign key, so
--    each mistake gets its own error
CREATE FUNCTION plan_products_price_interval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM plan_prices WHERE id = NEW.month_price_id AND interval <> 'month')
     OR EXISTS (SELECT 1 FROM plan_prices WHERE id = NEW.year_price_id AND interval <> 'year') THEN
    RAISE EXCEPTION 'plan product % points at a price of the other interval', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_products_price_interval';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_products_price_interval
  BEFORE INSERT OR UPDATE OF month_price_id, year_price_id ON plan_products
  FOR EACH ROW EXECUTE FUNCTION plan_products_price_interval();

-- 8) A price never changes and is never deleted, not even by the migrator or a hand-run fix on the
--    server: a subscription (step 24) keeps the price's id, and it must keep meaning the same
--    amount. A wrong price is put right with a new row. The grants already stop omnivo_platform;
--    this stops everyone else
CREATE FUNCTION plan_prices_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'plan price % cannot be changed or deleted', OLD.id
    USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_prices_immutable';
END $$;

CREATE TRIGGER plan_prices_immutable
  BEFORE UPDATE OR DELETE ON plan_prices
  FOR EACH ROW EXECUTE FUNCTION plan_prices_immutable();

-- 9) A release is what the website showed: it never changes and is never deleted, for the same
--    reason. A new one takes the next number and no other, so the numbers have no gap and "Release
--    4" always means one thing. Two people who publish at once both ask for the same next number;
--    the unique key makes the second wait for the first, then refuses it (the API answers
--    plan_release_conflict)
CREATE FUNCTION plan_releases_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  next_number integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'plan release % cannot be changed or deleted', OLD.number
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_releases_immutable';
  END IF;
  SELECT coalesce(max(number), 0) + 1 INTO next_number FROM plan_releases;
  IF NEW.number <> next_number THEN
    RAISE EXCEPTION 'the next plan release is %, not %', next_number, NEW.number
      USING ERRCODE = 'check_violation', CONSTRAINT = 'plan_releases_number_next';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER plan_releases_guard
  BEFORE INSERT OR UPDATE OR DELETE ON plan_releases
  FOR EACH ROW EXECUTE FUNCTION plan_releases_guard();
```

Made empty with `drizzle-kit generate --custom --name=plans-rules`, then written by hand. Step by step:

1. **`REVOKE ALL … FROM omnivo_app`.** The init script (`infra/docker/postgres/init/01-roles.sql`) gives `omnivo_app`
   every right on every new table by default. Without this line, all of the rest would be decoration: any bug in any
   workspace route could change a price. The database test breaks this on purpose (below), and the very first check
   fails.
2. **The role.** Made like `omnivo_public` (0064) and `omnivo_shop` (0071): `NOLOGIN`, so it has no password to keep
   anywhere, and `IF NOT EXISTS`, because a role belongs to the whole Postgres server, not to one database. The API
   still connects as `omnivo_app`; a staff route's transaction starts with `SET LOCAL ROLE omnivo_platform` (part 3).
   `LOCAL` ends with the transaction, so the pooled connection is `omnivo_app` again for the next request.
   `INHERIT FALSE` means `omnivo_app` does not get the role's rights just by being a member, which would undo step 1.
3. **The grants.** Only what part 3's routes do:
   - `plan_products`: `SELECT`, `INSERT`, and `UPDATE` on every column but `id`, `type` and who made it. No `DELETE`:
     a product is archived. Leaving `type` out of the grant means even a bug that writes it gets "permission denied".
     The API locks a product with `SELECT … FOR UPDATE` before it changes it; that needs `UPDATE` on at least one
     column, which this grant gives (the test checks it).
   - `plan_prices` and `plan_releases`: `SELECT` and `INSERT` only. They are never changed.
   - `plan_entitlements`: `DELETE` too, because a save replaces them whole.
   - `plan_preview_tokens`: `DELETE` too, for the ended links.
   - `platform_staff`: `SELECT` only in 23a.
   - `platform_audit_logs`: `SELECT` and `INSERT`.
   - `users`: four columns, for the "changed by" names and the guard's "does this account still exist". Not the whole
     row: `last_tenant_id` says which workspace a person used last, which the console has no business reading. The
     password is in `accounts`, which the role cannot read at all.

   No workspace table is granted: a bug in the console cannot read a workspace's books. Step 24 grants what it needs,
   by name.
4. **The website's read.** `GET /public/v1/plans` runs as `omnivo_public`, like every public route, and sees three
   columns of a release: its number, its snapshot and its day. The note ("Raised Growth for the new year") and who
   published it are the team's. `omnivo_shop` inherits `omnivo_public` (0071) and so gets this too. That is harmless:
   the prices are on the website for anyone.
5. **The deferrable unique key on `sort_order`.** A plain unique key is checked after each row. Swapping two products
   (2 → 3 and 3 → 2 in one `UPDATE`) then fails halfway, because for a moment both are 3; so does closing the gap after
   an archive (every later product minus one). A `DEFERRABLE` key is checked at the end of the statement instead,
   even with `INITIALLY IMMEDIATE`. `IMMEDIATE`, not `DEFERRED`: a clash is still reported by the statement that made
   it, not later at `COMMIT`, where the API could not tell which statement caused it.
6. **`plan_products_guard`.** The type never changes, and once `released_at` is set the code and `released_at`
   never change. The API checks the code first, so the person sees `plan_code_locked` under the box; this trigger is
   the guard for a bug that skips the check. Each `RAISE` names its constraint (`USING CONSTRAINT = …`), as in every
   earlier rules file, so the API can turn it into an error code by name.
7. **`plan_products_price_interval`.** The month pointer must point at a month price. A price that does not exist is
   left to the foreign key, so each mistake gets its own error name.
8. **`plan_prices_immutable`.** The grants already stop `omnivo_platform`. The trigger stops everyone else too: the
   migrator, and a person fixing something by hand on the server. From step 24 a subscription keeps a price's id,
   and that id must mean the same amount for good. A wrong price is put right with a new row.
9. **`plan_releases_guard`.** A release is never changed or deleted, for the same reason: it is what the website
   showed. A new one must take the next number. Two people who publish at once both read the same highest number
   and ask for the same next one; the unique key makes the second wait until the first commits, then refuses it. The
   API turns that into `plan_release_conflict` (part 3).

### Check

```sh
pnpm --filter @omnivo/contracts build
pnpm --filter @omnivo/contracts test
pnpm --filter @omnivo/db build
pnpm --filter @omnivo/db generate   # says "No schema changes": 0090 matches the schema
pnpm turbo typecheck
```

All pass (contracts 724 tests, typecheck 16 of 16 packages). As in part 1, the API's `contract.spec.ts` still fails
until part 3; the other 283 API unit tests pass. The integration tests that run every migration on a fresh database
(`rls-coverage.tenant-leak.int.spec.ts` and `storefront.tenant-leak.int.spec.ts`, the second for `omnivo_public`'s
grants) pass.

The rules were also checked on a throwaway Postgres 17 (every migration from 0000, then a script of about 110
statements as each role). It confirmed:

- `omnivo_app` can read none of the seven tables, but can `SET LOCAL ROLE omnivo_platform`, and the role ends with
  the transaction.
- `omnivo_platform` can do what part 3 needs, and gets "permission denied" for everything else: changing a type,
  deleting a product, changing a price or a release, writing a staff row, reading `users.last_tenant_id`,
  `accounts`, `tenants`, `audit_logs` or `outbox_events`.
- `omnivo_public` can read a release's number, snapshot and day, but not its note or who published it, and no draft
  table.
- Every check and trigger refuses with its own name: 72 refusals, each with the expected error.
- A swap of two places and the closing of a gap work in one statement each, while a plain duplicate place is refused.
- Two publishes at once: the second waits about two seconds for the first, then fails on `plan_releases_number_key`.

The test found two real mistakes in the first version, both described above and both fixed: a snapshot with no
products passed its check, and a product on the page could lose its place. Both were the same trap: a check that
gives `NULL` lets the row through.

Broken on purpose, and caught: without the `REVOKE`, the first check fails (`omnivo_app` reads `plan_products`);
without the price trigger, the owner's change of a price goes through and its check fails.

<!-- END PART 23a.2 -->

<!-- PART 23a.3 -->

## Part 3: The API

This part makes the routes of part 1 work: a staff member's token, the guard that asks for their role, one way to
reach the database as `omnivo_platform`, and the plans module with its three controllers. The order below is the
order a request takes: the token, the guards, the database, then the plans.

Nobody can sign in to the Admin console yet. 23b adds the sign-in with its second step; until then only the tests
make a staff token (`signStaffToken`, below).

### A staff token

```ts
import { randomUUID } from 'node:crypto';
import { errors, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';

import type { AccessTokenConfig } from './access-token.js';

// Step 23a: the Admin console's access token (decision 8). The same kind of token as a member's
// (HS256, 15 minutes) but for another audience, so jose refuses a member's token here and this
// token in createAccessTokens' verify. It names a person and a sign-in, never a workspace or a
// role: the staff guard reads the role from platform_staff on every request, so a role taken away
// works at once, not 15 minutes later.
export interface StaffClaims {
  userId: string;
  // Better Auth's session, as in a member's token: 23b's sign-out ends it
  sessionId: string;
}

export interface StaffPrincipal extends StaffClaims {
  tokenId: string;
  expiresAt: Date;
}

// No tenant_id, membership_id or roles: a staff token that had them could be mistaken for a
// member's by code that reads only the claims. The audience is the real wall; the tenant_id line
// is a second one, so even a member's token signed for this audience by mistake is refused
const payloadSchema = z.object({
  sub: z.uuid(),
  jti: z.string().min(1),
  exp: z.number(),
  sid: z.uuid(),
  tenant_id: z.never().optional(),
});

export function createStaffTokens(config: AccessTokenConfig) {
  const key = new TextEncoder().encode(config.secret);
  if (key.byteLength < 32) {
    throw new Error(
      'JWT secret must be at least 32 bytes — generate one with `openssl rand -base64 32`',
    );
  }

  async function sign(claims: StaffClaims): Promise<{ token: string; expiresAt: Date }> {
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + config.ttlSeconds;
    const token = await new SignJWT({ sid: claims.sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(claims.userId)
      .setIssuer(config.issuer)
      .setAudience(config.audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(expiresAt)
      .setJti(randomUUID())
      .sign(key);
    return { token, expiresAt: new Date(expiresAt * 1000) };
  }

  // Like a member's token: a wrong, ended or forged token is null (the guard answers 401); any
  // other error is a bug and is thrown
  async function verify(token: string): Promise<StaffPrincipal | null> {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: config.issuer,
        audience: config.audience,
        algorithms: ['HS256'],
      });
      const claims = payloadSchema.safeParse(payload);
      if (!claims.success) return null;
      return {
        userId: claims.data.sub,
        sessionId: claims.data.sid,
        tokenId: claims.data.jti,
        expiresAt: new Date(claims.data.exp * 1000),
      };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }

  return { sign, verify };
}

export type StaffTokens = ReturnType<typeof createStaffTokens>;
```

A staff token is the same kind of token as a member's (a JWT signed with HS256 that lasts 15 minutes) with two
differences.

**Another audience.** A JWT names who it is for in its `aud` claim, and `jwtVerify` refuses a token whose `aud` is
not the one it expects. A member's token says `omnivo-api`; a staff token says `omnivo-admin`. So the member verifier
refuses a staff token, and the staff verifier refuses a member's token, even though both are signed with the same
secret. This is decision 8 in code: a member's token never opens a staff route, and the other way round.

**Fewer claims.** A member's token carries the workspace, the membership and the role names. A staff token carries
only the person (`sub`) and the sign-in (`sid`, which 23b's sign-out needs). There is no role in it on purpose: the
guard reads the role from the database on every request (below), so taking a role away works at once. With the
role inside the token, a person removed from the team could still publish prices for up to 15 minutes.

`tenant_id: z.never().optional()` is a second wall behind the audience. `z.never().optional()` accepts only "the
claim is not there". If a future bug ever signed a member's claims with the staff audience, the token would still
be refused, because it names a workspace.

The rest copies `createAccessTokens` (`access-token.ts`): the 32-byte check on the secret, `null` for a wrong, ended
or forged token, and a thrown error for anything else (which would be a bug, not a bad token).

```diff
@@ -5,6 +5,7 @@ import { sessions, users, type Db } from '@omnivo/db';
 import { createAccessTokens, type AccessClaims, type AccessTokenConfig } from './access-token.js';
 import { AuthError } from './errors.js';
 import { createIdentityProvider } from './identity.js';
+import { createStaffTokens, type StaffClaims } from './staff-token.js';
 import {
   consumeRefreshToken,
   createRefreshToken,
@@ -18,6 +19,9 @@ export interface AuthOptions {
   baseURL: string;
   sessionTtlSeconds: number;
   accessToken: AccessTokenConfig;
+  // Step 23a: the Admin console's token (staff-token.ts). Its own audience, so neither token opens
+  // the other's routes
+  staffAccessToken: AccessTokenConfig;
 }
 
 // Better Auth-এর session (= একটা ডিভাইসের লগইন); refresh token এর সাথে বাঁধা থাকে
@@ -54,6 +58,7 @@ export function createAuth(options: AuthOptions) {
     sessionTtlSeconds: options.sessionTtlSeconds,
   });
   const accessTokens = createAccessTokens(options.accessToken);
+  const staffTokens = createStaffTokens(options.staffAccessToken);
 
   // Better Auth session token ফেরত দেয়, id না — refresh_tokens.session_id-এর জন্য id লাগবে
   async function identityFromSessionToken(userId: string, token: string): Promise<Identity> {
@@ -134,6 +139,14 @@ export function createAuth(options: AuthOptions) {
     },
 
     getPrincipal: accessTokens.verify,
+
+    // Step 23a: only the tests sign one in 23a; 23b's staff sign-in (with its second step) does
+    // after that. No refresh token here: 23b decides how a staff sign-in lasts
+    signStaffToken(claims: StaffClaims): Promise<{ token: string; expiresAt: Date }> {
+      return staffTokens.sign(claims);
+    },
+
+    getStaffPrincipal: staffTokens.verify,
   };
 }
 
```

`createAuth` gets a second token config and two functions. `getStaffPrincipal` is what the API's middleware calls.
`signStaffToken` has no caller in the API yet: the tests use it now, and 23b's staff sign-in uses it after the second
step. There is no refresh token here: how long a staff sign-in lasts, and whether it may be refreshed without the
second step again, is 23b's decision.

```diff
@@ -7,4 +7,10 @@ export {
   type Principal,
 } from './access-token.js';
 export { AuthError, type AuthErrorCode } from './errors.js';
+export {
+  createStaffTokens,
+  type StaffClaims,
+  type StaffPrincipal,
+  type StaffTokens,
+} from './staff-token.js';
 export type { RefreshGrant } from './refresh-token.js';
```

```diff
@@ -260,6 +260,14 @@ export function loadConfig(env: Record<string, string | undefined>) {
         audience: 'omnivo-api',
         ttlSeconds: 15 * 60,
       },
+      // Step 23a: the Admin console's token. The same secret, so no new .env name on the two
+      // stacks; another audience, which jose checks on every verify, so the two never mix
+      staffAccessToken: {
+        secret: e.JWT_SECRET,
+        issuer: e.API_BASE_URL,
+        audience: 'omnivo-admin',
+        ttlSeconds: 15 * 60,
+      },
     },
   };
 }
```

(Decision 26: the staff token uses the same `JWT_SECRET` and another audience. A second secret would need a new name
in both stacks' `.env` files before the first deploy (CLAUDE.md, "Environments and deploys") and would protect
nothing more: `jose` checks the audience on every verify, and a token for one audience is refused for the other.)

```ts
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';

import { createAccessTokens } from './access-token.js';
import { createStaffTokens } from './staff-token.js';

// The API's own two configs, as config.ts writes them: one secret, two audiences
const member = {
  secret: 'test-secret-that-is-at-least-32-bytes-long',
  issuer: 'http://localhost:3000',
  audience: 'omnivo-api',
  ttlSeconds: 900,
};
const staff = { ...member, audience: 'omnivo-admin' };

const staffClaims = {
  userId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d8e',
  sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d91',
};

const memberClaims = {
  ...staffClaims,
  tenantId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d8f',
  membershipId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d90',
  roles: ['Owner'],
};

describe('staff tokens', () => {
  it('round-trips the claims', async () => {
    const tokens = createStaffTokens(staff);
    const { token, expiresAt } = await tokens.sign(staffClaims);
    const principal = await tokens.verify(token);
    expect(principal).toMatchObject(staffClaims);
    expect(principal?.expiresAt.getTime()).toBe(expiresAt.getTime());
  });

  // The wall between the two (decision 8), both ways, with the same secret
  it("refuses a member's token", async () => {
    const { token } = await createAccessTokens(member).sign(memberClaims);
    expect(await createStaffTokens(staff).verify(token)).toBeNull();
  });

  it("is refused as a member's token", async () => {
    const { token } = await createStaffTokens(staff).sign(staffClaims);
    expect(await createAccessTokens(member).verify(token)).toBeNull();
  });

  // The second wall: even signed for the staff audience, a token that names a workspace is no
  // staff token
  it('refuses a token for its audience that names a workspace', async () => {
    const token = await new SignJWT({
      sid: staffClaims.sessionId,
      tenant_id: memberClaims.tenantId,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(staffClaims.userId)
      .setIssuer(staff.issuer)
      .setAudience(staff.audience)
      .setExpirationTime('5m')
      .setJti('x')
      .sign(new TextEncoder().encode(staff.secret));
    expect(await createStaffTokens(staff).verify(token)).toBeNull();
  });

  it('refuses an expired token', async () => {
    const tokens = createStaffTokens({ ...staff, ttlSeconds: -10 });
    const { token } = await tokens.sign(staffClaims);
    expect(await tokens.verify(token)).toBeNull();
  });

  it('refuses a short secret at startup', () => {
    expect(() => createStaffTokens({ ...staff, secret: 'short' })).toThrow(/at least 32 bytes/);
  });
});
```

The tests use the API's own two configs: one secret, two audiences. Both directions of the wall are tested, plus the
second wall (a correctly signed token for the staff audience that names a workspace).

### Who is calling: the staff context and the middleware

```ts
import { AsyncLocalStorage } from 'node:async_hooks';
import type { StaffPrincipal } from '@omnivo/auth';

// Step 23a: the staff member behind a request of the Admin console. Its own storage, apart from
// tenantStorage (tenant-context.ts): a staff request has no workspace, and keeping it out of that
// store means every workspace helper (getTenantId, currentPrincipal, withTenant) still throws on a
// staff request instead of quietly running without a tenant.
const staffStorage = new AsyncLocalStorage<StaffPrincipal>();

export function runWithStaff<T>(principal: StaffPrincipal, fn: () => T): T {
  return staffStorage.run(principal, fn);
}

// undefined = no staff token on this request (the guard then answers staff_only)
export function staffPrincipal(): StaffPrincipal | undefined {
  return staffStorage.getStore();
}

// For the services behind a staff route, where the guard has already checked the token
export function currentStaffId(): string {
  const principal = staffStorage.getStore();
  if (!principal) throw new Error('No staff member — is this route auth: staff?');
  return principal.userId;
}
```

A member's request keeps its person and workspace in `tenantStorage` (`common/tenant/tenant-context.ts`). A staff
request has its own storage, for one reason: a staff request has no workspace. If the staff member went into
`tenantStorage`, every helper that reads it (`getTenantId()`, `currentPrincipal()`, `withTenant`) would need to
handle "a principal without a tenant". Kept apart, they keep throwing on a staff request, which is the right answer:
a staff route that called a workspace service by mistake fails loudly instead of running without a tenant.

`staffPrincipal()` may be `undefined` (the guard asks it). `currentStaffId()` throws instead, for the services
behind a staff route, where the guard has already made sure there is one.

```diff
@@ -4,26 +4,42 @@ import type { Auth } from '@omnivo/auth';
 
 import { runWithPrincipal } from '../common/tenant/tenant-context.js';
 import { AUTH } from '../infra/tokens.js';
+import { runWithStaff } from '../platform/staff-context.js';
 
 // RFC 6750: `Authorization: Bearer <token>`; scheme case-insensitive
 const BEARER = /^Bearer\s+(\S+)$/i;
 
 @Injectable()
 export class AuthMiddleware implements NestMiddleware<IncomingMessage, ServerResponse> {
-  // পুরো Auth না, শুধু getPrincipal — টেস্টে DB ছাড়াই একটা verifier দিয়ে চালানো যায়
-  constructor(@Inject(AUTH) private readonly auth: Pick<Auth, 'getPrincipal'>) {}
+  // পুরো Auth না, শুধু verifier দুটো — টেস্টে DB ছাড়াই চালানো যায়
+  constructor(
+    @Inject(AUTH) private readonly auth: Pick<Auth, 'getPrincipal' | 'getStaffPrincipal'>,
+  ) {}
 
   async use(req: IncomingMessage, _res: ServerResponse, next: () => void): Promise<void> {
     const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
-    const principal = token ? await this.auth.getPrincipal(token) : null;
+    if (token === undefined) {
+      next();
+      return;
+    }
 
+    const principal = await this.auth.getPrincipal(token);
     if (principal) {
       // tenant আসে শুধু যাচাই করা টোকেন থেকে — header/body/query থেকে কখনো না
       runWithPrincipal(principal, next);
       return;
     }
 
-    // টোকেন নেই বা ভুল: context ছাড়াই এগোনো; পাবলিক রুট চলবে, বাকিগুলো AuthGuard 401 দেবে
+    // Step 23a: not a member's token, so maybe a staff member's (another audience). Asked only
+    // after the member's check failed, so the ERP's requests pay nothing for it. A staff token
+    // lands in its own store, never in the tenant's: on a workspace route it is "no token" (401)
+    const staff = await this.auth.getStaffPrincipal(token);
+    if (staff) {
+      runWithStaff(staff, next);
+      return;
+    }
+
+    // টোকেন ভুল: context ছাড়াই এগোনো; পাবলিক রুট চলবে, বাকিগুলো AuthGuard 401 দেবে
     next();
   }
 }
```

The middleware tries the member verifier first, and the staff verifier only when that fails. So the ERP's own
requests, which are nearly all of them, pay nothing for the staff check. A request with no token returns at once,
as before.

```diff
@@ -1,7 +1,7 @@
 import { Controller, Get, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
 import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
 import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
-import { createAccessTokens } from '@omnivo/auth';
+import { createAccessTokens, createStaffTokens } from '@omnivo/auth';
 import { afterAll, beforeAll, describe, expect, it } from 'vitest';
 
 import { ProblemFilter } from '../common/http/problem.filter.js';
@@ -18,6 +18,8 @@ const tokenConfig = {
   ttlSeconds: 900,
 };
 const tokens = createAccessTokens(tokenConfig);
+// Step 23a: the staff verifier the middleware asks second (another audience)
+const staffTokens = createStaffTokens({ ...tokenConfig, audience: 'omnivo-admin' });
 
 const claims = {
   userId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d8e',
@@ -51,7 +53,10 @@ class ProbeController {
 @Module({
   controllers: [ProbeController],
   providers: [
-    { provide: AUTH, useValue: { getPrincipal: tokens.verify } },
+    {
+      provide: AUTH,
+      useValue: { getPrincipal: tokens.verify, getStaffPrincipal: staffTokens.verify },
+    },
     { provide: APP_GUARD, useClass: AuthGuard },
     // AuthGuard AppError ছোড়ে — ফিল্টার ছাড়া Nest সেটাকে অচেনা error ভেবে 500 দিত
     { provide: APP_FILTER, useClass: ProblemFilter },
```

The middleware's unit test gives it a stub instead of the whole `Auth`. The stub now needs the second verifier too,
or the test would not type-check (`Pick<Auth, 'getPrincipal' | 'getStaffPrincipal'>`).

### The guards

```diff
@@ -4,6 +4,7 @@ import { Reflector } from '@nestjs/core';
 import { AppError } from '../common/http/app-error.js';
 import { routeOf } from '../common/http/endpoint.js';
 import { tenantStorage } from '../common/tenant/tenant-context.js';
+import { staffPrincipal } from '../platform/staff-context.js';
 import { IS_PUBLIC_KEY } from './public.decorator.js';
 
 @Injectable()
@@ -13,7 +14,18 @@ export class AuthGuard implements CanActivate {
   canActivate(context: ExecutionContext): boolean {
     // Step 27a: a route the contract marks auth: 'shop' is called by the shop's server, not by a
     // person, so it has no token to look for. ShopKeyGuard, the next guard, checks its key instead
-    if (routeOf(context)?.auth === 'shop') return true;
+    const route = routeOf(context);
+    if (route?.auth === 'shop') return true;
+
+    // Step 23a: a route of the Admin console wants a staff token and nothing else. A member's
+    // token is no staff token (another audience), so it gets the same 401 as none at all, with
+    // words that send the person to the staff sign-in. StaffGuard then asks for the role
+    if (route?.auth === 'staff') {
+      if (!staffPrincipal()) {
+        throw new AppError(401, 'staff_only', 'This route needs a staff access token.');
+      }
+      return true;
+    }
 
     // method-এর decorator আগে, না থাকলে class-এর
     const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
```

`AuthGuard` answers "is someone signed in?". For a staff route the question is "is a staff member signed in?". No
token and a member's token get the same answer, 401 `staff_only`, whose words send the person to the staff sign-in.
The other way round needs no new code: a staff token on a workspace route leaves `tenantStorage` empty, so the old
check answers 401 `sign_in_required`, as for no token at all.

`PermissionGuard` needs no change either: it already returns early for every route whose `auth` is not `'bearer'`.

```ts
import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { staffRoleCan } from '@omnivo/contracts';
import { platformStaff, users } from '@omnivo/db';
import { and, eq, isNull } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import { routeOf } from '../common/http/endpoint.js';
import { PlatformDb } from './platform-db.js';
import { currentStaffId } from './staff-context.js';

// Step 23a: "may this staff member do this?", for the routes the contract marks auth: 'staff'.
// After AuthGuard (which checked the token) and global, like PermissionGuard: the permission comes
// from the contract (route.staffPermission), never from a decorator someone has to remember, so
// the contract, the OpenAPI document and the real guard can't drift apart. Every other route
// passes straight through.
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly platformDb: PlatformDb) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = routeOf(context);
    if (route?.auth !== 'staff') return true;

    // The role is read on every request, not kept in the token or a cache: a role taken away, or
    // an account deleted, closes the console at once instead of 15 minutes later. One primary-key
    // read on a table of a few rows, on a console a handful of people use
    const userId = currentStaffId();
    const [staff] = await this.platformDb.staff(
      (tx) =>
        tx
          .select({ role: platformStaff.role })
          .from(platformStaff)
          .innerJoin(users, eq(users.id, platformStaff.userId))
          .where(and(eq(platformStaff.userId, userId), isNull(users.deletedAt))),
      { readOnly: true },
    );
    // A real token of a person who is not staff (any more): signed in, but not one of the team
    if (!staff) {
      throw new AppError(403, 'staff_only', 'This account is not on the Omnivo team.');
    }
    if (!staffRoleCan(staff.role, route.staffPermission)) {
      throw new AppError(
        403,
        'staff_permission_missing',
        `Missing staff permission: ${route.staffPermission}.`,
        { params: { permission: route.staffPermission } },
      );
    }
    return true;
  }
}
```

`StaffGuard` answers "may this staff member do this?". Like `PermissionGuard`, it is global and reads the permission
from the contract (`route.staffPermission`). There is no decorator to forget: a route is guarded because its
contract says `auth: 'staff'`. After the `auth !== 'staff'` line, TypeScript narrows `route` to `StaffRouteDef`, so
`route.staffPermission` is a `StaffPermission`, never `undefined`.

The role is read from `platform_staff` on every request, joined with `users` for `deleted_at`. (Decision 27: no role
in the token and no cache. A role taken away, or an account deleted, closes the console at once. The cost is one
primary-key read on a table of a few rows, on a console a handful of people use. A workspace's permissions are
cached in Redis because every ERP request needs them; the console does not have that load.)

Two different refusals:

- **403 `staff_only`**: the token is real, but the person is not on the team (no row, or the account is deleted). 403,
  not 401: signing in again would not help, so the console must not try a refresh.
- **403 `staff_permission_missing`**: on the team, but the role does not have this permission. The words say to ask
  a super admin.

(Decision 28: 401 `staff_only` when there is no staff token, 403 `staff_only` when the token is real but its person
is not staff. The status tells the console whether to send the person to the sign-in page.)

### The database's role: PlatformDb

```ts
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@omnivo/db';
import { type SQL, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';
import { DB } from '../infra/tokens.js';

type AccessMode = 'read only' | 'read write';

// Step 23a: how the platform's routes reach the database (decision 11). The API connects as
// omnivo_app, which migration 0091 closed to every plan_* and platform_* table. Each transaction
// here first becomes the role its caller needs, so the database itself, not only a route's
// guard, says which code may touch a price. Like ShopDb (storefront/shop-db.ts), and never with a
// tenant: these rows belong to no workspace, and the roles below can read no workspace table.
@Injectable()
export class PlatformDb {
  constructor(@Inject(DB) private readonly db: Db) {}

  // The Admin console's routes, as omnivo_platform. Read-write only where a route writes: the
  // reads pass readOnly, so a bug in one of them cannot change a price either
  staff<T>(
    fn: (tx: Transaction) => Promise<T>,
    { readOnly = false }: { readOnly?: boolean } = {},
  ): Promise<T> {
    return this.run(sql`omnivo_platform`, readOnly ? 'read only' : 'read write', fn);
  }

  // The website's read of the newest release, as omnivo_public: three columns of plan_releases
  // and nothing of the draft (0091's step 4)
  publicRead<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.run(sql`omnivo_public`, 'read only', fn);
  }

  // A preview link draws the draft for a route anyone may call, so it needs omnivo_platform's
  // reads. Always read only: a public route that held the console's role read-write would be the
  // widest door in the API
  previewRead<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.run(sql`omnivo_platform`, 'read only', fn);
  }

  private run<T>(
    role: SQL,
    accessMode: AccessMode,
    fn: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(
      async (tx) => {
        // LOCAL: until this transaction ends, so the pooled connection is omnivo_app again for the
        // next request. The role is one of the two written above, never a value from the request
        await tx.execute(sql`SET LOCAL ROLE ${role}`);
        return fn(tx);
      },
      {
        accessMode,
        // A read sees one moment of the database for all its queries. A draft is read in three
        // (products, prices, entitlements), and without this a save that commits between them
        // would show half of it. A read-only REPEATABLE READ transaction takes no lock and never
        // fails for a write it raced; the writes stay READ COMMITTED, under the draft's lock
        isolationLevel: accessMode === 'read only' ? 'repeatable read' : 'read committed',
      },
    );
  }
}
```

Part 2 closed every plan and staff table to `omnivo_app`, the role the API connects as. `PlatformDb` is the one
place that opens them: each transaction starts with `SET LOCAL ROLE`. Like `ShopDb` (`storefront/shop-db.ts`), the
role is one of the words written in the file, never a value from the request, and `LOCAL` means it ends with the
transaction, so the pooled connection is `omnivo_app` again for the next request.

Three ways in:

- **`staff()`**, as `omnivo_platform`, for the Admin console's routes. The reads pass `readOnly`, so a bug in a read
  cannot change a price either.
- **`publicRead()`**, as `omnivo_public`, for the website's `GET /public/v1/plans`. That role can read three columns
  of `plan_releases` and nothing of the draft.
- **`previewRead()`**, as `omnivo_platform` but always read only, for the preview route. The preview shows the
  draft, which `omnivo_public` cannot read, so it needs the console's role. It is a public route (anyone with a token
  may call it), so it must never get that role with write rights: that would be the widest door in the API.

**Read only means one moment.** A read-only transaction here is also `REPEATABLE READ`. A product list is three
queries (the products, their prices, their entitlements). Under the default `READ COMMITTED`, each query sees the
database as it is when the query starts, so a save that commits between the first and the third query would show a
product with its old prices and its new entitlements. Under `REPEATABLE READ`, all three see the moment the first one
started. A read-only `REPEATABLE READ` transaction takes no locks and can never fail because a write raced it, so it
costs nothing. (Decision 29.) The writes stay `READ COMMITTED`, because they run one at a time under the draft's lock
(below).

There is no tenant here, and none can be set: these rows belong to no workspace, and neither role can read a
workspace table.

### The platform's audit log

```ts
import type { AuditChanges, PlatformAuditAction, PlatformAuditEntityType } from '@omnivo/contracts';
import { platformAuditLogs } from '@omnivo/db';

import { currentRequest } from '../common/request/request-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { currentStaffId } from './staff-context.js';

export interface PlatformAuditEvent {
  action: PlatformAuditAction;
  entityType: PlatformAuditEntityType;
  entityId: string;
  changes?: AuditChanges;
}

// Step 23a: a staff member's change, in the platform's own log (decision 11), in the same
// transaction as the change, like audit() for a workspace (common/audit/audit.ts): the change and
// its row commit together or not at all. Never audit() itself: that writes the transaction's
// tenant, and a staff transaction has none, so the row would fail its NOT NULL (or, worse, land in
// a workspace's log if a tenant were ever set)
export async function platformAudit(tx: Transaction, event: PlatformAuditEvent): Promise<void> {
  const request = currentRequest();
  await tx.insert(platformAuditLogs).values({
    actorUserId: currentStaffId(),
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    payload: { changes: event.changes ?? {} },
    requestId: request?.id ?? null,
    ipAddress: request?.ipAddress ?? null,
    userAgent: request?.userAgent ?? null,
  });
}
```

The same idea as `audit()` (`common/audit/audit.ts`): the audit row is written in the same transaction as the change,
so both commit or neither does. It cannot simply call `audit()`, because that function writes the transaction's
tenant into `audit_logs`, and a staff transaction has none: the insert would fail on `NOT NULL`. Worse, if a tenant
were ever set by mistake, a staff change would land in a workspace's log, where that workspace's owner would read it.

### Wiring it in

```ts
import { Module } from '@nestjs/common';

import { PlatformDb } from './platform-db.js';
import { StaffGuard } from './staff.guard.js';

// Step 23a: what every Admin console route shares: the database's role switch (PlatformDb) and
// the staff guard. AppModule imports it to register StaffGuard as a global guard; PlansModule (and
// step 24's modules) for PlatformDb
@Module({
  providers: [PlatformDb, StaffGuard],
  exports: [PlatformDb, StaffGuard],
})
export class PlatformModule {}
```

```diff
@@ -31,6 +31,9 @@ import { NotificationsModule } from './notifications/notifications.module.js';
 import { NumberingModule } from './numbering/numbering.module.js';
 import { PosModule } from './pos/pos.module.js';
 import { PermissionGuard } from './rbac/permission.guard.js';
+import { PlansModule } from './plans/plans.module.js';
+import { PlatformModule } from './platform/platform.module.js';
+import { StaffGuard } from './platform/staff.guard.js';
 import { ProductsModule } from './products/products.module.js';
 import { PurchaseModule } from './purchase/purchase.module.js';
 import { RbacModule } from './rbac/rbac.module.js';
@@ -78,6 +81,9 @@ export class AppModule implements NestModule {
         SyncModule,
         PosModule,
         StorefrontModule,
+        // Step 23a: the platform's own side: the Admin console's staff and the plans
+        PlatformModule,
+        PlansModule,
       ],
       controllers: [HealthController, ...(config.exposeDocs ? [DocsController] : [])],
       providers: [
@@ -86,6 +92,9 @@ export class AppModule implements NestModule {
         // Step 27a: "who" for the shop's server: its key, on the 'shop' routes only (→ 401)
         { provide: APP_GUARD, useClass: ShopKeyGuard },
         { provide: APP_GUARD, useClass: PermissionGuard },
+        // Step 23a: "what may this staff member do", on the 'staff' routes only (→ 403). After
+        // AuthGuard, which answered 401 when there was no staff token
+        { provide: APP_GUARD, useClass: StaffGuard },
         // প্রতিটা response চুক্তির schema দিয়ে যাচাই আর অচেনা ফিল্ড ছাঁটাই
         { provide: APP_INTERCEPTOR, useClass: ContractInterceptor },
         // প্রতিটা error একই আকারে: RFC 9457 problem + আমাদের code
```

`StaffGuard` is registered after `PermissionGuard`. Nest runs global guards in the order they are listed, and the
order matters: `AuthGuard` must answer 401 (no staff token) before `StaffGuard` reads a role, or a request with no
token would reach `currentStaffId()` and throw a 500. The guard injects `PlatformDb`, which is why `AppModule`
imports `PlatformModule`: a global guard is made in `AppModule`'s scope, so its dependencies must be visible there.

### The draft's lock

```ts
import { sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 23a: one lock for the whole draft. Every change to the draft and every publish takes it
// first, so they run one after another:
// - two new products never take the same place at the end (both would read the same highest
//   place, and the second would fail on the unique key with a 500)
// - a publish never copies half of a save: it reads the products, then their prices, then their
//   entitlements, and under READ COMMITTED a save that commits in between would mix two drafts
// A transaction-level advisory lock, like the opening balances' (journal/opening-balances.service
// .ts): it ends with the transaction, and the database, not one API process, holds it, so it
// works with many API processes too. The reads (the list, the draft screen) never take it.
// The text names the lock; hashtextextended turns it into the lock's number
export async function lockDraft(tx: Transaction): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('plan_draft', 0))`);
}
```

Every change to the draft and every publish takes this lock first, so they run one after another. Two things would
go wrong without it:

- Two new products at once both read the same highest place, both ask for the next one, and the second fails on the
  unique key with a 500 instead of simply going last.
- A publish reads the draft in three queries. A save that commits between them would put half of the save into the
  release, and a release can never be changed afterwards.

It is a transaction-level advisory lock, like the opening balances' (`journal/opening-balances.service.ts`). It ends
with the transaction by itself, and the database holds it, not one API process, so it works with many. The reads (the
list, the draft screen) never take it; `REPEATABLE READ` gives them a clean moment instead. `omnivo_platform` may take
it: the advisory lock functions are open to every role. (Decision 30: one lock for the whole draft. The draft is a
few rows that a handful of people change, so making them wait in turn costs nothing, and one lock is easy to reason
about.)

### Reading the draft and the releases

```ts
import {
  type LocalizedText,
  PLAN_FEATURE_KEYS,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanPrice,
  type PlanProduct,
  type PlanReleaseSummary,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  planSnapshotSchema,
} from '@omnivo/contracts';
import { planEntitlements, planPrices, planProducts, planReleases, users } from '@omnivo/db';
import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 23a: reading the draft and the releases into the contract's shapes. Shared by the console's
// routes (plans.service.ts, plan-releases.service.ts) and the website's preview
// (public-plans.service.ts); every caller passes its own transaction, so the role it runs as
// (PlatformDb) decides what it may read, not this file.

export type ProductRow = typeof planProducts.$inferSelect;

function localized(en: string, bn: string | null): LocalizedText {
  return { en, bn };
}

// Month first, then the year, whatever order the rows came in
function intervalIndex(price: PlanPrice): number {
  return PLAN_INTERVALS.indexOf(price.interval);
}

// In PLAN_FEATURE_KEYS order, so two reads of the same rows are the same list and the change
// list (plan-changes.ts) can compare them as they are
function keyIndex(entitlement: PlanEntitlement): number {
  return PLAN_FEATURE_KEYS.indexOf(entitlement.key);
}

function toProduct(
  row: ProductRow,
  prices: ReadonlyMap<string, PlanPrice>,
  entitlements: readonly PlanEntitlement[],
): PlanProduct {
  const own: PlanPrice[] = [];
  for (const priceId of [row.monthPriceId, row.yearPriceId]) {
    const price = priceId === null ? undefined : prices.get(priceId);
    if (price) own.push(price);
  }
  return {
    id: row.id,
    code: row.code,
    type: row.type,
    name: localized(row.nameEn, row.nameBn),
    audience: localized(row.audienceEn, row.audienceBn),
    bullets: row.bullets,
    badge: row.badgeEn === null ? null : localized(row.badgeEn, row.badgeBn),
    highlight: row.highlight,
    showOnWebsite: row.showOnWebsite,
    contactSales: row.contactSales,
    prices: own.sort((a, b) => intervalIndex(a) - intervalIndex(b)),
    entitlements: [...entitlements].sort((a, b) => keyIndex(a) - keyIndex(b)),
    sortOrder: row.sortOrder,
    released: row.releasedAt !== null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// The products the condition picks, each with its draft prices and entitlements. Three queries
// for the whole list, never one per product: the list page reads every product at once
export async function readProducts(
  tx: Transaction,
  where: SQL | undefined,
  orderBy: SQL[],
): Promise<PlanProduct[]> {
  const rows = await tx
    .select()
    .from(planProducts)
    .where(where)
    .orderBy(...orderBy);
  if (rows.length === 0) return [];

  const priceIds = rows.flatMap((row) =>
    [row.monthPriceId, row.yearPriceId].filter((id): id is string => id !== null),
  );
  const priceRows =
    priceIds.length === 0
      ? []
      : await tx
          .select({
            id: planPrices.id,
            interval: planPrices.interval,
            currency: planPrices.currency,
            amount: planPrices.amount,
          })
          .from(planPrices)
          .where(inArray(planPrices.id, priceIds));
  const prices = new Map(priceRows.map((price) => [price.id, price]));

  const entitlementRows = await tx
    .select({
      productId: planEntitlements.productId,
      key: planEntitlements.featureKey,
      limit: planEntitlements.limitValue,
    })
    .from(planEntitlements)
    .where(
      inArray(
        planEntitlements.productId,
        rows.map((row) => row.id),
      ),
    );
  const byProduct = new Map<string, PlanEntitlement[]>();
  for (const { productId, key, limit } of entitlementRows) {
    const list = byProduct.get(productId) ?? [];
    list.push({ key, limit });
    byProduct.set(productId, list);
  }

  return rows.map((row) => toProduct(row, prices, byProduct.get(row.id) ?? []));
}

export async function readProduct(tx: Transaction, id: string): Promise<PlanProduct | undefined> {
  const [product] = await readProducts(tx, eq(planProducts.id, id), []);
  return product;
}

// The products on the pricing page, in its order: what Publish would put in a release
export function readCurrentProducts(tx: Transaction): Promise<PlanProduct[]> {
  return readProducts(tx, isNull(planProducts.archivedAt), [asc(planProducts.sortOrder)]);
}

export function readArchivedProducts(tx: Transaction): Promise<PlanProduct[]> {
  return readProducts(tx, isNotNull(planProducts.archivedAt), [
    desc(planProducts.archivedAt),
    desc(planProducts.id),
  ]);
}

// A product as a release keeps it: the draft's fields, without the console's own (the place,
// the version, the days). The place is the list's order instead
export function toSnapshotProduct(product: PlanProduct): PlanSnapshotProduct {
  return {
    id: product.id,
    code: product.code,
    type: product.type,
    name: product.name,
    audience: product.audience,
    bullets: product.bullets,
    badge: product.badge,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    prices: product.prices,
    entitlements: product.entitlements,
  };
}

// The draft as a release would hold it (decision 3). Archived products are left out; hidden ones
// stay (showOnWebsite false), because step 24 sells them by a direct link
export async function readDraftSnapshot(tx: Transaction): Promise<PlanSnapshot> {
  const products = await readCurrentProducts(tx);
  return { format: 1, products: products.map(toSnapshotProduct) };
}

// ---------------------------------------------------------------------------------------------
// Releases

// What a summary needs. The products are counted in SQL, so the release list never reads (and
// parses) every snapshot just to count it
const summaryColumns = {
  id: planReleases.id,
  number: planReleases.number,
  publishedAt: planReleases.publishedAt,
  note: planReleases.note,
  restoredFrom: planReleases.restoredFrom,
  publisherId: planReleases.publishedBy,
  publisherName: users.fullName,
  products: sql<number>`jsonb_array_length(${planReleases.snapshot} -> 'products')`.mapWith(Number),
};

// The publisher's name, or null once the account is gone (deleted, or its row deleted). The
// release stays either way: it is what the website showed
const publisherJoin = and(eq(users.id, planReleases.publishedBy), isNull(users.deletedAt));

interface SummaryRow {
  id: string;
  number: number;
  publishedAt: Date;
  note: string | null;
  restoredFrom: number | null;
  publisherId: string | null;
  publisherName: string | null;
  products: number;
}

function toSummary(row: SummaryRow): PlanReleaseSummary {
  return {
    id: row.id,
    number: row.number,
    publishedAt: row.publishedAt.toISOString(),
    publishedBy:
      row.publisherId === null || row.publisherName === null
        ? null
        : { id: row.publisherId, name: row.publisherName },
    note: row.note,
    restoredFrom: row.restoredFrom,
    products: row.products,
  };
}

export async function readReleaseSummaries(
  tx: Transaction,
  where: SQL | undefined,
  limit: number,
): Promise<PlanReleaseSummary[]> {
  const rows = await tx
    .select(summaryColumns)
    .from(planReleases)
    .leftJoin(users, publisherJoin)
    .where(where)
    .orderBy(desc(planReleases.number))
    .limit(limit);
  return rows.map(toSummary);
}

export interface ReleaseWithSnapshot {
  summary: PlanReleaseSummary;
  snapshot: PlanSnapshot;
}

// One release with its snapshot: by its id, or (no id) the newest, which is the one the website
// shows. The snapshot is parsed, not trusted for its type: a release made by an older shape (a
// later `format`) must fail loudly here, not draw a broken page
export async function readRelease(
  tx: Transaction,
  id?: string,
): Promise<ReleaseWithSnapshot | undefined> {
  const [row] = await tx
    .select({ ...summaryColumns, snapshot: planReleases.snapshot })
    .from(planReleases)
    .leftJoin(users, publisherJoin)
    .where(id === undefined ? undefined : eq(planReleases.id, id))
    .orderBy(desc(planReleases.number))
    .limit(1);
  if (!row) return undefined;
  return { summary: toSummary(row), snapshot: planSnapshotSchema.parse(row.snapshot) };
}
```

One file reads the tables into the contract's shapes, for every service. Each function takes the caller's
transaction, so the role the caller chose (`PlatformDb`) decides what may be read; this file decides nothing about
rights.

**`readProducts()` uses three queries for the whole list, never one per product.** The list page reads every
product at once; one query per product would be 1 + 2 × n round trips. The prices are found by the two pointers
(`month_price_id`, `year_price_id`), not by `product_id`: a product has many price rows over time, and only the
pointed-at ones are the draft's.

**The order of the lists is fixed here.** Prices month first, entitlements in `PLAN_FEATURE_KEYS` order. Two reads of
the same rows are then the same list, and the contract's comment ("In PLAN_FEATURE_KEYS order") stays true.

**`toSnapshotProduct()` leaves out the console's own fields:** the place (the list's order is the place), the
version and the days. A release is what the website shows, and the version of a draft row means nothing there.

**`readDraftSnapshot()`** is what Publish copies: every product that is not archived, in the page's order. Hidden
products (`showOnWebsite: false`) stay in, because step 24 sells them by a direct link; the website's read filters
them out (below).

**The release summaries count the products in SQL** (`jsonb_array_length`), so the release list never reads and
parses every snapshot just to count it.

**`publisherJoin` joins `users` only while the account exists.** A deleted account gives `publishedBy: null`, as the
contract says. The release stays either way: it is what the website showed.

**`readRelease()` parses the snapshot** with `planSnapshotSchema` instead of trusting the column's TypeScript type.
The column's `$type<PlanSnapshot>()` is only a promise to the compiler. If a later step changes the shape (a new
`format`) and forgets the old releases, this read fails loudly with a clear Zod error, instead of drawing a broken
pricing page. Without an id it reads the newest release: the highest number is always the one on the website.

### What Publish would change

```ts
import {
  compareMoney,
  type LocalizedText,
  PLAN_INTERVALS,
  type PlanChange,
  type PlanChangeField,
  type PlanSnapshot,
  type PlanSnapshotProduct,
} from '@omnivo/contracts';

// Step 23a: what Publish would change on the website: the release it shows now (live) against
// the draft, per product. Pure, so its unit test covers every field without a database, and the
// console's change list, the confirm dialog and Publish's "nothing to publish" all read one answer.
//
// Values are compared field by field, never as JSON text: a snapshot read back from jsonb has its
// keys in Postgres's order ({"bn", "en"}), the draft's in ours ({ en, bn }), so the same words
// would look changed.

function sameText(a: LocalizedText, b: LocalizedText): boolean {
  return a.en === b.en && a.bn === b.bn;
}

function sameBadge(a: LocalizedText | null, b: LocalizedText | null): boolean {
  return a === null || b === null ? a === b : sameText(a, b);
}

function sameBullets(a: readonly LocalizedText[], b: readonly LocalizedText[]): boolean {
  return (
    a.length === b.length &&
    a.every((line, index) => {
      const other = b[index];
      return other !== undefined && sameText(line, other);
    })
  );
}

// As a map, not in list order: a release made before a key was added to PLAN_FEATURE_KEYS keeps
// the order of its day, and the same entitlements must still compare equal
function sameEntitlements(
  a: PlanSnapshotProduct['entitlements'],
  b: PlanSnapshotProduct['entitlements'],
): boolean {
  if (a.length !== b.length) return false;
  const limits = new Map(a.map((entitlement) => [entitlement.key, entitlement.limit]));
  return b.every((entitlement) => limits.get(entitlement.key) === entitlement.limit);
}

function amountOf(product: PlanSnapshotProduct | undefined, interval: string): string | null {
  return product?.prices.find((price) => price.interval === interval)?.amount ?? null;
}

// The prices that differ, per interval, from the website's to the draft's. By amount, not by the
// price row's id: "1500" and "1500.0000" are one price, and a price typed back to what the website
// sells is no change
function priceChanges(
  live: PlanSnapshotProduct | undefined,
  draft: PlanSnapshotProduct | undefined,
): PlanChange['prices'] {
  const changes: PlanChange['prices'] = [];
  for (const interval of PLAN_INTERVALS) {
    const from = amountOf(live, interval);
    const to = amountOf(draft, interval);
    const same = from === null || to === null ? from === to : compareMoney(from, to) === 0;
    if (!same) changes.push({ interval, from, to });
  }
  return changes;
}

function changedFields(
  live: PlanSnapshotProduct,
  draft: PlanSnapshotProduct,
  moved: boolean,
): PlanChangeField[] {
  const fields: PlanChangeField[] = [];
  if (live.code !== draft.code) fields.push('code');
  if (!sameText(live.name, draft.name)) fields.push('name');
  if (!sameText(live.audience, draft.audience)) fields.push('audience');
  if (!sameBullets(live.bullets, draft.bullets)) fields.push('bullets');
  if (!sameBadge(live.badge, draft.badge)) fields.push('badge');
  if (live.highlight !== draft.highlight) fields.push('highlight');
  if (live.showOnWebsite !== draft.showOnWebsite) fields.push('showOnWebsite');
  if (live.contactSales !== draft.contactSales) fields.push('contactSales');
  if (priceChanges(live, draft).length > 0) fields.push('prices');
  if (!sameEntitlements(live.entitlements, draft.entitlements)) fields.push('entitlements');
  if (moved) fields.push('order');
  return fields;
}

// The products in both, in each side's order. A product's place counts as moved only against the
// others that are in both: adding a card at the top moves nobody else's place among them, so the
// list does not say "order" on every card
function commonOrder(products: readonly PlanSnapshotProduct[], inBoth: ReadonlySet<string>) {
  return new Map(
    products
      .filter((product) => inBoth.has(product.id))
      .map((product, index) => [product.id, index]),
  );
}

// live = null before the first publish: every draft product is then "added". In the draft's
// order, then the removed ones in the website's order
export function planChanges(live: PlanSnapshot | null, draft: PlanSnapshot): PlanChange[] {
  const liveProducts = live?.products ?? [];
  const liveById = new Map(liveProducts.map((product) => [product.id, product]));
  const draftIds = new Set(draft.products.map((product) => product.id));
  const inBoth = new Set([...draftIds].filter((id) => liveById.has(id)));
  const liveOrder = commonOrder(liveProducts, inBoth);
  const draftOrder = commonOrder(draft.products, inBoth);

  const changes: PlanChange[] = [];
  for (const product of draft.products) {
    const before = liveById.get(product.id);
    if (before === undefined) {
      changes.push({
        productId: product.id,
        code: product.code,
        name: product.name.en,
        kind: 'added',
        fields: [],
        prices: priceChanges(undefined, product),
      });
      continue;
    }
    const moved = liveOrder.get(product.id) !== draftOrder.get(product.id);
    const fields = changedFields(before, product, moved);
    if (fields.length > 0) {
      changes.push({
        productId: product.id,
        code: product.code,
        name: product.name.en,
        kind: 'changed',
        fields,
        prices: priceChanges(before, product),
      });
    }
  }
  for (const product of liveProducts) {
    if (draftIds.has(product.id)) continue;
    changes.push({
      productId: product.id,
      code: product.code,
      name: product.name.en,
      kind: 'removed',
      fields: [],
      prices: priceChanges(product, undefined),
    });
  }
  return changes;
}
```

`planChanges()` compares the live release with the draft, per product. It is a pure function (no database), so its
unit test can cover every field. The draft screen, the confirm dialog (23b) and Publish's "nothing to publish" all
use this one answer, so they can never disagree.

**Field by field, never as JSON text.** A snapshot read back from `jsonb` has its keys in Postgres's order: `jsonb`
sorts an object's keys (shorter first, then alphabetically), so `{ en, bn }` comes back as `{ bn, en }`.
`JSON.stringify` of the same words would then differ, and every product would look changed after the first publish.

**Entitlements as a map,** not in list order. A release made before a new key was added to `PLAN_FEATURE_KEYS` keeps
the order of its day; the same entitlements must still compare equal.

**Prices by amount, never by the row's id.** `'1500'` and `'1500.0000'` are one price (`compareMoney`), and a price
typed back to what the website sells is no change, even though the draft now points at a newer row with that amount.

**"Order" only among the products in both.** If a new card goes at the top, every other card's index grows by one,
but none of them moved against the others. Comparing indexes inside the list of shared products marks only a real
move (a swap marks both).

The list comes in the draft's order, then the removed products in the website's order. Added and removed products
carry their prices (`from: null` or `to: null`), so the confirm dialog can say "New: Growth, ৳3,000 a month".

```ts
import type { PlanSnapshot, PlanSnapshotProduct } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { planChanges } from './plan-changes.js';

const STARTER = '0192f0c4-7b6e-7c1a-9d2e-000000000001';
const GROWTH = '0192f0c4-7b6e-7c1a-9d2e-000000000002';
const USERS = '0192f0c4-7b6e-7c1a-9d2e-000000000003';

function product(id: string, code: string, changes: Partial<PlanSnapshotProduct> = {}) {
  return {
    id,
    code,
    type: 'plan',
    name: { en: code, bn: null },
    audience: { en: `For ${code}`, bn: null },
    bullets: [{ en: 'Sales and stock', bn: 'বিক্রি আর স্টক' }],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    prices: [
      { id: `${id.slice(0, -1)}9`, interval: 'month', currency: 'BDT', amount: '1500.0000' },
    ],
    entitlements: [
      { key: 'feature.pos', limit: null },
      { key: 'limit.users', limit: 5 },
    ],
    ...changes,
  } satisfies PlanSnapshotProduct;
}

function snapshot(...products: PlanSnapshotProduct[]): PlanSnapshot {
  return { format: 1, products };
}

describe('planChanges', () => {
  it('lists every product as added before the first publish', () => {
    const changes = planChanges(null, snapshot(product(STARTER, 'starter')));
    expect(changes).toEqual([
      {
        productId: STARTER,
        code: 'starter',
        name: 'starter',
        kind: 'added',
        fields: [],
        prices: [{ interval: 'month', from: null, to: '1500.0000' }],
      },
    ]);
  });

  it('says nothing when the draft is the release, whatever order jsonb gave the keys', () => {
    const live = snapshot(product(STARTER, 'starter'));
    // What Postgres hands back: { bn, en }, and the entitlements in another order
    const draft = snapshot(
      product(STARTER, 'starter', {
        bullets: [{ bn: 'বিক্রি আর স্টক', en: 'Sales and stock' }],
        entitlements: [
          { key: 'limit.users', limit: 5 },
          { key: 'feature.pos', limit: null },
        ],
        prices: [{ id: 'other', interval: 'month', currency: 'BDT', amount: '1500' }],
      }),
    );
    expect(planChanges(live, draft)).toEqual([]);
  });

  it('names each changed field and the price from the website to the draft', () => {
    const live = snapshot(product(STARTER, 'starter'));
    const draft = snapshot(
      product(STARTER, 'starter', {
        name: { en: 'starter', bn: 'স্টার্টার' },
        badge: { en: 'Most popular', bn: null },
        prices: [
          { id: 'a', interval: 'month', currency: 'BDT', amount: '1800.0000' },
          { id: 'b', interval: 'year', currency: 'BDT', amount: '18000.0000' },
        ],
        entitlements: [{ key: 'feature.pos', limit: null }],
      }),
    );
    expect(planChanges(live, draft)).toEqual([
      {
        productId: STARTER,
        code: 'starter',
        name: 'starter',
        kind: 'changed',
        fields: ['name', 'badge', 'prices', 'entitlements'],
        prices: [
          { interval: 'month', from: '1500.0000', to: '1800.0000' },
          { interval: 'year', from: null, to: '18000.0000' },
        ],
      },
    ]);
  });

  it('marks a swap as order, but not the cards after a new one at the top', () => {
    const live = snapshot(product(STARTER, 'starter'), product(GROWTH, 'growth'));
    const swapped = planChanges(
      live,
      snapshot(product(GROWTH, 'growth'), product(STARTER, 'starter')),
    );
    expect(swapped.map((change) => [change.code, change.fields])).toEqual([
      ['growth', ['order']],
      ['starter', ['order']],
    ]);

    const added = planChanges(
      live,
      snapshot(
        product(USERS, 'users_addon', { type: 'addon' }),
        product(STARTER, 'starter'),
        product(GROWTH, 'growth'),
      ),
    );
    expect(added.map((change) => [change.code, change.kind])).toEqual([['users_addon', 'added']]);
  });

  it('lists an archived product as removed, after the draft ones', () => {
    const live = snapshot(product(STARTER, 'starter'), product(GROWTH, 'growth'));
    const changes = planChanges(live, snapshot(product(GROWTH, 'growth', { highlight: true })));
    expect(changes.map((change) => [change.code, change.kind, change.fields])).toEqual([
      ['growth', 'changed', ['highlight']],
      ['starter', 'removed', []],
    ]);
    expect(changes[1]?.prices).toEqual([{ interval: 'month', from: '1500.0000', to: null }]);
  });
});
```

The second test is the one that matters most: it gives the draft the keys in `jsonb`'s order, the entitlements in
another order and the amount without decimals, and expects no change at all.

### The plans service

```ts
import { Injectable } from '@nestjs/common';
import {
  type AuditValue,
  compareMoney,
  type CreatePlanProductInput,
  MAX_PLAN_PRODUCTS,
  PLAN_INTERVALS,
  type PlanEntitlement,
  type PlanInterval,
  type PlanPriceHistory,
  type PlanProduct,
  type PlanProductList,
  type planProductQuerySchema,
  type UpdatePlanProductInput,
} from '@omnivo/contracts';
import { planEntitlements, planPrices, planProducts, users } from '@omnivo/db';
import { and, asc, count, desc, eq, gt, isNull, lt, max, sql } from 'drizzle-orm';
import type { z } from 'zod';

import { created, diff } from '../common/audit/audit.js';
import { isCheckViolation, isUniqueViolation } from '../common/db/pg-errors.js';
import { AppError, notFound, versionConflict } from '../common/http/app-error.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { lockDraft } from './plan-draft-lock.js';
import {
  type ProductRow,
  readArchivedProducts,
  readCurrentProducts,
  readProduct,
  readRelease,
} from './plan-read.js';

type ProductQuery = z.output<typeof planProductQuerySchema>;
// What the form saves, for a new product and a change alike (the type is chosen once, the
// version is the change's own)
type PlanFields = Omit<CreatePlanProductInput, 'type'>;

// ---------------------------------------------------------------------------------------------
// The errors

function codeTaken(): AppError {
  return new AppError(409, 'plan_code_taken', 'Another product has this code.', {
    fieldErrors: { code: ['plan_code_taken'] },
  });
}

function codeLocked(): AppError {
  return new AppError(409, 'plan_code_locked', 'A release has had this product.', {
    fieldErrors: { code: ['plan_code_locked'] },
  });
}

function archived(): AppError {
  return new AppError(409, 'plan_archived', 'The product is archived.');
}

// The database's answers in the form's words. The code's unique key covers archived products too
// (an old link to "growth" must never reach a new product of that name). The locked code is
// checked in TypeScript first; 0091's trigger is the guard for a bug that skips that check
function mapped(error: unknown): unknown {
  if (isUniqueViolation(error, 'plan_products_code_key')) return codeTaken();
  if (isCheckViolation(error, 'plan_products_code_locked')) return codeLocked();
  return error;
}

// ---------------------------------------------------------------------------------------------
// The audit log's values: plain strings, numbers and booleans (auditValueSchema)

function bulletsText(product: PlanProduct): string {
  return product.bullets.map((line) => `${line.en} / ${line.bn ?? ''}`).join('\n');
}

function entitlementsText(entitlements: readonly PlanEntitlement[]): string {
  return entitlements
    .map(({ key, limit }) => (limit === null ? key : `${key}=${String(limit)}`))
    .join(', ');
}

// Both sides of a change are read back from the database, so an amount is always "1500.0000" and
// an unchanged box is no change
function priceText(product: PlanProduct, interval: PlanInterval): string | null {
  return product.prices.find((price) => price.interval === interval)?.amount ?? null;
}

function snapshot(product: PlanProduct): Record<string, AuditValue> {
  return {
    code: product.code,
    type: product.type,
    name: product.name.en,
    nameBn: product.name.bn,
    audience: product.audience.en,
    audienceBn: product.audience.bn,
    bullets: bulletsText(product),
    badge: product.badge?.en ?? null,
    badgeBn: product.badge?.bn ?? null,
    highlight: product.highlight,
    showOnWebsite: product.showOnWebsite,
    contactSales: product.contactSales,
    monthPrice: priceText(product, 'month'),
    yearPrice: priceText(product, 'year'),
    entitlements: entitlementsText(product.entitlements),
  };
}

// ---------------------------------------------------------------------------------------------
// Writing

// The columns the form writes, from the checked input
function columnsOf(input: PlanFields) {
  return {
    code: input.code,
    nameEn: input.name.en,
    nameBn: input.name.bn,
    audienceEn: input.audience.en,
    audienceBn: input.audience.bn,
    bullets: input.bullets,
    badgeEn: input.badge?.en ?? null,
    badgeBn: input.badge?.bn ?? null,
    highlight: input.highlight,
    showOnWebsite: input.showOnWebsite,
    contactSales: input.contactSales,
  };
}

// A box per interval. Empty = no price; the same amount as now = the same row (no new id, so a
// "Save" with nothing changed makes no price); anything else = a new row (decision 4). An old row
// is never changed: from step 24 a subscription keeps the id of the price it bought
async function pricePointers(
  tx: Transaction,
  productId: string,
  input: PlanFields['prices'],
  current: PlanProduct | undefined,
  staffId: string,
): Promise<{ monthPriceId: string | null; yearPriceId: string | null }> {
  const pointers: Record<PlanInterval, string | null> = { month: null, year: null };
  for (const interval of PLAN_INTERVALS) {
    const amount = input[interval];
    if (amount === null) continue;
    const now = current?.prices.find((price) => price.interval === interval);
    if (now !== undefined && compareMoney(now.amount, amount) === 0) {
      pointers[interval] = now.id;
      continue;
    }
    const [row] = await tx
      .insert(planPrices)
      .values({ productId, interval, currency: 'BDT', amount, createdBy: staffId })
      .returning({ id: planPrices.id });
    if (!row) throw new Error('The price insert returned no row');
    pointers[interval] = row.id;
  }
  return { monthPriceId: pointers.month, yearPriceId: pointers.year };
}

// Replaced whole: the form sends the full list, and a key left out is a key taken away
async function replaceEntitlements(
  tx: Transaction,
  productId: string,
  entitlements: readonly PlanEntitlement[],
): Promise<void> {
  await tx.delete(planEntitlements).where(eq(planEntitlements.productId, productId));
  if (entitlements.length === 0) return;
  await tx
    .insert(planEntitlements)
    .values(
      entitlements.map(({ key, limit }) => ({ productId, featureKey: key, limitValue: limit })),
    );
}

// The product's row, locked until the transaction ends, after the version check: someone saved it
// after this form opened, so this save would undo their change
async function lockProduct(tx: Transaction, id: string, version: number): Promise<ProductRow> {
  const [row] = await tx.select().from(planProducts).where(eq(planProducts.id, id)).for('update');
  if (!row) throw notFound('Plan product');
  if (row.version !== version) throw versionConflict();
  return row;
}

// The last place on the pricing page now (0 when nothing is on it)
async function lastPlace(tx: Transaction): Promise<number> {
  const [row] = await tx
    .select({ last: max(planProducts.sortOrder) })
    .from(planProducts)
    .where(isNull(planProducts.archivedAt));
  return row?.last ?? 0;
}

async function mustRead(tx: Transaction, id: string): Promise<PlanProduct> {
  const product = await readProduct(tx, id);
  if (!product) throw notFound('Plan product');
  return product;
}

// Step 23a: the console's plans, modules and add-ons (adminPlans in the contracts). Every change
// is one transaction as omnivo_platform (PlatformDb.staff), under the draft's lock (lockDraft),
// with its audit row inside it. Nothing here touches a release: the website changes only on
// Publish (plan-releases.service.ts).
@Injectable()
export class PlansService {
  constructor(private readonly platformDb: PlatformDb) {}

  list(query: ProductQuery): Promise<PlanProductList> {
    return this.platformDb.staff(
      async (tx) => ({
        items:
          query.view === 'current' ? await readCurrentProducts(tx) : await readArchivedProducts(tx),
      }),
      { readOnly: true },
    );
  }

  get(id: string): Promise<PlanProduct> {
    return this.platformDb.staff((tx) => mustRead(tx, id), { readOnly: true });
  }

  // Every price the product ever had, newest first: which one the draft has now, and which one
  // the website sells (the newest release's)
  priceHistory(id: string): Promise<PlanPriceHistory> {
    return this.platformDb.staff(
      async (tx) => {
        const [product] = await tx
          .select({ month: planProducts.monthPriceId, year: planProducts.yearPriceId })
          .from(planProducts)
          .where(eq(planProducts.id, id));
        if (!product) throw notFound('Plan product');

        const live = await readRelease(tx);
        const liveIds = new Set(
          live?.snapshot.products.find((item) => item.id === id)?.prices.map((price) => price.id) ??
            [],
        );

        const rows = await tx
          .select({
            id: planPrices.id,
            interval: planPrices.interval,
            currency: planPrices.currency,
            amount: planPrices.amount,
            createdAt: planPrices.createdAt,
            creatorId: planPrices.createdBy,
            creatorName: users.fullName,
          })
          .from(planPrices)
          .leftJoin(users, and(eq(users.id, planPrices.createdBy), isNull(users.deletedAt)))
          .where(eq(planPrices.productId, id))
          .orderBy(desc(planPrices.createdAt), desc(planPrices.id));

        return {
          items: rows.map((row) => ({
            id: row.id,
            interval: row.interval,
            currency: row.currency,
            amount: row.amount,
            createdAt: row.createdAt.toISOString(),
            createdBy:
              row.creatorId === null || row.creatorName === null
                ? null
                : { id: row.creatorId, name: row.creatorName },
            draft: row.id === product.month || row.id === product.year,
            live: liveIds.has(row.id),
          })),
        };
      },
      { readOnly: true },
    );
  }

  // A new product goes last on the pricing page. Three steps in one transaction, because each
  // needs the one before: the product (a price points at it), its prices, then the product's
  // pointers to them
  create(input: CreatePlanProductInput): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const staffId = currentStaffId();

      // Archived ones count too: they stay in the table for good
      const [total] = await tx.select({ value: count() }).from(planProducts);
      if ((total?.value ?? 0) >= MAX_PLAN_PRODUCTS) {
        throw new AppError(409, 'plan_too_many', 'The console keeps 100 products at most.');
      }

      try {
        const [row] = await tx
          .insert(planProducts)
          .values({
            ...columnsOf(input),
            type: input.type,
            sortOrder: (await lastPlace(tx)) + 1,
            createdBy: staffId,
            updatedBy: staffId,
          })
          .returning({ id: planProducts.id });
        if (!row) throw new Error('The product insert returned no row');

        const pointers = await pricePointers(tx, row.id, input.prices, undefined, staffId);
        if (pointers.monthPriceId !== null || pointers.yearPriceId !== null) {
          await tx.update(planProducts).set(pointers).where(eq(planProducts.id, row.id));
        }
        await replaceEntitlements(tx, row.id, input.entitlements);

        const product = await mustRead(tx, row.id);
        await platformAudit(tx, {
          action: 'plan.created',
          entityType: 'plan',
          entityId: product.id,
          changes: created(snapshot(product)),
        });
        return product;
      } catch (error) {
        throw mapped(error);
      }
    });
  }

  update(id: string, input: UpdatePlanProductInput): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const staffId = currentStaffId();
      const row = await lockProduct(tx, id, input.version);
      if (row.archivedAt !== null) throw archived();
      // Before any write, so the answer is the box's own error, not the trigger's
      if (row.releasedAt !== null && row.code !== input.code) throw codeLocked();

      const before = await mustRead(tx, id);
      try {
        const pointers = await pricePointers(tx, id, input.prices, before, staffId);
        await replaceEntitlements(tx, id, input.entitlements);
        // One UPDATE for the fields and the pointers together, so "Talk to us" and its emptied
        // prices change at once (plan_products_contact_sales_check holds after every statement)
        await tx
          .update(planProducts)
          .set({
            ...columnsOf(input),
            ...pointers,
            updatedBy: staffId,
            version: sql`${planProducts.version} + 1`,
          })
          .where(eq(planProducts.id, id));
      } catch (error) {
        throw mapped(error);
      }

      const after = await mustRead(tx, id);
      await platformAudit(tx, {
        action: 'plan.updated',
        entityType: 'plan',
        entityId: id,
        changes: diff(snapshot(before), snapshot(after)),
      });
      return after;
    });
  }

  // One place up or down the pricing page: the product swaps places with its neighbour in one
  // UPDATE. Two UPDATEs would fail on the first, because for a moment both would have one place;
  // one statement works because the unique key is deferrable (0091's step 5).
  //
  // Only the moved product's version goes up. The place is not a field of the form, so a
  // neighbour that moved a place is not a changed product: its open form still saves
  move(id: string, input: { direction: 'up' | 'down'; version: number }): Promise<PlanProductList> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const staffId = currentStaffId();
      const row = await lockProduct(tx, id, input.version);
      if (row.archivedAt !== null || row.sortOrder === null) throw archived();

      const up = input.direction === 'up';
      const [neighbour] = await tx
        .select({ id: planProducts.id, sortOrder: planProducts.sortOrder })
        .from(planProducts)
        .where(
          and(
            isNull(planProducts.archivedAt),
            up
              ? lt(planProducts.sortOrder, row.sortOrder)
              : gt(planProducts.sortOrder, row.sortOrder),
          ),
        )
        .orderBy(up ? desc(planProducts.sortOrder) : asc(planProducts.sortOrder))
        .limit(1);
      if (neighbour?.sortOrder == null) {
        throw new AppError(409, 'plan_move_edge', 'The product is at that end already.');
      }

      const moved = sql`${planProducts.id} = ${row.id}`;
      await tx
        .update(planProducts)
        .set({
          sortOrder: sql`CASE WHEN ${moved} THEN ${neighbour.sortOrder}::int ELSE ${row.sortOrder}::int END`,
          version: sql`CASE WHEN ${moved} THEN ${planProducts.version} + 1 ELSE ${planProducts.version} END`,
          updatedBy: sql`CASE WHEN ${moved} THEN ${staffId}::uuid ELSE ${planProducts.updatedBy} END`,
        })
        .where(sql`${planProducts.id} IN (${row.id}, ${neighbour.id})`);

      await platformAudit(tx, {
        action: 'plan.moved',
        entityType: 'plan',
        entityId: id,
        changes: { sortOrder: { from: row.sortOrder, to: neighbour.sortOrder } },
      });
      return { items: await readCurrentProducts(tx) };
    });
  }

  // Off the pricing page at the next publish. The product keeps its row, prices and entitlements
  // (a subscriber of it keeps them too, from step 24); its place goes, and the ones after it move
  // up one, so the places stay 1, 2, 3… with no gap
  archive(id: string, version: number): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const row = await lockProduct(tx, id, version);
      if (row.archivedAt !== null || row.sortOrder === null) throw archived();

      await tx
        .update(planProducts)
        .set({
          archivedAt: sql`now()`,
          sortOrder: null,
          updatedBy: currentStaffId(),
          version: sql`${planProducts.version} + 1`,
        })
        .where(eq(planProducts.id, id));
      // Every later one minus 1 in one statement: the deferrable key checks the end result
      await tx
        .update(planProducts)
        .set({ sortOrder: sql`${planProducts.sortOrder} - 1` })
        .where(and(isNull(planProducts.archivedAt), gt(planProducts.sortOrder, row.sortOrder)));

      await platformAudit(tx, {
        action: 'plan.archived',
        entityType: 'plan',
        entityId: id,
        changes: { sortOrder: { from: row.sortOrder, to: null } },
      });
      return mustRead(tx, id);
    });
  }

  // Back in the draft, last on the pricing page. No count check: an archived product was counted
  // all along
  restore(id: string, version: number): Promise<PlanProduct> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const row = await lockProduct(tx, id, version);
      if (row.archivedAt === null) {
        throw new AppError(409, 'plan_not_archived', 'The product is not archived.');
      }

      const place = (await lastPlace(tx)) + 1;
      await tx
        .update(planProducts)
        .set({
          archivedAt: null,
          sortOrder: place,
          updatedBy: currentStaffId(),
          version: sql`${planProducts.version} + 1`,
        })
        .where(eq(planProducts.id, id));

      await platformAudit(tx, {
        action: 'plan.restored',
        entityType: 'plan',
        entityId: id,
        changes: { sortOrder: { from: null, to: place } },
      });
      return mustRead(tx, id);
    });
  }
}
```

Every change here is one transaction as `omnivo_platform`, under the draft's lock, with its audit row inside it.
Nothing here touches a release: the website changes only on Publish.

**The errors.** `mapped()` turns the database's two answers into the form's words, each under the `code` box
(`fieldErrors`): the unique key on the code (archived products too, so an old link to `growth` never reaches a new
product of that name) and part 2's trigger for a released code. The service checks the locked code in TypeScript
before any write, so the person normally gets the box's error from that check; the trigger is the guard for a bug
that skips it.

**The audit values** must be plain strings, numbers and booleans (`auditValueSchema`), so the lists become text: a
bullet is `"English / Bangla"`, an entitlement `"limit.users=5"`. Both sides of every change are read back from the
database (`mustRead`) before they are compared, so an amount is always `"1500.0000"` on both sides, and a save with
nothing changed writes an entry with no changes, not a false one.

**`pricePointers()`** is decision 4. For each interval: an empty box means no price; the same amount as now keeps
the same row, so a "Save" with nothing changed makes no new price row and the price keeps its id; anything else is a
new row. An old row is never touched (the grants and part 2's trigger refuse it anyway). (Decision 31: a price typed
back to an older amount still gets a new row, not the old one back. The history then reads in time order, and the
change list compares amounts, so the website sees no difference.)

**`replaceEntitlements()`** deletes and inserts. The form always sends the whole list, and a key left out is a key
taken away; working out which rows to update, insert or delete would be more code for the same result.

**`lockProduct()`** takes the row with `SELECT … FOR UPDATE` and checks the version. `FOR UPDATE` needs the `UPDATE`
right on at least one column, which part 2's grant gives. The version check is the usual optimistic lock: someone
saved this product after the form opened, so this save would undo their change (`version_conflict`).

**`create()`** has three writes in one transaction, because each needs the one before: the product (a price points
at it), its prices, then the product's pointers to them. The count check includes archived products: they stay in
the table for good. It runs under the draft's lock, so two creates cannot both pass at 99.

**`update()`** refuses an archived product (`plan_archived`): an archived product is not in the draft, so the person
restores it first (decision 32). The price rows are written first, then one `UPDATE` sets the fields and the
pointers together. That order matters for "Talk to us": the check `plan_products_contact_sales_check` holds after
every statement, so ticking "Talk to us" and emptying the prices must happen in the same statement.

**`move()`** swaps two places in one `UPDATE` with a `CASE`. Two `UPDATE`s would fail on the first one: for a moment
both products would have the same place. One statement works because part 2 made the unique key deferrable, so it is
checked at the end of the statement. Only the moved product's version goes up. (Decision 33: the place is not a field
of the edit form, so a neighbour that moved a place is not a changed product, and its open form still saves. The
answer is the whole list, so the console shows the real order after every move.) `neighbour?.sortOrder == null`
covers both "no neighbour" and the type's `null`, which cannot happen on a product that is not archived.

**`archive()`** sets the place to `NULL`, then moves every later product up one place in one statement, so the
places stay 1, 2, 3 with no gap. The second statement also relies on the deferrable key: moving 3 → 2 while the old 2
is not moved yet would clash after one row under a plain key. **`restore()`** puts the product last; no count check,
because an archived product was counted all along.

**`priceHistory()`** marks each row `draft` (a pointer points at it) and `live` (the newest release has it). The live
ids come from the release's snapshot, not from the products: the website sells what was published, whatever the
draft says now.

### The releases service

```ts
import { createHash, randomBytes } from 'node:crypto';

// Step 23a: a preview link's token. 32 random bytes (256 bits) as 43 base64url characters, inside
// the contract's 20 to 512 (planPreviewTokenSchema). Only its SHA-256 is kept
// (plan_preview_tokens), like a share link's (documents/share-token.ts): the token is random, not
// a password a person chose, so a fast hash is enough, and a database dump opens no preview.
// Apart from both services, because the console makes the token and the website's route checks it
export function hashPreviewToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newPreviewToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashPreviewToken(token) };
}
```

A preview token is 32 random bytes in base64url (43 characters, inside the contract's 20 to 512). Only its SHA-256
is kept, like a share link's (`documents/share-token.ts`). In a file of its own, because the console makes the token
and the website's route checks it, and neither service should import the other.

```ts
import { Injectable } from '@nestjs/common';
import {
  PLAN_PREVIEW_MINUTES,
  type PlanDraft,
  type PlanPreviewLink,
  type PlanRelease,
  type PlanReleasePage,
  type planReleaseQuerySchema,
  type PlanReleaseSummary,
  type PlanSnapshot,
  type PublishPlansInput,
  type RestorePlanReleaseInput,
} from '@omnivo/contracts';
import { planPreviewTokens, planProducts, planReleases } from '@omnivo/db';
import { and, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import { z } from 'zod';

import { created } from '../common/audit/audit.js';
import { isCheckViolation, isUniqueViolation } from '../common/db/pg-errors.js';
import { AppError, notFound } from '../common/http/app-error.js';
import { decodeCursor, toPage } from '../common/pagination/cursor.js';
import type { Transaction } from '../common/tenant/with-tenant.js';
import { platformAudit } from '../platform/platform-audit.js';
import { PlatformDb } from '../platform/platform-db.js';
import { currentStaffId } from '../platform/staff-context.js';
import { planChanges } from './plan-changes.js';
import { lockDraft } from './plan-draft-lock.js';
import { readDraftSnapshot, readRelease, readReleaseSummaries } from './plan-read.js';
import { newPreviewToken } from './preview-token.js';

type ReleaseQuery = z.output<typeof planReleaseQuerySchema>;

// [number]: newest first. The number is unique and only goes up, so it alone is a full keyset
const cursorSchema = z.tuple([z.number().int().min(1)]);

function conflict(): AppError {
  return new AppError(
    409,
    'plan_release_conflict',
    'Someone published after this page was loaded. Reload it and publish again.',
  );
}

function unchanged(): AppError {
  return new AppError(409, 'plan_release_unchanged', 'The website shows this already.');
}

// The release's two guards in the person's words. The draft's lock makes both unreachable from
// this API (the second publisher waits, then fails the basedOn check below), so they are the
// net under it: a publish made another way, or a lock that a later change forgets to take
function mapped(error: unknown): unknown {
  if (
    isUniqueViolation(error, 'plan_releases_number_key') ||
    isCheckViolation(error, 'plan_releases_number_next')
  ) {
    return conflict();
  }
  return error;
}

// Step 23a: the draft as a whole, its preview, and the releases (adminPlanReleases in the
// contracts). Publish and restore make a release; nothing here changes a product's fields.
@Injectable()
export class PlanReleasesService {
  constructor(private readonly platformDb: PlatformDb) {}

  // The draft as Publish would copy it, the release on the website now, and what would change
  draft(): Promise<PlanDraft> {
    return this.platformDb.staff(
      async (tx) => {
        const live = await readRelease(tx);
        const snapshot = await readDraftSnapshot(tx);
        return {
          live: live?.summary ?? null,
          snapshot,
          changes: planChanges(live?.snapshot ?? null, snapshot),
        };
      },
      { readOnly: true },
    );
  }

  // A link that lets the website draw the draft for PLAN_PREVIEW_MINUTES (public-plans.service
  // .ts). The ended links are deleted here, so the table holds only the few that still work
  previewLink(): Promise<PlanPreviewLink> {
    return this.platformDb.staff(async (tx) => {
      await tx.delete(planPreviewTokens).where(lte(planPreviewTokens.expiresAt, sql`now()`));

      const { token, hash } = newPreviewToken();
      // The database's clock for both days, so expires_at > created_at holds exactly
      const [row] = await tx
        .insert(planPreviewTokens)
        .values({
          tokenHash: hash,
          expiresAt: sql`now() + make_interval(mins => ${PLAN_PREVIEW_MINUTES})`,
          createdBy: currentStaffId(),
        })
        .returning({ id: planPreviewTokens.id, expiresAt: planPreviewTokens.expiresAt });
      if (!row) throw new Error('The preview token insert returned no row');

      const expiresAt = row.expiresAt.toISOString();
      // Never the token itself: the log is read by more people than may open a preview
      await platformAudit(tx, {
        action: 'plan_preview.created',
        entityType: 'plan_preview',
        entityId: row.id,
        changes: created({ expiresAt }),
      });
      return { token, expiresAt };
    });
  }

  listReleases(query: ReleaseQuery): Promise<PlanReleasePage> {
    const cursor = decodeCursor(query.cursor, cursorSchema);
    return this.platformDb.staff(
      async (tx) => {
        const rows = await readReleaseSummaries(
          tx,
          cursor === undefined ? undefined : lt(planReleases.number, cursor[0]),
          query.limit + 1,
        );
        return toPage(rows, query.limit, (last) => [last.number]);
      },
      { readOnly: true },
    );
  }

  getRelease(id: string): Promise<PlanRelease> {
    return this.platformDb.staff(
      async (tx) => {
        const release = await readRelease(tx, id);
        if (!release) throw notFound('Plan release');
        return { ...release.summary, snapshot: release.snapshot };
      },
      { readOnly: true },
    );
  }

  // The draft, whole, as the next release (decision 3)
  publish(input: PublishPlansInput): Promise<PlanReleaseSummary> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const live = await readRelease(tx);
      checkBasedOn(live?.summary.number ?? null, input.basedOn);

      const snapshot = await readDraftSnapshot(tx);
      if (planChanges(live?.snapshot ?? null, snapshot).length === 0) throw unchanged();

      const release = await insertRelease(tx, {
        number: (live?.summary.number ?? 0) + 1,
        snapshot,
        note: input.note,
        restoredFrom: null,
      });
      // From now on these products' codes are fixed: the website's links name them. Only the
      // ones no release had before: released_at keeps the first day (0091's guard)
      const ids = snapshot.products.map((product) => product.id);
      if (ids.length > 0) {
        await tx
          .update(planProducts)
          .set({ releasedAt: new Date(release.publishedAt) })
          .where(and(inArray(planProducts.id, ids), isNull(planProducts.releasedAt)));
      }

      await platformAudit(tx, {
        action: 'plan_release.published',
        entityType: 'plan_release',
        entityId: release.id,
        changes: created({
          number: release.number,
          products: release.products,
          note: release.note,
        }),
      });
      return release;
    });
  }

  // An earlier release's snapshot again, as the next release. The draft does not change: the
  // console then shows the draft's own changes against the release put back
  restore(id: string, input: RestorePlanReleaseInput): Promise<PlanReleaseSummary> {
    return this.platformDb.staff(async (tx) => {
      await lockDraft(tx);
      const target = await readRelease(tx, id);
      if (!target) throw notFound('Plan release');
      const live = await readRelease(tx);
      checkBasedOn(live?.summary.number ?? null, input.basedOn);
      // The one on the website, or one that shows the same: a new number for no change would
      // only make the list longer
      if (live && planChanges(live.snapshot, target.snapshot).length === 0) throw unchanged();

      // No released_at to set: every product in it was in a release already, this one
      const release = await insertRelease(tx, {
        number: (live?.summary.number ?? 0) + 1,
        snapshot: target.snapshot,
        note: input.note,
        restoredFrom: target.summary.number,
      });

      await platformAudit(tx, {
        action: 'plan_release.restored',
        entityType: 'plan_release',
        entityId: release.id,
        changes: created({
          number: release.number,
          restoredFrom: target.summary.number,
          products: release.products,
          note: release.note,
        }),
      });
      return release;
    });
  }
}

// The release the person saw is still the one on the website. Two people looking at the same
// draft: the first publishes, the second's Publish is refused instead of publishing over a
// release they never saw. Under the draft's lock, so nobody can publish between this check and
// the insert
function checkBasedOn(liveNumber: number | null, basedOn: number | null): void {
  if (liveNumber !== basedOn) throw conflict();
}

async function insertRelease(
  tx: Transaction,
  values: {
    number: number;
    snapshot: PlanSnapshot;
    note: string | null;
    restoredFrom: number | null;
  },
): Promise<PlanReleaseSummary> {
  try {
    const [row] = await tx
      .insert(planReleases)
      .values({ ...values, publishedBy: currentStaffId() })
      .returning({ id: planReleases.id });
    if (!row) throw new Error('The release insert returned no row');
    // Read back with the publisher's name, as the list shows it
    const release = await readRelease(tx, row.id);
    if (!release) throw new Error('The new release cannot be read back');
    return release.summary;
  } catch (error) {
    throw mapped(error);
  }
}
```

**`draft()`** reads the live release and the draft in one read-only transaction, so the change list compares one
moment of both.

**`previewLink()`** first deletes the ended links, so the table holds only the few that still work (part 2 chose
rows over signed tokens with this in mind). Both days come from the database's clock (`now()`), so
`plan_preview_tokens_expires_check` (`expires_at > created_at`) can never fail because the API's clock and the
database's differ. The audit row has the expiry but never the token: more people read the log than may open a
preview.

**`publish()`**, step by step:

1. The draft's lock, so no save lands in the middle.
2. `checkBasedOn()`: the release the person saw must still be the one on the website. Two people look at the same
   draft; the first publishes; the second's Publish is refused (`plan_release_conflict`) instead of publishing over
   a release they never saw. The check is under the lock, so nobody can publish between the check and the insert.
3. Nothing to publish (`plan_release_unchanged`) when the change list is empty. That also covers the first publish of
   an empty draft: a release with no products would only make the website show an empty pricing section.
   (Decision 34.)
4. The release takes the next number. Part 2's trigger allows only that number, and its unique key refuses a second
   one. `mapped()` turns both into `plan_release_conflict`; with the lock, this API never reaches them, so they are
   the net under it (a publish made some other way, or a later change that forgets the lock).
5. `released_at` is set to the release's own `published_at` for the products that had none, so "when a release
   first had it" is exactly that release's time. Only the ones still `NULL`: part 2's trigger refuses a change of a
   day already set.

**`restore()`** publishes an earlier snapshot again as the next release, with `restoredFrom`. The same lock and
`basedOn` check. It is refused as unchanged when the website already shows the same thing, compared with
`planChanges()` like a publish, so restoring the live release, or one equal to it, does not add a number. The draft
does not change: after a restore, the draft screen shows the draft's own changes against the release put back,
which is exactly what Publish would do next. There is no `released_at` to set: every product in an old release was
released already.

### The website's side

```ts
import { Injectable } from '@nestjs/common';
import {
  type PlanSnapshot,
  type PublicPlan,
  type PublicPlanCatalog,
  planSnapshotSchema,
} from '@omnivo/contracts';
import { planPreviewTokens, planReleases } from '@omnivo/db';
import { and, desc, eq, gt, sql } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import { PlatformDb } from '../platform/platform-db.js';
import { readDraftSnapshot } from './plan-read.js';
import { hashPreviewToken } from './preview-token.js';

// What the pricing page shows of a release: the products on the website, in its order, without
// what only the console and step 24 read (the ids, the entitlements, showOnWebsite)
function publicProducts(snapshot: PlanSnapshot): PublicPlan[] {
  return snapshot.products
    .filter((product) => product.showOnWebsite)
    .map((product) => ({
      code: product.code,
      type: product.type,
      name: product.name,
      audience: product.audience,
      bullets: product.bullets,
      badge: product.badge,
      highlight: product.highlight,
      contactSales: product.contactSales,
      prices: product.prices,
    }));
}

// One answer for a token that is wrong, ended or deleted: telling them apart would help nobody
// but someone guessing
function previewInvalid(): AppError {
  return new AppError(404, 'plan_preview_invalid', 'The preview link is not valid any more.');
}

// Step 23a: the website's side (publicPlans in the contracts, decision 13). No sign-in: the
// prices are on the website for anyone. 23c's website calls it on its server and caches the page.
@Injectable()
export class PublicPlansService {
  constructor(private readonly platformDb: PlatformDb) {}

  // The newest release, as omnivo_public: it may read only a release's number, snapshot and day
  plans(): Promise<PublicPlanCatalog> {
    return this.platformDb.publicRead(async (tx) => {
      const [release] = await tx
        .select({
          number: planReleases.number,
          snapshot: planReleases.snapshot,
          publishedAt: planReleases.publishedAt,
        })
        .from(planReleases)
        .orderBy(desc(planReleases.number))
        .limit(1);
      // Before the first publish: the website hides its pricing section
      if (!release) return { release: null, publishedAt: null, preview: false, products: [] };
      return {
        release: release.number,
        publishedAt: release.publishedAt.toISOString(),
        preview: false,
        products: publicProducts(planSnapshotSchema.parse(release.snapshot)),
      };
    });
  }

  // The draft, as the pricing page would show it once published, for whoever holds a preview
  // token. Read only as omnivo_platform (PlatformDb.previewRead): the draft is closed to
  // omnivo_public, and a public route must never hold the console's right to write
  preview(token: string): Promise<PublicPlanCatalog> {
    return this.platformDb.previewRead(async (tx) => {
      const [found] = await tx
        .select({ id: planPreviewTokens.id })
        .from(planPreviewTokens)
        .where(
          and(
            eq(planPreviewTokens.tokenHash, hashPreviewToken(token)),
            gt(planPreviewTokens.expiresAt, sql`now()`),
          ),
        );
      if (!found) throw previewInvalid();
      const snapshot = await readDraftSnapshot(tx);
      // No release number: the draft is no release yet. preview: true tells the website not to
      // cache the page and to say it is a preview
      return {
        release: null,
        publishedAt: null,
        preview: true,
        products: publicProducts(snapshot),
      };
    });
  }
}
```

`publicProducts()` keeps only what the pricing page draws: the products shown on the website, without their ids,
their entitlements and `showOnWebsite`. The price ids stay, because step 24's sign-up sends the chosen one back. The
contract interceptor would also strip unknown fields, but writing the mapping out makes "what is public" readable in
one place.

**`plans()`** reads only the three columns `omnivo_public` was granted. Selecting `note` here would fail with
"permission denied": the grants, not this code, keep the team's notes private.

**`preview()`** answers one 404 for a token that is wrong, ended or deleted (`plan_preview_invalid`). Telling them
apart would help only someone guessing tokens. (Decision 35.) A preview has `release: null` (the draft is no release
yet) and `preview: true`, which tells 23c's website not to cache the page and to show that it is a preview.

### The controllers and the module

```ts
import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PlansService } from './plans.service.js';

type Routes = typeof routes.adminPlans;

// Step 23a: the Admin console's plans, modules and add-ons. Every route is auth 'staff' with its
// staff permission in the contract, so AuthGuard and StaffGuard guard them without a decorator
// here. Thin on purpose: each one hands its parsed input to the service
@Controller()
export class AdminPlansController {
  constructor(private readonly plans: PlansService) {}

  @Endpoint(routes.adminPlans.listProducts)
  listProducts({
    query,
  }: RouteInput<Routes['listProducts']>): Promise<RouteResponse<Routes['listProducts']>> {
    return this.plans.list(query);
  }

  @Endpoint(routes.adminPlans.getProduct)
  getProduct({
    params,
  }: RouteInput<Routes['getProduct']>): Promise<RouteResponse<Routes['getProduct']>> {
    return this.plans.get(params.id);
  }

  @Endpoint(routes.adminPlans.priceHistory)
  priceHistory({
    params,
  }: RouteInput<Routes['priceHistory']>): Promise<RouteResponse<Routes['priceHistory']>> {
    return this.plans.priceHistory(params.id);
  }

  @Endpoint(routes.adminPlans.createProduct)
  createProduct({
    body,
  }: RouteInput<Routes['createProduct']>): Promise<RouteResponse<Routes['createProduct']>> {
    return this.plans.create(body);
  }

  @Endpoint(routes.adminPlans.updateProduct)
  updateProduct({
    params,
    body,
  }: RouteInput<Routes['updateProduct']>): Promise<RouteResponse<Routes['updateProduct']>> {
    return this.plans.update(params.id, body);
  }

  @Endpoint(routes.adminPlans.moveProduct)
  moveProduct({
    params,
    body,
  }: RouteInput<Routes['moveProduct']>): Promise<RouteResponse<Routes['moveProduct']>> {
    return this.plans.move(params.id, body);
  }

  @Endpoint(routes.adminPlans.archiveProduct)
  archiveProduct({
    params,
    body,
  }: RouteInput<Routes['archiveProduct']>): Promise<RouteResponse<Routes['archiveProduct']>> {
    return this.plans.archive(params.id, body.version);
  }

  @Endpoint(routes.adminPlans.restoreProduct)
  restoreProduct({
    params,
    body,
  }: RouteInput<Routes['restoreProduct']>): Promise<RouteResponse<Routes['restoreProduct']>> {
    return this.plans.restore(params.id, body.version);
  }
}
```

```ts
import { Controller } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PlanReleasesService } from './plan-releases.service.js';

type Routes = typeof routes.adminPlanReleases;

// Step 23a: the draft as a whole, its preview link, and the releases. Publish and restore need
// platform.plans.publish (the contract says so; StaffGuard reads it), the rest only reading
@Controller()
export class AdminPlanReleasesController {
  constructor(private readonly releases: PlanReleasesService) {}

  @Endpoint(routes.adminPlanReleases.draft)
  draft(): Promise<RouteResponse<Routes['draft']>> {
    return this.releases.draft();
  }

  @Endpoint(routes.adminPlanReleases.previewLink)
  previewLink(): Promise<RouteResponse<Routes['previewLink']>> {
    return this.releases.previewLink();
  }

  @Endpoint(routes.adminPlanReleases.listReleases)
  listReleases({
    query,
  }: RouteInput<Routes['listReleases']>): Promise<RouteResponse<Routes['listReleases']>> {
    return this.releases.listReleases(query);
  }

  @Endpoint(routes.adminPlanReleases.getRelease)
  getRelease({
    params,
  }: RouteInput<Routes['getRelease']>): Promise<RouteResponse<Routes['getRelease']>> {
    return this.releases.getRelease(params.id);
  }

  @Endpoint(routes.adminPlanReleases.publish)
  publish({ body }: RouteInput<Routes['publish']>): Promise<RouteResponse<Routes['publish']>> {
    return this.releases.publish(body);
  }

  @Endpoint(routes.adminPlanReleases.restore)
  restore({
    params,
    body,
  }: RouteInput<Routes['restore']>): Promise<RouteResponse<Routes['restore']>> {
    return this.releases.restore(params.id, body);
  }
}
```

Both are thin, like every controller in the API: `@Endpoint` takes the method, path, status and guards from the
contract, and each handler hands its parsed input to the service. There is no guard decorator here; the contract's
`auth: 'staff'` and `staffPermission` are the guards.

```ts
import { Controller, Header } from '@nestjs/common';
import { type RouteInput, type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { PublicPlansService } from './public-plans.service.js';

type Routes = typeof routes.publicPlans;

// Step 23a: the website's two reads. no-store, like every /public/v1 answer: the API's answer is
// never the thing cached. 23c's website renders the page from it and the CDN caches that page
// (decision 13), so Publish clears one cache, not two. A preview must never be cached at all
@Controller()
export class PublicPlansController {
  constructor(private readonly publicPlans: PublicPlansService) {}

  @Endpoint(routes.publicPlans.plans)
  @Header('Cache-Control', 'no-store')
  plans(): Promise<RouteResponse<Routes['plans']>> {
    return this.publicPlans.plans();
  }

  @Endpoint(routes.publicPlans.preview)
  @Header('Cache-Control', 'no-store')
  preview({ body }: RouteInput<Routes['preview']>): Promise<RouteResponse<Routes['preview']>> {
    return this.publicPlans.preview(body.token);
  }
}
```

`Cache-Control: no-store`, like every `/public/v1` answer. The API's answer is never what is cached: 23c's website
renders the page from it and the CDN caches that page, so a publish clears one cache, not two. A preview must never be
cached at all.

```ts
import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { AdminPlanReleasesController } from './admin-plan-releases.controller.js';
import { AdminPlansController } from './admin-plans.controller.js';
import { PlanReleasesService } from './plan-releases.service.js';
import { PlansService } from './plans.service.js';
import { PublicPlansController } from './public-plans.controller.js';
import { PublicPlansService } from './public-plans.service.js';

// Step 23a: what Omnivo sells (decisions 2–7). The console's half (admin-*) and the website's half
// (public-*) share the readers (plan-read.ts), never a service, like the storefront's two halves:
// the website's runs as omnivo_public, the console's as omnivo_platform (PlatformDb)
@Module({
  imports: [PlatformModule],
  controllers: [AdminPlansController, AdminPlanReleasesController, PublicPlansController],
  providers: [PlansService, PlanReleasesService, PublicPlansService],
})
export class PlansModule {}
```

### Check

```sh
pnpm turbo build --filter='./packages/*'
pnpm --filter @omnivo/auth test
pnpm --filter @omnivo/api typecheck
pnpm --filter @omnivo/api test
pnpm exec eslint apps/api/src/plans apps/api/src/platform apps/api/src/auth packages/auth/src
pnpm exec depcruise apps/api/src packages/auth/src
```

All pass: auth 14 tests (6 new), API 289 unit tests. `contract.spec.ts`, which failed on purpose since part 1, now
passes: the API serves exactly the routes in the contracts.

A first version of part 4's integration test also ran against a real database (Postgres 17 in a container, every
migration, the real app): 12 steps from "no pricing before the first publish" through two releases, a restore, a
preview link and two publishes at once (one 201, one 409). All passed. Broken on purpose, and caught: with the role
check in `StaffGuard` switched off, 9 of the 12 fail (Support could add a product).

<!-- END PART 23a.3 -->

## Part 4: The API's tests

Part 3's routes are tested against a real database: Postgres 17 in a container, with every migration (0090 and 0091
too) and the real app. Two new files. One runs in `pnpm test:integration` and tests the routes. The other runs in
`pnpm test:tenant-leak`, next to `rls-coverage`, and tests the grants of 0091 with no app at all. No source file
changes in this part.

### The routes

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Auth } from '@omnivo/auth';
import {
  planDraftSchema,
  planPreviewLinkSchema,
  planPriceHistorySchema,
  type PlanProduct,
  type PlanProductFormValues,
  planProductListSchema,
  planProductSchema,
  planReleasePageSchema,
  planReleaseSchema,
  planReleaseSummarySchema,
  type Problem,
  problemSchema,
  publicPlanCatalogSchema,
  publicPlanSchema,
  type StaffRole,
} from '@omnivo/contracts';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AUTH } from '../infra/tokens.js';
import { createTestApp, testConfig } from '../testing/app.js';
import {
  startPostgres,
  startRedis,
  type TestPostgres,
  type TestRedis,
} from '../testing/containers.js';
import { bearer, type SignedIn, signUp } from '../testing/http.js';

// Step 23a: the plans API end to end, against a real database (migrations 0090 and 0091 included).
// The tests in "the draft, publish and the website" run in order and build on each other, like a
// catalog manager's day: add plans, change a price, publish, preview, publish again, put an older
// release back.

let pg: TestPostgres;
let redis: TestRedis;
let app: NestFastifyApplication;
// The superuser, for what no route does: adding staff (23b's command line does that), ending a
// preview link early, filling the table to its limit
let sql: postgres.Sql;
let member: SignedIn;
// Filled in beforeAll. catalog = a Catalog Manager, support = Support (reads only), nobody = a
// signed-in person who is not staff, leaver = a Catalog Manager who loses the role later
const tokens = { catalog: '', support: '', nobody: '', leaver: '' };

async function userIdOf(email: string): Promise<string> {
  const [user] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
  if (!user) throw new Error(`No user ${email}`);
  return user.id;
}

// A staff token as the Admin console's sign-in will make it in 23b. The staff row comes first,
// as the superuser: no route adds staff
async function staffToken(email: string, role: StaffRole | null): Promise<string> {
  const userId = await userIdOf(email);
  if (role !== null) {
    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${userId}, ${role})`;
  }
  const { token } = await app.get<Auth>(AUTH).signStaffToken({
    userId,
    sessionId: '0192f0c4-7b6e-7c1a-9d2e-3f4a5b6c7d91',
  });
  return token;
}

// A request as the Catalog Manager unless a token is given. '' sends no Authorization header
function send(
  method: 'GET' | 'POST' | 'PUT',
  url: string,
  payload?: object,
  token: string = tokens.catalog,
) {
  return app.inject({
    method,
    url,
    headers: token === '' ? {} : bearer(token),
    ...(payload && { payload }),
  });
}

// The status, then the problem body, so a failing test prints what the API said
async function refused(response: ReturnType<typeof send>, status: number): Promise<Problem> {
  const res = await response;
  expect(res.statusCode, res.body).toBe(status);
  return problemSchema.parse(res.json());
}

type Fields = Omit<PlanProductFormValues, 'type'>;

// The form as a person fills it in, for a plan with one month price and two entitlements
function fields(code: string, changes: Partial<Fields> = {}): Fields {
  return {
    code,
    name: { en: code.toUpperCase(), bn: '' },
    audience: { en: `For ${code}`, bn: '' },
    bullets: [{ en: 'Sales and stock', bn: 'বিক্রি আর স্টক' }],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    prices: { month: '1500', year: '' },
    entitlements: [
      { key: 'feature.pos', limit: null },
      { key: 'limit.users', limit: 5 },
    ],
    ...changes,
  };
}

function create(code: string, changes: Partial<Fields> = {}) {
  return send('POST', '/admin/plans', { type: 'plan', ...fields(code, changes) });
}

async function product(id: string): Promise<PlanProduct> {
  return planProductSchema.parse((await send('GET', `/admin/plans/${id}`)).json());
}

// Save the form. The version is the product's current one unless a test passes an old one
async function edit(id: string, code: string, changes: Partial<Fields>, version?: number) {
  return send('PUT', `/admin/plans/${id}`, {
    ...fields(code, changes),
    version: version ?? (await product(id)).version,
  });
}

function publish(basedOn: number | null, note = '', token = tokens.catalog) {
  return send('POST', '/admin/plan-releases', { note, basedOn }, token);
}

async function website() {
  const res = await app.inject({ method: 'GET', url: '/public/v1/plans' });
  expect(res.statusCode, res.body).toBe(200);
  return res;
}

beforeAll(async () => {
  [pg, redis] = await Promise.all([startPostgres(), startRedis()]);
  sql = postgres(pg.superuserUrl, { max: 2 });
  app = await createTestApp(testConfig({ databaseUrl: pg.appUrl, redisUrl: redis.url }));
  member = await signUp(app, {
    companyName: 'Rahman Garments',
    workspaceSlug: 'rahman',
    fullName: 'Farhana Rahman',
    email: 'farhana@rahman.test',
    password: 'correct horse battery',
  });
  // Staff are users like everyone else (decision 9), so each signs up first. The workspace that
  // sign-up makes does not matter here
  const people = [
    ['catalog', 'catalog_manager', 'Nusrat Jahan'],
    ['support', 'support', 'Sumi Akter'],
    ['nobody', null, 'Karim Uddin'],
    ['leaver', 'catalog_manager', 'Tanvir Hasan'],
  ] as const;
  for (const [key, role, fullName] of people) {
    const email = `${key}@omnivo.test`;
    await signUp(app, {
      companyName: `${fullName} Traders`,
      workspaceSlug: `staff-${key}`,
      fullName,
      email,
      password: 'correct horse battery',
    });
    tokens[key] = await staffToken(email, role);
  }
}, 180_000);

afterAll(async () => {
  await app.close();
  await sql.end();
  await Promise.all([pg.container.stop(), redis.container.stop()]);
});

describe('who may open the console', () => {
  it('refuses no token, a member token and a non-staff token', async () => {
    // 401 without a staff token at all; 403 for a real staff token of someone not on the team
    expect((await refused(send('GET', '/admin/plans', undefined, ''), 401)).code).toBe(
      'staff_only',
    );
    const asMember = send('GET', '/admin/plans', undefined, member.accessToken);
    expect((await refused(asMember, 401)).code).toBe('staff_only');
    const asNobody = send('GET', '/admin/plans', undefined, tokens.nobody);
    expect((await refused(asNobody, 403)).code).toBe('staff_only');
  });

  it('lets support read but not change', async () => {
    expect((await send('GET', '/admin/plans', undefined, tokens.support)).statusCode).toBe(200);
    const write = send('POST', '/admin/plans', { type: 'plan', ...fields('x1') }, tokens.support);
    expect((await refused(write, 403)).code).toBe('staff_permission_missing');
  });

  it('keeps the two kinds of token apart', async () => {
    // A staff token opens no workspace: its audience is the console's (decision 9)
    const workspace = send('GET', '/members', undefined, tokens.catalog);
    expect((await refused(workspace, 401)).code).toBe('sign_in_required');
    // A public route needs no token, and a staff token there changes nothing
    const site = await send('GET', '/public/v1/plans', undefined, tokens.catalog);
    expect(site.statusCode, site.body).toBe(200);
  });

  it('closes at once when the role is taken away or the account deleted', async () => {
    // The guard reads the role on every request (decision 27), so the token still being valid for
    // 15 minutes does not matter
    const leaverId = await userIdOf('leaver@omnivo.test');
    expect((await send('GET', '/admin/plans', undefined, tokens.leaver)).statusCode).toBe(200);
    await sql`DELETE FROM platform_staff WHERE user_id = ${leaverId}`;
    const noRole = send('GET', '/admin/plans', undefined, tokens.leaver);
    expect((await refused(noRole, 403)).code).toBe('staff_only');

    await sql`INSERT INTO platform_staff (user_id, role) VALUES (${leaverId}, 'catalog_manager')`;
    await sql`UPDATE users SET deleted_at = now() WHERE id = ${leaverId}`;
    const deleted = send('GET', '/admin/plans', undefined, tokens.leaver);
    expect((await refused(deleted, 403)).code).toBe('staff_only');
  });
});

describe('the draft, publish and the website', () => {
  let starterId = '';
  let growthId = '';

  it('shows no pricing before the first publish', async () => {
    expect(publicPlanCatalogSchema.parse((await website()).json())).toEqual({
      release: null,
      publishedAt: null,
      preview: false,
      products: [],
    });
  });

  it('adds products last, refuses a taken code and a price on Talk to us', async () => {
    const starter = planProductSchema.parse((await create('starter')).json());
    // The code is lower-cased by the contract, so "Growth" and "growth" are one code
    const growthRes = await create('Growth', { prices: { month: '3000', year: '30000' } });
    const growth = planProductSchema.parse(growthRes.json());
    starterId = starter.id;
    growthId = growth.id;
    expect([starter.sortOrder, growth.sortOrder]).toEqual([1, 2]);
    expect(growth.code).toBe('growth');
    expect(growth.prices.map((price) => [price.interval, price.amount])).toEqual([
      ['month', '3000.0000'],
      ['year', '30000.0000'],
    ]);

    expect((await refused(create('starter'), 409)).code).toBe('plan_code_taken');
    const talk = await refused(create('enterprise', { contactSales: true }), 400);
    expect(talk.fieldErrors).toMatchObject({ 'prices.month': ['plan_price_not_allowed'] });
  });

  it('keeps the price row when the amount is the same, makes a new one when it changes', async () => {
    const before = await product(starterId);
    // 1500.00 is 1500: the same amount, so the same row (decision 31)
    const sameRes = await edit(starterId, 'starter', { prices: { month: '1500.00', year: '' } });
    const same = planProductSchema.parse(sameRes.json());
    expect(same.prices[0]?.id).toBe(before.prices[0]?.id);

    const raisedRes = await edit(starterId, 'starter', { prices: { month: '1800', year: '' } });
    const raised = planProductSchema.parse(raisedRes.json());
    expect(raised.prices[0]?.id).not.toBe(before.prices[0]?.id);

    // Newest first. The old row stays for good: it is in nothing now, but it was
    const history = planPriceHistorySchema.parse(
      (await send('GET', `/admin/plans/${starterId}/prices`)).json(),
    );
    expect(history.items.map((row) => [row.amount, row.draft, row.live])).toEqual([
      ['1800.0000', true, false],
      ['1500.0000', false, false],
    ]);
    expect(history.items[0]?.createdBy?.name).toBe('Nusrat Jahan');

    // A form opened before these saves
    const stale = edit(starterId, 'starter', {}, before.version);
    expect((await refused(stale, 409)).code).toBe('version_conflict');
  });

  it('moves growth up in one statement', async () => {
    const growth = await product(growthId);
    const moveRes = await send('POST', `/admin/plans/${growthId}/move`, {
      direction: 'up',
      version: growth.version,
    });
    const list = planProductListSchema.parse(moveRes.json());
    expect(list.items.map((item) => [item.code, item.sortOrder])).toEqual([
      ['growth', 1],
      ['starter', 2],
    ]);
    // Already first
    const again = send('POST', `/admin/plans/${growthId}/move`, {
      direction: 'up',
      version: list.items[0]?.version,
    });
    expect((await refused(again, 409)).code).toBe('plan_move_edge');
  });

  it('publishes, then refuses the same again, a stale basedOn and support', async () => {
    const draft = planDraftSchema.parse((await send('GET', '/admin/plan-draft')).json());
    expect(draft.live).toBeNull();
    expect(draft.changes.map((change) => [change.code, change.kind])).toEqual([
      ['growth', 'added'],
      ['starter', 'added'],
    ]);

    const first = await publish(null, 'First prices');
    expect(first.statusCode, first.body).toBe(201);
    const release = planReleaseSummarySchema.parse(first.json());
    expect(release).toMatchObject({ number: 1, products: 2, note: 'First prices' });
    expect(release.restoredFrom).toBeNull();
    expect(release.publishedBy?.name).toBe('Nusrat Jahan');

    // Nothing changed since release 1
    expect((await refused(publish(1), 409)).code).toBe('plan_release_unchanged');
    // Someone who still sees "nothing published yet"
    expect((await refused(publish(null), 409)).code).toBe('plan_release_conflict');
    expect((await refused(publish(1, '', tokens.support), 403)).code).toBe(
      'staff_permission_missing',
    );
  });

  it('shows the website only what the pricing page draws', async () => {
    const res = await website();
    const body: unknown = res.json();
    // Exactly the contract's keys: no note, no publisher, no product id, no entitlements. Checked
    // on the raw answer, because a schema's parse would drop an extra key quietly
    expect(Object.keys(body as object).sort()).toEqual([
      'preview',
      'products',
      'publishedAt',
      'release',
    ]);
    const site = publicPlanCatalogSchema.parse(body);
    expect(site.release).toBe(1);
    expect(site.products.map((plan) => plan.code)).toEqual(['growth', 'starter']);
    const rawProducts = (body as { products: object[] }).products;
    for (const plan of rawProducts) {
      expect(Object.keys(plan).sort()).toEqual(Object.keys(publicPlanSchema.shape).sort());
    }
  });

  it('locks a released code, and archive and restore keep the places without a gap', async () => {
    const starter = await product(starterId);
    expect(starter.released).toBe(true);
    const renamed = edit(starterId, 'basic', { prices: { month: '1800', year: '' } });
    expect((await refused(renamed, 409)).fieldErrors).toEqual({ code: ['plan_code_locked'] });

    const growth = await product(growthId);
    const archived = planProductSchema.parse(
      (await send('POST', `/admin/plans/${growthId}/archive`, { version: growth.version })).json(),
    );
    expect(archived.sortOrder).toBeNull();
    expect(archived.archivedAt).not.toBeNull();
    // Starter closed the gap: first again
    const current = planProductListSchema.parse((await send('GET', '/admin/plans')).json());
    expect(current.items.map((item) => [item.code, item.sortOrder])).toEqual([['starter', 1]]);

    // Back at the end, not at its old place
    const restored = planProductSchema.parse(
      (
        await send('POST', `/admin/plans/${growthId}/restore`, { version: archived.version })
      ).json(),
    );
    expect(restored.sortOrder).toBe(2);
    const twice = send('POST', `/admin/plans/${growthId}/restore`, { version: restored.version });
    expect((await refused(twice, 409)).code).toBe('plan_not_archived');
  });

  it('previews the draft by token, and refuses a wrong or ended one the same way', async () => {
    const linkRes = await send('POST', '/admin/plan-draft/preview');
    expect(linkRes.statusCode, linkRes.body).toBe(201);
    const link = planPreviewLinkSchema.parse(linkRes.json());
    const preview = (token: string) =>
      app.inject({ method: 'POST', url: '/public/v1/plans/preview', payload: { token } });

    const drawn = await preview(link.token);
    expect(drawn.statusCode, drawn.body).toBe(200);
    const catalog = publicPlanCatalogSchema.parse(drawn.json());
    // The draft's order (starter first since the archive), not release 1's
    expect(catalog).toMatchObject({ release: null, preview: true });
    expect(catalog.products.map((plan) => plan.code)).toEqual(['starter', 'growth']);

    const wrong = await preview('x'.repeat(43));
    expect(wrong.statusCode).toBe(404);
    expect(problemSchema.parse(wrong.json()).code).toBe('plan_preview_invalid');

    // Ended: moved 20 minutes back, past its 15 (created_at too, for the table's check)
    await sql`
      UPDATE plan_preview_tokens
      SET created_at = now() - interval '20 minutes', expires_at = now() - interval '5 minutes'`;
    const ended = await preview(link.token);
    expect(ended.statusCode).toBe(404);
    expect(problemSchema.parse(ended.json()).code).toBe('plan_preview_invalid');
  });

  it('publishes a second release, pages the list and puts the first back', async () => {
    const draft = planDraftSchema.parse((await send('GET', '/admin/plan-draft')).json());
    expect(draft.changes.map((change) => [change.code, change.kind, change.fields])).toEqual([
      ['starter', 'changed', ['order']],
      ['growth', 'changed', ['order']],
    ]);
    const second = planReleaseSummarySchema.parse((await publish(1)).json());
    expect(second.number).toBe(2);

    // Newest first, one a page
    const page = planReleasePageSchema.parse(
      (await send('GET', '/admin/plan-releases?limit=1')).json(),
    );
    expect(page.items.map((item) => item.number)).toEqual([2]);
    expect(page.nextCursor).not.toBeNull();
    const nextRes = await send(
      'GET',
      `/admin/plan-releases?limit=1&cursor=${page.nextCursor ?? ''}`,
    );
    const firstId = planReleasePageSchema.parse(nextRes.json()).items[0]?.id ?? '';
    // A cursor the API never made
    const junk = send('GET', '/admin/plan-releases?cursor=bm90LWpzb24');
    expect((await refused(junk, 400)).code).toBe('invalid_cursor');

    const back = await send('POST', `/admin/plan-releases/${firstId}/restore`, {
      note: 'Undo',
      basedOn: 2,
    });
    expect(back.statusCode, back.body).toBe(201);
    expect(planReleaseSummarySchema.parse(back.json())).toMatchObject({
      number: 3,
      restoredFrom: 1,
    });
    // Release 3 shows what release 1 showed, so putting release 1 back again changes nothing
    const again = send('POST', `/admin/plan-releases/${firstId}/restore`, {
      note: '',
      basedOn: 3,
    });
    expect((await refused(again, 409)).code).toBe('plan_release_unchanged');

    const one = planReleaseSchema.parse(
      (await send('GET', `/admin/plan-releases/${firstId}`)).json(),
    );
    expect(one.snapshot.products.map((plan) => plan.code)).toEqual(['growth', 'starter']);
    expect(publicPlanCatalogSchema.parse((await website()).json()).release).toBe(3);
  });

  it('lets only one of two publishes at once through', async () => {
    await edit(growthId, 'growth', {
      highlight: true,
      prices: { month: '3000', year: '30000' },
    });
    // Both saw release 3. The draft's lock makes the second wait; it then sees release 4 and is
    // refused instead of publishing over a release its person never saw
    const answers = await Promise.all([publish(3), publish(3)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
  });

  it('empties both prices for Talk to us in one save, and hides a plan off the website', async () => {
    const talkRes = await edit(growthId, 'growth', {
      contactSales: true,
      prices: { month: '', year: '' },
    });
    expect(talkRes.statusCode, talkRes.body).toBe(200);
    expect(planProductSchema.parse(talkRes.json()).prices).toEqual([]);
    // A plan for one client: published, bought by a direct link, not on the pricing page
    const hidden = await create('rahman_custom', { showOnWebsite: false });
    expect(hidden.statusCode, hidden.body).toBe(201);

    expect((await publish(4)).statusCode).toBe(201);
    const site = publicPlanCatalogSchema.parse((await website()).json());
    expect(site.release).toBe(5);
    expect(site.products.map((plan) => [plan.code, plan.contactSales, plan.prices])).toEqual([
      ['starter', false, [expect.objectContaining({ interval: 'month', amount: '1800.0000' })]],
      ['growth', true, []],
    ]);
  });

  it('wrote the platform audit log, and nothing into a workspace log', async () => {
    const rows = await sql<{ action: string }[]>`SELECT action FROM platform_audit_logs`;
    expect(new Set(rows.map((row) => row.action))).toEqual(
      new Set([
        'plan.created',
        'plan.updated',
        'plan.moved',
        'plan.archived',
        'plan.restored',
        'plan_release.published',
        'plan_release.restored',
        'plan_preview.created',
      ]),
    );
    const [workspaceRows] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit_logs WHERE action LIKE 'plan%'`;
    expect(workspaceRows?.n).toBe(0);
  });
});

describe('the size of the catalog', () => {
  it('refuses a product past 100, archived ones counted', async () => {
    // Three products so far. 97 archived ones by SQL make 100: archived ones stay in the table
    // for good, so they count
    await sql`
      INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order, archived_at)
      SELECT gen_random_uuid(), 'old_' || n, 'plan', 'Old ' || n, 'An old plan', NULL, now()
      FROM generate_series(1, 97) AS n`;
    expect((await refused(create('one_more'), 409)).code).toBe('plan_too_many');
  });
});
```

The helpers first:

- `tokens` is filled in `beforeAll`, one token per kind of person: a Catalog Manager, Support (reads only), a person
  who signed in but is not staff, and a "leaver" who loses the role in a test. They start as `''` and not as
  `undefined`, so every `send()` gets a `string` and no test needs a non-null assertion.
- `staffToken()` writes the `platform_staff` row as the superuser, because no route adds staff (23b's command line
  does). The token itself comes from the app's own `Auth`, so it is signed exactly as the console's sign-in will sign
  it.
- `send()` uses the Catalog Manager's token unless a test passes another. `''` sends no `Authorization` header at
  all, which is a different case from a wrong token.
- `refused()` checks the status first and passes `res.body` as the message, so a failing test prints what the API
  said, not only "expected 409, got 500".
- `fields()` is the form as a person fills it in. It has no `type`, because the update has none (the type is chosen
  once); `create()` adds it. `edit()` reads the product's current version unless a test passes an old one, which is
  how the stale-form test makes a `version_conflict`.

**Who may open the console.** Four cases of the guard. No token at all is 401 `staff_only`; a member's token is 401
too, because its audience is the ERP's, so the staff verify never accepts it. A real staff token of someone who is
not on the team is 403 `staff_only` (decision 28). Support may read but gets `staff_permission_missing` on a write. A
staff token opens no workspace route (`sign_in_required`), and a public route ignores it. The last test is decision
27 at work: the token is still valid for 15 minutes, but a deleted `platform_staff` row, or a deleted account, closes
the console on the very next request. Without that, a person who leaves the team could still change prices for a
quarter of an hour.

**The draft, publish and the website.** These tests run in order and build on each other, like a catalog manager's
day. Each one checks a rule from part 3:

- Before the first publish the website gets `release: null` and no products, so 23c can hide its pricing section.
- A new product goes last. `Growth` becomes `growth`, because the contract lower-cases the code. A taken code is 409
  `plan_code_taken` (the unique key, mapped), and a price on "Talk to us" is a field error on the month's box.
- `1500.00` keeps the price row of `1500`, and `1800` makes a new one (decision 31). The price history shows both,
  newest first, with who made the new one. The old row stays: a price is never deleted.
- Moving Growth up swaps the two places in one statement. That works only because the `sort_order` key is
  deferrable (0091 step 5); a plain unique key would refuse it halfway. Moving the first one up again is
  `plan_move_edge`.
- The first publish is release 1. The same again is `plan_release_unchanged`. `basedOn: null` after release 1 is
  `plan_release_conflict`: that person still sees "nothing published yet".
- "Shows the website only what the pricing page draws" checks the raw JSON keys, not the parsed object. A Zod
  `parse` drops unknown keys quietly, so a test that only parsed would pass even if the API leaked the release's note
  or a product's entitlements.
- A released code is locked (`plan_code_locked` on the code box). Archiving closes the gap, and restoring puts the
  product at the end, not at its old place.
- A preview link draws the draft in the draft's order. A wrong token and an ended one get the same 404
  `plan_preview_invalid` (decision 35). The test ends the link by moving both `created_at` and `expires_at` back:
  moving only `expires_at` would break the table's check that a link ends after it was made.
- The second release, the paged list (one a page, then the cursor), a cursor the API never made (400
  `invalid_cursor`; `bm90LWpzb24` is base64url for `not-json`), and putting release 1 back as release 3. Putting it
  back a second time is `plan_release_unchanged`, because release 3 already shows the same.
- Two publishes at once, both based on release 3: one 201 and one 409. The draft's advisory lock makes the second
  wait; it then sees release 4 and is refused by `checkBasedOn`. Without the lock, both could read "release 3 is
  live" and both insert, and the unique key on the number would be the only guard.
- Growth becomes "Talk to us" with both prices emptied in one save, and a plan with `showOnWebsite: false` is added.
  After release 5 the website shows Growth with no prices and leaves the hidden plan out.
- Every kind of change wrote a row into `platform_audit_logs`, and none went into a workspace's `audit_logs`.

**The size of the catalog.** The last test, because it fills the table. 97 archived rows by SQL make 100 with the
three products the routes made, and the next one is `plan_too_many`. Archived products count: they stay in the table
for good.

### The grants

```ts
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { startPostgres, type TestPostgres } from '../testing/containers.js';

// Step 23a: the database's side of decision 11. The plans and the staff list belong to no
// workspace, so row-level security cannot guard them (rls-coverage looks only at tables with a
// tenant_id). The guard is who may touch the table at all, set by migration 0091. These tests read
// the database as the API does (connected as omnivo_app, then SET LOCAL ROLE), so a migration that
// forgets a REVOKE, or grants one column too many, fails here and not on the server.

const PLATFORM_TABLES = [
  'plan_products',
  'plan_prices',
  'plan_entitlements',
  'plan_releases',
  'plan_preview_tokens',
  'platform_staff',
  'platform_audit_logs',
] as const;

type Role = 'omnivo_platform' | 'omnivo_public' | 'omnivo_shop';

let pg: TestPostgres;
let superuser: postgres.Sql;
let app: postgres.Sql;

// The SQLSTATE a statement fails with, or null when it ran. Each statement gets its own
// transaction: after an error Postgres refuses everything else in the same one, so one refusal
// would hide the next check
async function failureOf(run: (sql: postgres.TransactionSql) => Promise<unknown>, role?: Role) {
  try {
    await app.begin(async (tx) => {
      // The role name is one of the three above, never a value from outside the test
      if (role) await tx.unsafe(`SET LOCAL ROLE ${role}`);
      await run(tx);
    });
    return null;
  } catch (error) {
    if (error instanceof postgres.PostgresError) return error.code;
    throw error;
  }
}

const DENIED = '42501'; // insufficient_privilege
const CHECK = '23514'; // check_violation (0091's triggers raise it)

beforeAll(async () => {
  pg = await startPostgres();
  superuser = postgres(pg.superuserUrl, { max: 1 });
  // The API's own login. Not the superuser: the superuser skips every grant
  app = postgres(pg.appUrl, { max: 1 });

  // One product with a price and one release, written as the superuser, so the reads below have
  // rows to find (a refused SELECT on an empty table proves the same, but an allowed one proves
  // more when it returns something)
  await superuser`
    INSERT INTO plan_products (id, code, type, name_en, audience_en, sort_order)
    VALUES ('0192f0c4-7b6e-7c1a-9d2e-000000000001', 'starter', 'plan', 'Starter', 'For a shop', 1)`;
  await superuser`
    INSERT INTO plan_prices (id, product_id, interval, amount)
    VALUES ('0192f0c4-7b6e-7c1a-9d2e-000000000002', '0192f0c4-7b6e-7c1a-9d2e-000000000001',
            'month', 1500)`;
  await superuser`
    INSERT INTO plan_releases (id, number, snapshot, note)
    VALUES ('0192f0c4-7b6e-7c1a-9d2e-000000000003', 1, '{"format": 1, "products": []}',
            'For the team only')`;
}, 120_000);

afterAll(async () => {
  await app.end();
  await superuser.end();
  await pg.container.stop();
});

describe('platform tables', () => {
  it('are closed to omnivo_app, the role every workspace route runs as', async () => {
    for (const table of PLATFORM_TABLES) {
      expect(await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`), table).toBe(DENIED);
    }
  });

  it('let omnivo_app become omnivo_platform, but not inherit its rights', async () => {
    // INHERIT FALSE is what keeps the first test true: a member that inherits would read the
    // tables without SET ROLE. SET TRUE is what lets PlatformDb switch at all
    const [membership] = await superuser<{ inherit: boolean; set: boolean }[]>`
      SELECT inherit_option AS inherit, set_option AS set
      FROM pg_auth_members
      WHERE roleid = 'omnivo_platform'::regrole AND member = 'omnivo_app'::regrole`;
    expect(membership).toEqual({ inherit: false, set: true });
    expect(await failureOf((tx) => tx`SELECT id FROM plan_products`, 'omnivo_platform')).toBeNull();
  });
});

describe('omnivo_platform, the Admin console', () => {
  it('reads the platform tables and the four columns of users it needs', async () => {
    for (const table of PLATFORM_TABLES) {
      expect(
        await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`, 'omnivo_platform'),
        table,
      ).toBeNull();
    }
    expect(
      await failureOf(
        (tx) => tx`SELECT id, email, full_name, deleted_at FROM users`,
        'omnivo_platform',
      ),
    ).toBeNull();
  });

  it('reads no workspace table and no password', async () => {
    // A bug in the console must not reach a workspace's books. Step 24 grants what it needs by name
    for (const table of ['tenants', 'journal_entries', 'accounts', 'audit_logs']) {
      expect(
        await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`, 'omnivo_platform'),
        table,
      ).toBe(DENIED);
    }
    // users has more columns than the four: SELECT * asks for all of them
    expect(await failureOf((tx) => tx`SELECT * FROM users`, 'omnivo_platform')).toBe(DENIED);
  });

  it('never changes a price, a release, the audit log or the staff list', async () => {
    const as = 'omnivo_platform';
    expect(await failureOf((tx) => tx`UPDATE plan_prices SET amount = 1`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM plan_prices`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`UPDATE plan_releases SET note = 'x'`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM plan_releases`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`DELETE FROM plan_products`, as)).toBe(DENIED);
    // Every column of a product may change but the id, the type and who made it
    expect(await failureOf((tx) => tx`UPDATE plan_products SET type = 'addon'`, as)).toBe(DENIED);
    expect(await failureOf((tx) => tx`UPDATE plan_products SET created_by = NULL`, as)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`UPDATE platform_audit_logs SET action = 'x'`, as)).toBe(
      DENIED,
    );
    expect(await failureOf((tx) => tx`DELETE FROM platform_audit_logs`, as)).toBe(DENIED);
    // 23b's command line adds staff, as the migrator: never a route
    expect(
      await failureOf(
        (tx) =>
          tx`INSERT INTO platform_staff (user_id, role) VALUES (gen_random_uuid(), 'super_admin')`,
        as,
      ),
    ).toBe(DENIED);
  });
});

describe('the website and the shop', () => {
  it('read a release’s number, snapshot and day, and nothing else', async () => {
    // omnivo_shop inherits omnivo_public (0071), so both see the same
    for (const role of ['omnivo_public', 'omnivo_shop'] as const) {
      expect(
        await failureOf((tx) => tx`SELECT number, snapshot, published_at FROM plan_releases`, role),
        role,
      ).toBeNull();
      // The note and who published it are the team's
      expect(await failureOf((tx) => tx`SELECT note FROM plan_releases`, role), role).toBe(DENIED);
      expect(await failureOf((tx) => tx`SELECT published_by FROM plan_releases`, role), role).toBe(
        DENIED,
      );
      // The draft is not on the website until it is published
      for (const table of PLATFORM_TABLES.filter((name) => name !== 'plan_releases')) {
        expect(
          await failureOf((tx) => tx`SELECT 1 FROM ${tx(table)} LIMIT 1`, role),
          `${role} ${table}`,
        ).toBe(DENIED);
      }
    }
  });
});

describe('a price and a release', () => {
  it('never change, not even for the superuser', async () => {
    // The grants stop the API; 0091's triggers stop a hand-run fix on the server too. A
    // subscription (step 24) keeps a price's id, and it must keep meaning the same amount
    const fails = async (run: () => Promise<unknown>) =>
      run().then(
        () => null,
        (error: unknown) => (error instanceof postgres.PostgresError ? error.code : error),
      );
    expect(await fails(() => superuser`UPDATE plan_prices SET amount = 1800`)).toBe(CHECK);
    expect(await fails(() => superuser`DELETE FROM plan_prices`)).toBe(CHECK);
    expect(await fails(() => superuser`UPDATE plan_releases SET note = 'x'`)).toBe(CHECK);
    expect(await fails(() => superuser`DELETE FROM plan_releases`)).toBe(CHECK);
  });
});
```

The plans and the staff list belong to no workspace, so row-level security cannot guard them. The guard is who may
touch each table, and that is what this file tests. It connects as `omnivo_app`, the API's own login, and switches
roles with `SET LOCAL ROLE`, exactly as `PlatformDb` and `ShopDb` do. Connecting as the superuser would prove
nothing: the superuser skips every grant.

`failureOf()` runs each statement in its own transaction. After an error, Postgres refuses every later statement in
the same transaction, so one refusal would hide the next check. It returns the SQLSTATE (`42501` for a missing
grant), not the message, so a newer Postgres that words the message differently does not break the test.

The rows written in `beforeAll` give the allowed reads something to find. A refused `SELECT` on an empty table proves
the same as on a full one, but an allowed one proves more when it returns rows.

- **Closed to `omnivo_app`.** All seven tables refuse it. This is 0091's `REVOKE`: the init script's default
  privileges gave `omnivo_app` every right on every new table.
- **Membership without inheritance.** `pg_auth_members` must say `inherit: false, set: true`. Inheriting would give
  `omnivo_app` the console's rights without a `SET ROLE`, and the first test would fail with it.
- **`omnivo_platform`** reads the seven tables and four columns of `users`, but no workspace table (`tenants`,
  `journal_entries`, the `accounts` table with the passwords, `audit_logs`). `SELECT *` on `users` is refused,
  because it asks for the columns it was not given. It may never change or delete a price, a release or an audit
  row, never change a product's type or who made it, and never add staff.
- **The website and the shop** (`omnivo_shop` inherits `omnivo_public`) read a release's number, snapshot and day,
  and not its note, its publisher or any of the draft's tables.
- **A price and a release never change, not even for the superuser.** This is the triggers' test, not the grants':
  a hand-run fix on the server is refused with `23514` too.

### Check

```sh
cd apps/api
npx vitest run src/plans/plans.int.spec.ts --maxWorkers=2
npx vitest run src/platform/platform-grants.tenant-leak.int.spec.ts src/common/tenant/rls-coverage.tenant-leak.int.spec.ts
pnpm typecheck
pnpm test
cd ../..
pnpm exec eslint apps/api/src/plans apps/api/src/platform
pnpm exec prettier --check apps/api/src/plans apps/api/src/platform
```

All pass: 17 route tests, 7 grant tests and `rls-coverage`, and the 289 unit tests. Broken on purpose, and caught,
each one by the test meant for it: with the `deleted_at` check taken out of `StaffGuard`, "closes at once" fails;
with the `showOnWebsite` filter taken out of the public answer, the hidden plan shows on the website; and with
`INHERIT TRUE` in 0091, both of the first grants tests fail.

<!-- END PART 23a.4 -->

<!-- PART 23a.5 -->

## Part 5: Run it and check it

Every check ran once on the whole repo. The run found no bug in 23a's code. One thing was out of date:
`packages/contracts/openapi.json`, which part 1's routes change and which nobody writes by hand. It is generated again
below. Every other failure was a time-out on a busy machine, and each one passed when run again on fewer workers (the
list is in the box at the top of this guide).

### The API description

```bash
node packages/contracts/scripts/gen-openapi.ts
pnpm test:openapi
```

`test:openapi` builds the document from the route table again and fails when the committed file differs, so a route
added without this step fails in CI. The new file adds the thirteen paths (`/admin/plans`, `/admin/plans/{id}`, its
`prices`, `move`, `archive` and `restore`, `/admin/plan-draft` and its `preview`, `/admin/plan-releases`,
`/admin/plan-releases/{id}` and its `restore`, `/public/v1/plans` and `/public/v1/plans/preview`), the `staffBearer`
security scheme on the fourteen `/admin/` routes of those paths (part 1's `SECURITY` record), the
`x-staff-permission` that each of them needs, and the 17 new error codes in every error answer's list. The file is not shown here: it is about 5,000
lines longer, and all of it comes from the contracts already shown in part 1.

### The bundle

No budget changes. 23a adds no screen, so the app's lazy chunks did not change. The first load is 256.0 KB of its
260 KB: the 17 error codes' words (part 1) are in `en.ts` and `bn.ts`, which every page still loads at the start. The
Admin console (23b) is its own app with its own bundle, so it does not add to this number.

### Try it

23a adds no setting to `.env`: the staff token uses the same `JWT_SECRET` with another audience (decision 26). Run the
two new migrations:

```bash
pnpm install
pnpm db:migrate        # 0090 and 0091
pnpm dev
```

Nobody can sign in to the Admin console yet (that is 23b), so most of this part is tried through its tests.

- [ ] `curl -i http://localhost:3000/public/v1/plans` answers `200` with `Cache-Control: no-store` and
      `{"release":null,"publishedAt":null,"preview":false,"products":[]}`: nothing has been published.
- [ ] `curl -i http://localhost:3000/admin/plans` answers `401` with the code `staff_only`.
- [ ] The same call with a member's token (copy it from the app's requests in the browser's developer tools) still
      answers `401 staff_only`: a member's token has the other audience (decision 8).
- [ ] In `pnpm db:psql` (it signs in as the superuser), `SET ROLE omnivo_app;` and then
      `SELECT * FROM plan_products;` is refused with "permission denied". `RESET ROLE; SET ROLE omnivo_platform;` and
      the same query answer an empty table. (The superuser may take any role, so this shows the grants, not the
      membership; the grant tests check the membership.)
- [ ] `cd apps/api && npx vitest run src/plans src/platform --maxWorkers=2`: the 17 route tests, the 5 change-list
      tests and the 7 grant tests pass.

## What comes next

- **23a.6 (on request):** the docs: `docs/system-design.bn.md` (the platform's tables, the `omnivo_platform` role,
  the staff token's audience, the draft and its releases), `docs/build-plan.bn.md` step ২৩ (23a done) and its
  section ৯ (step ২২–২৪ stays open: only part of 23 is done), and a short note in `CLAUDE.md` on the staff routes
  (`/admin/` is staff only, `omnivo_platform`, `platform_audit_logs`).
- **23b:** the Admin console (`apps/admin`): staff sign-in with the authenticator app, the first super admin from a
  command on the server, the plan screens, the preview and Publish.
- **23c:** the website's pricing section from `/public/v1/plans`, rendered on its server, cached at the CDN and
  cleared on Publish; the console and the website on both stacks behind Cloudflare Access. `apps/website`'s
  `src/data/plans.ts` is removed then.
- **Known limits:** nothing reads the entitlements yet (`can()` and `limit()` come in step 24). The first load has
  4 KB left; the real fix is still loading each module's words with its own pages.
