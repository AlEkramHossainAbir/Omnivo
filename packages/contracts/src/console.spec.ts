import { describe, expect, it } from 'vitest';

import { GRACE_DAYS } from './billing-status.js';
import {
  consolePaymentQuerySchema,
  consoleWorkspaceState,
  couponDaysOf,
  couponRangeOf,
  createPlanCouponInputSchema,
  extendDaysInputSchema,
  extendGrace,
  extendTrial,
  planCouponLockedChange,
  planCouponStatus,
  platformDayOf,
  platformDayStart,
  recordBankTransferInputSchema,
  SUBSCRIPTION_REMINDER_DAYS,
  type PlanCouponFormValues,
} from './console.js';
import { STAFF_ROLES, staffRoleCan, type StaffPermission } from './platform.js';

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

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-03T06:00:00Z');
const daysFrom = (at: Date, days: number) => new Date(at.getTime() + days * DAY);

describe('staff roles (D2)', () => {
  const rolesWith = (key: StaffPermission) => STAFF_ROLES.filter((role) => staffRoleCan(role, key));

  it('lets Support and Finance read the workspaces and give days, and nobody else but a super admin', () => {
    expect(rolesWith('platform.workspaces.read')).toEqual(['super_admin', 'support', 'finance']);
    expect(rolesWith('platform.workspaces.extend')).toEqual(['super_admin', 'support', 'finance']);
    expect(rolesWith('platform.payments.read')).toEqual(['super_admin', 'support', 'finance']);
  });

  it('lets only Finance (and a super admin) type in money', () => {
    expect(rolesWith('platform.payments.record')).toEqual(['super_admin', 'finance']);
  });

  it('gives the coupons to whoever sets prices, and lets Finance read them', () => {
    expect(rolesWith('platform.coupons.manage')).toEqual(['super_admin', 'catalog_manager']);
    expect(rolesWith('platform.coupons.read')).toEqual([
      'super_admin',
      'catalog_manager',
      'finance',
    ]);
  });
});

describe("Omnivo's days", () => {
  it('starts a day at midnight in Dhaka', () => {
    expect(platformDayStart('2026-12-03').toISOString()).toBe('2026-12-02T18:00:00.000Z');
    // 23:30 UTC is already the next morning in Dhaka
    expect(platformDayOf(new Date('2026-12-02T18:30:00Z'))).toBe('2026-12-03');
    expect(platformDayOf(new Date('2026-12-02T17:59:59Z'))).toBe('2026-12-02');
  });

  it('turns a coupon’s days into instants and back, both days included', () => {
    const range = couponRangeOf({ startsOn: '2026-12-01', lastDay: '2026-12-31' });
    expect(range.startsAt?.toISOString()).toBe('2026-11-30T18:00:00.000Z');
    // The first moment it is not taken: 1 Jan in Dhaka
    expect(range.endsAt?.toISOString()).toBe('2026-12-31T18:00:00.000Z');
    expect(couponDaysOf(range)).toEqual({ startsOn: '2026-12-01', lastDay: '2026-12-31' });
    // One day: the same date twice
    expect(couponDaysOf(couponRangeOf({ startsOn: '2027-02-28', lastDay: '2027-02-28' }))).toEqual({
      startsOn: '2027-02-28',
      lastDay: '2027-02-28',
    });
    expect(couponRangeOf({ startsOn: null, lastDay: null })).toEqual({
      startsAt: null,
      endsAt: null,
    });
  });
});

describe('consoleWorkspaceState', () => {
  const end = daysFrom(NOW, 3);

  it('tells the Free plan apart from paid days', () => {
    expect(
      consoleWorkspaceState({ periodKind: 'free', accessEndsAt: null, graceEndsAt: null }, NOW),
    ).toBe('free');
    expect(
      consoleWorkspaceState(
        { periodKind: 'paid', accessEndsAt: end, graceEndsAt: daysFrom(end, 7) },
        NOW,
      ),
    ).toBe('active');
  });

  it('follows the status everywhere else', () => {
    const ended = daysFrom(NOW, -2);
    expect(
      consoleWorkspaceState(
        { periodKind: 'trial', accessEndsAt: end, graceEndsAt: daysFrom(end, 7) },
        NOW,
      ),
    ).toBe('trialing');
    expect(
      consoleWorkspaceState(
        { periodKind: 'trial', accessEndsAt: ended, graceEndsAt: daysFrom(ended, 7) },
        NOW,
      ),
    ).toBe('past_due');
    expect(
      consoleWorkspaceState(
        { periodKind: 'paid', accessEndsAt: daysFrom(NOW, -10), graceEndsAt: daysFrom(NOW, -3) },
        NOW,
      ),
    ).toBe('read_only');
  });
});

