import { describe, expect, it } from 'vitest';

import { signUpInputSchema } from './auth.js';
import { combineEntitlements, TRIAL_ENTITLEMENTS } from './billing.js';
import { hasFeature, limitOf, subscriptionStatus, withinLimit } from './billing-status.js';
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
