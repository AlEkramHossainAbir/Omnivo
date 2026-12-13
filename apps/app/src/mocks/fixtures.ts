import {
  type MeResponse,
  PERMISSION_KEYS,
  PLAN_FLAG_KEYS,
  PLAN_INTERVALS,
  PLAN_LIMIT_KEYS,
  type Preferences,
  type SetupStatus,
  shopDesignIdOf,
  type ShopDesignId,
  SUBSCRIPTION_PERIOD_KINDS,
} from '@omnivo/contracts';
import { z } from 'zod';

// আসল ইন্ডাস্ট্রির উদাহরণ (CLAUDE.md → Content): এক গার্মেন্টস আর এক ফার্মা, একই মালিক দুটোতে.
// Step 18a: fixed ids, the same after every reload. The device's copy is kept per workspace and
// person, so a reload finds its copy again, and the e2e tests can set the device up before the
// app starts (e2e/helpers.ts).
export const WORKSPACES = [
  {
    tenantId: '96d949e2-58a4-4d50-b52d-bf4619d130d1',
    name: 'Rahman Garments Ltd.',
    slug: 'rahman-garments',
  },
  { tenantId: 'e4ab91bc-b92e-4999-a5c4-538dec638d15', name: 'Karim Pharma', slug: 'karim-pharma' },
] as const;

export type Workspace = (typeof WORKSPACES)[number];

// The head office of each workspace, the branch the e2e tests' device is in
export const HEAD_OFFICES = {
  'rahman-garments': 'cf6fbdda-60ec-46a9-a809-e26624969bf7',
  'karim-pharma': '07cf0e23-ec6c-4505-9410-c80aa2fc4aef',
} as const satisfies Record<Workspace['slug'], string>;

const owner = {
  id: '71551ffc-0452-4c39-a3ec-62801c29834e',
  email: 'farhana@rahmangarments.com',
  fullName: 'Farhana Rahman',
};

export const OWNER = owner;

// Owner = catalog-এর সব permission (আসল API-র মতো, কোড থেকে)
export const OWNER_PERMISSIONS = [...PERMISSION_KEYS].sort();

// Step 21a: the owner sees every card of the Overview, so a test of what a store keeper sees needs
// someone else. A test leaves a role and its permissions in localStorage under this key before the
// app starts (e2e/helpers.ts → actAs), and the mock's /me answers with them; the same person
// signs in, only their role changes. The handlers run in the page, so they read the page's
// storage. Mock mode only: nothing in the app reads this key.
export const MOCK_ROLE_KEY = 'omnivo.mock.role';

export const mockRoleSchema = z.object({
  name: z.string(),
  permissions: z.array(z.enum(PERMISSION_KEYS)),
});
export type MockRole = z.infer<typeof mockRoleSchema>;

