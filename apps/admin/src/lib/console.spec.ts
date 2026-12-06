import '@omnivo/i18n/admin';

import type { PlanSnapshotProduct } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  daysInOrder,
  endWordsOf,
  paymentsSearch,
  transferIntervals,
  transferPlans,
  workspacesSearch,
} from './console';

describe('workspacesSearch', () => {
  it('keeps a search and a state the API takes', () => {
    expect(workspacesSearch({ search: ' rahman ', state: 'past_due' })).toEqual({
      search: 'rahman',
      state: 'past_due',
    });
  });

  it('names both keys, undefined when not valid, so the router drops a wrong value', () => {
    // The router lays the answer over the raw search ({ ...raw, ...validated })
    const raw = { search: '   ', state: 'trial' };
    expect({ ...raw, ...workspacesSearch(raw) }).toStrictEqual({
      search: undefined,
      state: undefined,
    });
  });
});

describe('paymentsSearch', () => {
  it('keeps every filter the API takes', () => {
    expect(
      paymentsSearch({
        search: 'OMN-2026',
        method: 'bank_transfer',
        status: 'paid',
        from: '2026-12-01',
        to: '2026-12-31',
      }),
    ).toEqual({
      search: 'OMN-2026',
      method: 'bank_transfer',
      status: 'paid',
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('drops what the API would refuse', () => {
    expect(
      paymentsSearch({ method: 'bkash', status: 'refunded', from: '1 Dec', to: '2026-13-01' }),
    ).toStrictEqual({
      search: undefined,
      method: undefined,
      status: undefined,
      from: undefined,
      to: undefined,
    });
    // The API takes 64 characters of search here
    expect(paymentsSearch({ search: 'x'.repeat(100) }).search).toHaveLength(64);
  });

  it('tells the days in the wrong order apart, both days included', () => {
    expect(daysInOrder({ from: '2026-12-01', to: '2026-12-01' })).toBe(true);
    expect(daysInOrder({ from: '2026-12-02', to: '2026-12-01' })).toBe(false);
    expect(daysInOrder({ from: '2026-12-02' })).toBe(true);
  });
});

describe('endWordsOf', () => {
  const access = '2026-12-10T18:00:00.000Z';
  const grace = '2026-12-17T18:00:00.000Z';

  it('names the end that matters in each state', () => {
    const at = (state: Parameters<typeof endWordsOf>[0]['state']) =>
      endWordsOf({ state, accessEndsAt: access, graceEndsAt: grace, nextPeriodStartsAt: null });
    expect(at('trialing')).toEqual({ key: 'trialEnds', at: access });
    expect(at('active')).toEqual({ key: 'paidUntil', at: access });
    // Once the days ended, what support says on the phone is the day it goes read only
    expect(at('past_due')).toEqual({ key: 'readOnlyFrom', at: grace });
    expect(at('read_only')).toEqual({ key: 'readOnlySince', at: grace });
    expect(at('free')).toEqual({ key: 'noEnd' });
  });

  it('ends the running days when a paid period that waits starts', () => {
    // A trial with Growth paid after it: the stored end is Growth's, a month after the trial's
    const starts = '2026-12-10T18:00:00.000Z';
    const later = '2027-01-10T18:00:00.000Z';
    const row = { accessEndsAt: later, graceEndsAt: null, nextPeriodStartsAt: starts };
    expect(endWordsOf({ ...row, state: 'trialing' })).toEqual({ key: 'trialEnds', at: starts });
    expect(endWordsOf({ ...row, state: 'active' })).toEqual({ key: 'paidUntil', at: starts });
  });

  it('never names a date the row does not have', () => {
    expect(
      endWordsOf({
        state: 'active',
        accessEndsAt: null,
        graceEndsAt: null,
        nextPeriodStartsAt: null,
      }),
    ).toEqual({ key: 'noEnd' });
  });
});

describe('the plans a bank transfer can be for', () => {
  const product = (
    code: string,
    fields: Partial<PlanSnapshotProduct> = {},
  ): PlanSnapshotProduct => ({
    id: '0193a8c2-7c1e-7000-8000-000000000001',
    code,
    type: 'plan',
    name: { en: code, bn: null },
    audience: { en: '', bn: null },
    bullets: [],
    badge: null,
    highlight: false,
    showOnWebsite: true,
    contactSales: false,
    prices: [],
    entitlements: [],
    ...fields,
  });
  const price = (interval: 'month' | 'year', amount: string) => ({
    id: '0193a8c2-7c1e-7000-8000-000000000002',
    interval,
    currency: 'BDT' as const,
    amount,
  });

  it('offers the plans that cost something, "Talk to us" and hidden ones too', () => {
    const products = [
      product('free', { prices: [price('month', '0.0000')] }),
      product('starter', { prices: [price('month', '1500.0000')] }),
      product('enterprise', { contactSales: true }),
      product('partner', { showOnWebsite: false, prices: [price('year', '12000.0000')] }),
      product('users_5', { type: 'addon', prices: [price('month', '300.0000')] }),
    ];
    expect(transferPlans(products).map((plan) => plan.code)).toEqual([
      'starter',
      'enterprise',
      'partner',
    ]);
  });

  it('pays a plan by the intervals it has a price for; "Talk to us" by either', () => {
    expect(transferIntervals(product('partner', { prices: [price('year', '12000')] }))).toEqual([
      'year',
    ]);
    expect(transferIntervals(product('enterprise', { contactSales: true }))).toEqual([
      'month',
      'year',
    ]);
  });
});
