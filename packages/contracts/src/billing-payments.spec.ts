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
