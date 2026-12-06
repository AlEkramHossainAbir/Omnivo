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
