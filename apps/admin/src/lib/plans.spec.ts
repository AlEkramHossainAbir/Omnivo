import { createPlanProductInputSchema, type PlanProduct } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { FEATURE_NAMES, parseLimit, planFormValues, plainAmount, withEntitlement } from './plans';

// A product as the API answers it: amounts with four decimals, Bangla left empty (null)
const growth: PlanProduct = {
  id: '0193a8c2-7c1e-7000-8000-000000000001',
  code: 'growth',
  type: 'plan',
  name: { en: 'Growth', bn: null },
  audience: { en: 'For a distributor with a few depots', bn: 'কয়েকটা ডিপোর ডিস্ট্রিবিউটরের জন্য' },
  bullets: [
    { en: 'Up to 15 users', bn: null },
    { en: 'Point of sale', bn: 'পয়েন্ট অফ সেল' },
  ],
  badge: { en: 'Most popular', bn: null },
  highlight: true,
  showOnWebsite: true,
  contactSales: false,
  prices: [
    {
      id: '0193a8c2-7c1e-7000-8000-0000000000a1',
      interval: 'month',
      currency: 'BDT',
      amount: '1500.0000',
    },
    {
      id: '0193a8c2-7c1e-7000-8000-0000000000a2',
      interval: 'year',
      currency: 'BDT',
      amount: '14999.5000',
    },
  ],
  entitlements: [
    { key: 'feature.pos', limit: null },
    { key: 'limit.users', limit: 15 },
  ],
  sortOrder: 2,
  released: true,
  archivedAt: null,
  version: 4,
  createdAt: '2026-11-29T08:00:00.000Z',
  updatedAt: '2026-11-30T09:30:00.000Z',
};

describe('plainAmount', () => {
  it('writes an amount as a person types it', () => {
    expect(plainAmount('1500.0000')).toBe('1500');
    expect(plainAmount('14999.5000')).toBe('14999.5');
    expect(plainAmount('0.0000')).toBe('0');
    expect(plainAmount('1500')).toBe('1500');
  });
});

describe('planFormValues', () => {
  it('fills the boxes so the saved product passes the form schema again', () => {
    const values = planFormValues(growth);
    expect(values.name).toEqual({ en: 'Growth', bn: '' });
    expect(values.badge).toEqual({ en: 'Most popular', bn: '' });
    expect(values.prices).toEqual({ month: '1500', year: '14999.5' });
    // The bug this guards: "1500.0000" in a box would fail money_format, and the product could not
    // be saved again without retyping every price
    expect(createPlanProductInputSchema.safeParse(values).success).toBe(true);
  });

  it('starts a new product as a plan shown on the website, with nothing filled in', () => {
    const values = planFormValues(null);
    expect(values.type).toBe('plan');
    expect(values.showOnWebsite).toBe(true);
    expect(values.badge).toBeNull();
    expect(values.prices).toEqual({ month: '', year: '' });
  });

  it('leaves a contact-sales product with empty price boxes', () => {
    const enterprise = { ...growth, contactSales: true, prices: [] };
    expect(planFormValues(enterprise).prices).toEqual({ month: '', year: '' });
    expect(createPlanProductInputSchema.safeParse(planFormValues(enterprise)).success).toBe(true);
  });
});

describe('withEntitlement', () => {
  it('keeps the list in the order of the feature keys, whatever order they are ticked in', () => {
    let list = withEntitlement([], 'limit.users', { limit: 5 });
    list = withEntitlement(list, 'feature.purchase', { limit: null });
    expect(list.map((entitlement) => entitlement.key)).toEqual(['feature.purchase', 'limit.users']);
  });

  it('changes a limit in place and takes a key out', () => {
    const changed = withEntitlement(growth.entitlements, 'limit.users', { limit: 25 });
    expect(changed).toEqual([
      { key: 'feature.pos', limit: null },
      { key: 'limit.users', limit: 25 },
    ]);
    expect(withEntitlement(changed, 'feature.pos', null)).toEqual([
      { key: 'limit.users', limit: 25 },
    ]);
  });
});

describe('parseLimit', () => {
  it('reads an empty box as no limit', () => {
    expect(parseLimit('')).toBeNull();
    expect(parseLimit('0')).toBe(0);
    expect(parseLimit('250')).toBe(250);
  });
});

describe('FEATURE_NAMES', () => {
  it('gives every key its own name', () => {
    expect(new Set(Object.values(FEATURE_NAMES)).size).toBe(Object.keys(FEATURE_NAMES).length);
  });
});