// The role a test left, or null for the owner. A key that does not parse is the owner too: a mock
// must not break `pnpm dev:mock` over a stale key.
export function mockRole(): MockRole | null {
  try {
    const saved = localStorage.getItem(MOCK_ROLE_KEY);
    if (saved === null) return null;
    const parsed = mockRoleSchema.safeParse(JSON.parse(saved));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Step 21b: the garments workspace comes with a year of invoices and bills for the reports
// (trade-history-data.ts). They would change the numbers the other e2e tests read, so a test leaves
// this key (e2e/helpers.ts) and gets the workspace without them, unless it asks for them with
// test.use({ tradeHistory: true }). `pnpm dev:mock` has no key, so a person sees full reports.
export const MOCK_NO_HISTORY_KEY = 'omnivo.mock.noTradeHistory';

export function seedsTradeHistory(): boolean {
  try {
    return localStorage.getItem(MOCK_NO_HISTORY_KEY) === null;
  } catch {
    return true;
  }
}

// Step 21c: a month of documents with VAT, dated last month, for the VAT report
// (vat-month-data.ts). Its own key, not the year of trade's: in July "last month" is the last
// fiscal year, whose numbers the 21b tests read. A test asks for it with
// test.use({ vatMonth: true }); `pnpm dev:mock` has no key and gets it.
export const MOCK_NO_VAT_MONTH_KEY = 'omnivo.mock.noVatMonth';

export function seedsVatMonth(): boolean {
  try {
    return localStorage.getItem(MOCK_NO_VAT_MONTH_KEY) === null;
  } catch {
    return true;
  }
}

// Step 27b: Rahman Fashion's shop orders (storefront-order-data.ts). They make sales orders,
// challans, an invoice and customers, and two accessories with their stock, which would change the
// numbers and the lists the other e2e tests read. A test asks for them with
// test.use({ shopOrders: true }); `pnpm dev:mock` has no key and gets them.
export const MOCK_NO_SHOP_ORDERS_KEY = 'omnivo.mock.noShopOrders';

export function seedsShopOrders(): boolean {
  try {
    return localStorage.getItem(MOCK_NO_SHOP_ORDERS_KEY) === null;
  } catch {
    return true;
  }
}

// Step 28c: Steadfast Dhaka's last week of delivered Cash on Delivery orders and one payout, for Shop
// payouts (storefront-order-data.ts → seedPayoutWeek). Only with the shop orders. They move what
// Steadfast Dhaka holds, which the 28b tests read, so a test asks for them with
// test.use({ shopOrders: true, shopPayouts: true }); `pnpm dev:mock` has no key and gets them.
export const MOCK_NO_SHOP_PAYOUTS_KEY = 'omnivo.mock.noShopPayouts';

export function seedsShopPayouts(): boolean {
  try {
    return localStorage.getItem(MOCK_NO_SHOP_PAYOUTS_KEY) === null;
  } catch {
    return true;
  }
}

// Step 29b: the demo shop's design. Without a key it is Classic, as every shop is until it picks
// another one, so the earlier tests see the Storefront pages they always saw. A test of the design
// editors leaves `bento` here before the app starts (e2e/helpers.ts → withShopDesign); the seed
// reads it once, when it makes the shop. An id the registry does not know is Classic, like the API's
export const MOCK_SHOP_DESIGN_KEY = 'omnivo.mock.shopDesign';

export function mockShopDesign(): ShopDesignId {
  try {
    return shopDesignIdOf(localStorage.getItem(MOCK_SHOP_DESIGN_KEY) ?? '');
  } catch {
    return shopDesignIdOf('');
  }
}

// Step 29e: the designs granted to the demo workspace (storefront_design_grants), which only the
// Omnivo team's console writes. Without a key, a Bento shop has its grant (it could not be Bento
// without one) and a Classic shop has none, so its Design card shows Classic alone (decision F6).
// A test that switches a Classic shop to Bento leaves `bento` here (e2e/helpers.ts →
// withShopGrants). Plain strings, like the table: an id the registry does not know gives nothing
export const MOCK_SHOP_GRANTS_KEY = 'omnivo.mock.shopDesignGrants';

export function mockShopGrants(): string[] {
  try {
    const saved = localStorage.getItem(MOCK_SHOP_GRANTS_KEY);
    if (saved !== null) return saved.split(',').filter((id) => id !== '');
  } catch {
    // No storage: the default below
  }
  return mockShopDesign() === 'bento' ? ['bento'] : [];
}

// Step 34a: a test of the Cash on Delivery check leaves `on` here (e2e/helpers.ts → withCodCalls):
// the demo shop has its staff call, the SMS reach no phone (smsCodeReady false), and one more order
// waits for the call. Without it the shop keeps the SMS code, as every shop did before 34a
export const MOCK_COD_CALLS_KEY = 'omnivo.mock.codCalls';

export function mockCodCalls(): boolean {
  try {
    return localStorage.getItem(MOCK_COD_CALLS_KEY) !== null;
  } catch {
    return false;
  }
}

// Step 24c: the workspace's plan. Without a key every workspace is in its trial with 12 days left:
// everything is on and no banner shows, so the tests of the earlier steps (and `pnpm dev:mock`) see
// the app as they did before step 24. A test leaves the plan it needs under this key before the app
// starts (e2e/helpers.ts → withPlan), like a role; the mock's subscription (subscription-data.ts)
// starts from it the first time a workspace's plan is read.
export const MOCK_PLAN_KEY = 'omnivo.mock.plan';

// The tries to pay that did not pay, for the payments table and the notices back from the gateway.
// A paid payment is made by the mock itself: the one that bought the paid days now
export const MOCK_TRY_STATUSES = [
  'started',
  'not_opened',
  'failed',
  'cancelled',
  'expired',
] as const;

export const mockPlanSchema = z.object({
  periodKind: z.enum(SUBSCRIPTION_PERIOD_KINDS),
  // A paid plan's code in the mock's catalog (subscription-data.ts); the trial has none, and a free
  // period is always the Free plan
  planCode: z.string().default('starter'),
  interval: z.enum(PLAN_INTERVALS).default('month'),
  // When the days end, in days from now: negative = that long ago (the grace days, then read
  // only). Ignored on a free period, which never ends
  endsInDays: z.number().default(12),
  // In place of what the plan gives, until a payment changes the plan: the flags that are on, and
  // the limits to change (the others stay the plan's)
  features: z.array(z.enum(PLAN_FLAG_KEYS)).optional(),
  limits: z.partialRecord(z.enum(PLAN_LIMIT_KEYS), z.number().int().min(0).nullable()).optional(),
  // The plan the website's button named at sign-up (?plan=growth)
  chosenPlanCode: z.string().nullable().default(null),
  // A paid period already waits to start when these days end (the banner then stays away)
  next: z.boolean().default(false),
  // Newest first; each gets the id mockPaymentId(index), so a test can open /billing?payment=<id>
  tries: z.array(z.enum(MOCK_TRY_STATUSES)).default([]),
  // The server has no SSLCommerz store: the pay routes answer 503 billing_payments_off
  paymentsOff: z.boolean().default(false),
});
// What a test writes (the defaults filled in by the parse)
export type MockPlan = z.input<typeof mockPlanSchema>;

// The plan a test left, or null for the default trial. A key that does not parse is the default
// too, like the role's
export function mockPlan(): z.output<typeof mockPlanSchema> | null {
  try {
    const saved = localStorage.getItem(MOCK_PLAN_KEY);
    if (saved === null) return null;
    const parsed = mockPlanSchema.safeParse(JSON.parse(saved));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// The id of a try in the plan's `tries`, the same after every reload. The last part is the index
// (a valid uuid: version 4, variant 8)
export function mockPaymentId(index: number): string {
  return `5e1b0c3a-2d4f-4a6b-8c7d-${String(index).padStart(12, '0')}`;
}

export function meIn(
  workspace: Workspace,
  companyName: string,
  preferences: Preferences,
  setupStatus: SetupStatus,
): MeResponse {
  const role = mockRole();
  return {
    user: owner,
    tenant: { id: workspace.tenantId, name: companyName, slug: workspace.slug, setupStatus },
    roles: [role?.name ?? 'Owner'],
    permissions: role ? [...role.permissions].sort() : OWNER_PERMISSIONS,
    memberships: [...WORKSPACES],
    preferences,
  };
}