describe('extendTrial (D5)', () => {
  it('adds the days to the end of a running trial, and moves the grace with it', () => {
    const end = daysFrom(NOW, 4);
    const result = extendTrial(
      {
        periodKind: 'trial',
        accessEndsAt: end,
        graceEndsAt: daysFrom(end, 7),
        hasNextPeriod: false,
      },
      7,
      NOW,
    );
    expect(result).toEqual({
      ok: true,
      accessEndsAt: daysFrom(NOW, 11),
      graceEndsAt: daysFrom(NOW, 18),
    });
  });

  it('counts from today for a trial that ended, even one that is read only', () => {
    const ended = daysFrom(NOW, -20);
    const result = extendTrial(
      {
        periodKind: 'trial',
        accessEndsAt: ended,
        graceEndsAt: daysFrom(ended, 7),
        hasNextPeriod: false,
      },
      5,
      NOW,
    );
    expect(result).toEqual({
      ok: true,
      accessEndsAt: daysFrom(NOW, 5),
      graceEndsAt: daysFrom(NOW, 12),
    });
  });

  it('refuses paid days, the Free plan, and a trial with a paid period waiting', () => {
    const end = daysFrom(NOW, 4);
    expect(
      extendTrial(
        {
          periodKind: 'paid',
          accessEndsAt: end,
          graceEndsAt: daysFrom(end, 7),
          hasNextPeriod: false,
        },
        7,
        NOW,
      ),
    ).toEqual({ ok: false, problem: 'console_not_in_trial' });
    expect(
      extendTrial(
        { periodKind: 'free', accessEndsAt: null, graceEndsAt: null, hasNextPeriod: false },
        7,
        NOW,
      ),
    ).toEqual({ ok: false, problem: 'console_not_in_trial' });
    // The waiting period starts on the trial's old end (24b's B1): the days would be lost
    expect(
      extendTrial(
        {
          periodKind: 'trial',
          accessEndsAt: end,
          graceEndsAt: daysFrom(end, 7),
          hasNextPeriod: true,
        },
        7,
        NOW,
      ),
    ).toEqual({ ok: false, problem: 'console_period_waiting' });
  });
});

describe('extendGrace (D5)', () => {
  it('moves only the grace of a workspace that is past due', () => {
    const ended = daysFrom(NOW, -2);
    const grace = daysFrom(ended, 7);
    const result = extendGrace(
      { periodKind: 'paid', accessEndsAt: ended, graceEndsAt: grace, hasNextPeriod: false },
      10,
      NOW,
    );
    expect(result).toEqual({ ok: true, accessEndsAt: ended, graceEndsAt: daysFrom(grace, 10) });
  });

  it('opens a read-only workspace again from today', () => {
    const ended = daysFrom(NOW, -30);
    const result = extendGrace(
      {
        periodKind: 'trial',
        accessEndsAt: ended,
        graceEndsAt: daysFrom(ended, 7),
        hasNextPeriod: false,
      },
      3,
      NOW,
    );
    expect(result).toEqual({ ok: true, accessEndsAt: ended, graceEndsAt: daysFrom(NOW, 3) });
  });

  it('refuses days that still run and the Free plan', () => {
    const end = daysFrom(NOW, 1);
    expect(
      extendGrace(
        {
          periodKind: 'paid',
          accessEndsAt: end,
          graceEndsAt: daysFrom(end, 7),
          hasNextPeriod: false,
        },
        3,
        NOW,
      ),
    ).toEqual({ ok: false, problem: 'console_not_in_grace' });
    expect(
      extendGrace(
        { periodKind: 'free', accessEndsAt: null, graceEndsAt: null, hasNextPeriod: false },
        3,
        NOW,
      ),
    ).toEqual({ ok: false, problem: 'console_not_in_grace' });
  });
});

describe('SUBSCRIPTION_REMINDER_DAYS (D10)', () => {
  it('sends the first grace email on the grace’s first day', () => {
    // 7 days before the end of a 7-day grace is its first day. A longer GRACE_DAYS would leave
    // the first days of the grace without an email, and the series would need a new number
    expect(SUBSCRIPTION_REMINDER_DAYS.grace[0]).toBe(GRACE_DAYS);
  });
});

describe('extendDaysInputSchema', () => {
  it('takes 1 to 30 whole days typed as text', () => {
    const result = extendDaysInputSchema.parse({
      days: ' 07 ',
      reason: 'Owner asked on the phone for one more week',
      version: 3,
    });
    expect(result.days).toBe(7);
  });

  it('refuses 0, 31, decimals and a reason that says nothing', () => {
    for (const days of ['0', '31', '7.5', '1e1', '']) {
      const result = extendDaysInputSchema.safeParse({
        days,
        reason: 'Owner asked on the phone',
        version: 1,
      });
      expect(errorsOf(result), days).toEqual({ days: ['console_extend_days'] });
    }
    const result = extendDaysInputSchema.safeParse({ days: '7', reason: ' asked ', version: 1 });
    expect(errorsOf(result)).toEqual({ reason: ['console_reason_short'] });
  });
});

