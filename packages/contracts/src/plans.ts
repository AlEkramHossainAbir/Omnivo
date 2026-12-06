import { z } from 'zod';

import { errorCode } from './errors.js';
import { optionalText, versionSchema } from './fields.js';
import { defineRoute } from './http.js';
import { pageOf, pageQuerySchema } from './pagination.js';
import { planCodeSchema } from './plan-code.js';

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
// Step 24 checks them (billing.ts and gating.ts): a workspace's subscription keeps a copy of its
// plan's rows, never a pointer to the draft or a release. Branches have only a limit (one branch =
// no multi-branch), so there are never two ways to say the same thing.
// Step 24: the two kinds as their own lists, so can() takes only a flag and limit() only a limit
// (a type error, not a wrong answer, when someone asks limit('feature.pos')). The prefix says the
// kind too, and a spec keeps the prefix, the list and PLAN_FEATURE_KIND in step
export const PLAN_FLAG_KEYS = [
  'feature.purchase',
  'feature.pos',
  'feature.approvals',
  'feature.storefront',
  'feature.scheduled_reports',
] as const;
export type PlanFlagKey = (typeof PLAN_FLAG_KEYS)[number];

export const PLAN_LIMIT_KEYS = [
  'limit.users',
  'limit.branches',
  'limit.pos_registers',
  'limit.invoices_per_month',
] as const;
export type PlanLimitKey = (typeof PLAN_LIMIT_KEYS)[number];

// The same nine keys in the same order as before step 24: the console's rows and every release's
// snapshot list them in this order
export const PLAN_FEATURE_KEYS = [...PLAN_FLAG_KEYS, ...PLAN_LIMIT_KEYS] as const;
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

// The code's format lives in plan-code.ts, so the sign-up form can use it without this file
export { planCodeSchema };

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
  // The order on the pricing page, among the products that are not archived. Starts at 1; null
  // once archived (an archived product has no place on the page, and restoring it puts it last)
  sortOrder: z.number().int().min(1).nullable(),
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
