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

  it('names every feature key by its kind, as the database checks it', () => {
    // feature.* is a flag and limit.* a limit: plan_entitlements' checks (migration 0090) read the
    // kind from the prefix, so a key that broke the rule could not be saved at all
    for (const key of PLAN_FEATURE_KEYS) {
      expect(key).toMatch(/^(feature|limit)\.[a-z][a-z0-9_]*$/);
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

  it('lets only super admins manage the team, and super admins and Finance read the audit log', () => {
    // Step 23b. The team is the key to everything else: a catalog manager who could give
    // themselves super_admin would make the roles mean nothing
    expect(STAFF_ROLES.filter((role) => staffRoleCan(role, 'platform.staff.manage'))).toEqual([
      'super_admin',
    ]);
    expect(STAFF_ROLES.filter((role) => staffRoleCan(role, 'platform.audit.read'))).toEqual([
      'super_admin',
      'finance',
    ]);
  });

  it('gives super admins every staff permission', () => {
    for (const key of STAFF_PERMISSIONS) expect(staffRoleCan('super_admin', key)).toBe(true);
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
      // Step 23b: null (any member of the team) only where the console asks who is signed in;
      // anywhere else it would open a route to Support that nobody chose to open
      if (route.staffPermission === null) {
        expect(`${route.method} ${route.path}`).toBe('GET /admin/me');
      } else {
        expect(STAFF_PERMISSIONS).toContain(route.staffPermission);
      }
      expect('permission' in route).toBe(false);
    }
  });

  it('never puts the preview token in an address', () => {
    expect(routes.publicPlans.preview.method).toBe('POST');
    expect('query' in routes.publicPlans.preview).toBe(false);
  });
});