describe('recordBankTransferInputSchema', () => {
  const base = {
    planCode: 'growth',
    interval: 'year',
    total: '30000.00',
    receivedOn: '2026-12-02',
    bankReference: ' DBBL-TT-55102 ',
  };

  it('keeps the checkout’s choice, an empty custom price and an empty note as null', () => {
    const result = recordBankTransferInputSchema.parse({ ...base, customPrice: '', note: '' });
    expect(result).toMatchObject({
      planCode: 'growth',
      addons: [],
      couponCode: null,
      customPrice: null,
      note: null,
      bankReference: 'DBBL-TT-55102',
    });
  });

  it('takes the agreed price of a "Talk to us" plan, in taka above zero', () => {
    expect(
      recordBankTransferInputSchema.parse({ ...base, customPrice: '250000.50' }).customPrice,
    ).toBe('250000.50');
    for (const customPrice of ['0', '0.00', '-5', '12.345', 'abc']) {
      const result = recordBankTransferInputSchema.safeParse({ ...base, customPrice });
      expect(errorsOf(result), customPrice).toEqual({
        customPrice: ['console_custom_price_format'],
      });
    }
  });
});

describe('consolePaymentQuerySchema', () => {
  it('refuses a "to" day before the "from" day', () => {
    expect(
      errorsOf(consolePaymentQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-01' })),
    ).toEqual({ to: ['console_dates_order'] });
    expect(
      consolePaymentQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-01' }).success,
    ).toBe(true);
  });
});

describe('the coupon form', () => {
  const values: PlanCouponFormValues = {
    code: 'launch50',
    kind: 'percent',
    value: '50',
    duration: 'first_months',
    months: '3',
    planCodes: ['growth'],
    startsOn: '2026-12-01',
    lastDay: '2026-12-31',
    maxUses: '',
  };

  it('saves the months as a number, an empty limit as none, and the code in upper case', () => {
    expect(createPlanCouponInputSchema.parse(values)).toMatchObject({
      code: 'LAUNCH50',
      months: 3,
      maxUses: null,
    });
    // first_payment drops whatever the hidden months box held
    expect(
      createPlanCouponInputSchema.parse({ ...values, duration: 'first_payment', months: 'x' })
        .months,
    ).toBeNull();
  });

  it('takes 100% (a free period) and refuses a percent that is not whole 1 to 100', () => {
    expect(createPlanCouponInputSchema.safeParse({ ...values, value: '100' }).success).toBe(true);
    for (const value of ['0', '101', '12.5', '']) {
      expect(errorsOf(createPlanCouponInputSchema.safeParse({ ...values, value })), value).toEqual({
        value: ['plan_coupon_percent'],
      });
    }
  });

  it('refuses an amount of nothing, months out of range, a plan twice and days the wrong way round', () => {
    const result = createPlanCouponInputSchema.safeParse({
      ...values,
      kind: 'amount',
      value: '0.00',
      months: '37',
      planCodes: ['growth', 'growth'],
      startsOn: '2026-12-31',
      lastDay: '2026-12-01',
      maxUses: '0',
    });
    expect(errorsOf(result)).toEqual({
      maxUses: ['plan_coupon_max_uses'],
      value: ['plan_coupon_amount'],
      months: ['plan_coupon_months'],
      planCodes: ['plan_coupon_plan_twice'],
      lastDay: ['plan_coupon_dates'],
    });
  });
});

describe('planCouponStatus', () => {
  const coupon = {
    archivedAt: null,
    startsAt: daysFrom(NOW, -1),
    endsAt: daysFrom(NOW, 10),
    maxUses: 5,
    uses: 2,
  };

  it('is active between its days with uses left', () => {
    expect(planCouponStatus(coupon, NOW)).toBe('active');
  });

  it('is scheduled before its first day, ended after its last or used up, archived above all', () => {
    expect(planCouponStatus({ ...coupon, startsAt: daysFrom(NOW, 1) }, NOW)).toBe('scheduled');
    expect(planCouponStatus({ ...coupon, endsAt: NOW }, NOW)).toBe('ended');
    expect(planCouponStatus({ ...coupon, uses: 5 }, NOW)).toBe('ended');
    expect(planCouponStatus({ ...coupon, archivedAt: daysFrom(NOW, -1) }, NOW)).toBe('archived');
  });
});

describe('planCouponLockedChange', () => {
  const saved = {
    code: 'LAUNCH50',
    kind: 'percent' as const,
    value: '50.0000',
    duration: 'first_months' as const,
    months: 3,
  };

  it('reads 50 and 50.0000 as the same value', () => {
    expect(planCouponLockedChange(saved, { ...saved, value: '50' })).toBe(false);
  });

  it('sees a change of the code, the value or the months', () => {
    expect(planCouponLockedChange(saved, { ...saved, code: 'LAUNCH60' })).toBe(true);
    expect(planCouponLockedChange(saved, { ...saved, value: '40' })).toBe(true);
    expect(planCouponLockedChange(saved, { ...saved, months: 6 })).toBe(true);
  });
});
