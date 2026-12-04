import type { WorkspacePlan } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  bannerOf,
  featureOn,
  limitIn,
  moneyDecimals,
  planBanner,
  planDay,
  planViewOf,
  statusIn,
} from './plan-rules';

const DAY = 24 * 60 * 60 * 1000;

// A workspace in its trial, made on 1 Dec 2026 at 10:00 Dhaka (04:00 UTC): the trial ends 14 days
// later at the same minute, and the grace 7 days after that
function trial(overrides: Partial<WorkspacePlan> = {}): WorkspacePlan {
  return {
    status: 'trialing',
    periodKind: 'trial',
    plan: null,
    interval: null,
    accessEndsAt: '2026-12-15T04:00:00.000Z',
    graceEndsAt: '2026-12-22T04:00:00.000Z',
    chosenPlanCode: null,
    entitlements: {
      features: ['feature.purchase', 'feature.pos'],
      limits: { 'limit.users': 5, 'limit.branches': null },
    },
    nextPeriod: null,
    serverTime: '2026-12-02T04:00:00.000Z',
    ...overrides,
  };
}

const at = (iso: string) => Date.parse(iso);

describe('planViewOf', () => {
  it('knows nothing without an answer or a kept copy, which locks nothing', () => {
    const view = planViewOf(null, null);
    expect(view).toBeNull();
    expect(featureOn(view, 'feature.storefront')).toBe(true);
    expect(limitIn(view, 'limit.users')).toBeUndefined();
    expect(statusIn(view)).toBeNull();
    expect(planBanner(view)).toBeNull();
  });

  it('takes the answer with the later serverTime, from this tab or from the copy', () => {
    const older = { plan: trial({ status: 'read_only' }), receivedAt: at('2026-12-02T04:00:00Z') };
    const newer = {
      plan: trial({ serverTime: '2026-12-02T05:00:00.000Z' }),
      receivedAt: at('2026-12-02T05:00:00Z'),
    };
    expect(planViewOf(older, newer)?.plan).toBe(newer.plan);
    expect(planViewOf(newer, older)?.plan).toBe(newer.plan);
    expect(planViewOf(null, older)?.plan).toBe(older.plan);
  });

  it("moves the device's clock by the gap it had from the server's", () => {
    // The device's clock was a day slow when the answer came
    const kept = { plan: trial(), receivedAt: at('2026-12-02T04:00:00Z') - DAY };
    const view = planViewOf(kept, null, at('2026-12-14T04:00:00Z'));
    // A day slow: its 14 Dec is the server's 15 Dec, so the trial has ended
    expect(view?.now.toISOString()).toBe('2026-12-15T04:00:00.000Z');
    expect(statusIn(view)).toBe('past_due');
  });
});

describe('featureOn and limitIn', () => {
  const view = planViewOf({ plan: trial(), receivedAt: at('2026-12-02T04:00:00Z') }, null);

  it('reads the flags and the limits of the answer', () => {
    expect(featureOn(view, 'feature.pos')).toBe(true);
    expect(featureOn(view, 'feature.storefront')).toBe(false);
    expect(limitIn(view, 'limit.users')).toBe(5);
    expect(limitIn(view, 'limit.branches')).toBeNull();
    // Not named = 0, never "no limit" (24a)
    expect(limitIn(view, 'limit.pos_registers')).toBe(0);
  });
});

describe('bannerOf', () => {
  it('is brand while more than 3 days are left, warn from 3, and asks to choose in the trial', () => {
    expect(
      bannerOf({ kind: 'ending', periodKind: 'trial', endsAt: 'x', daysLeft: 5, soon: false }),
    ).toEqual({
      tone: 'brand',
      words: { key: 'trialEnding', count: 5, date: 'x' },
      action: 'choosePlan',
    });
    expect(
      bannerOf({ kind: 'ending', periodKind: 'paid', endsAt: 'x', daysLeft: 3, soon: true }),
    ).toEqual({ tone: 'warn', words: { key: 'paidEnding', count: 3, date: 'x' }, action: 'pay' });
  });

  it('is warn when the days ended and crit once read only', () => {
    expect(bannerOf({ kind: 'past_due', endedAt: 'a', readOnlyAt: 'b' }).tone).toBe('warn');
    expect(bannerOf({ kind: 'read_only', since: 'b' })).toEqual({
      tone: 'crit',
      words: { key: 'readOnly', date: 'b' },
      action: 'pay',
    });
  });
});

describe('planBanner', () => {
  const show = (plan: WorkspacePlan, now: string) =>
    planBanner(planViewOf({ plan, receivedAt: at(plan.serverTime) }, null, at(now)));

  it('shows nothing more than 7 days before the end, and the trial line from 7 days', () => {
    expect(show(trial(), '2026-12-08T03:59:00Z')).toBeNull();
    expect(show(trial(), '2026-12-08T04:00:00Z')?.words).toEqual({
      key: 'trialEnding',
      count: 7,
      date: '2026-12-15T04:00:00.000Z',
    });
  });

  it('shows nothing when the next period is paid already', () => {
    const paidAhead = trial({
      nextPeriod: {
        plan: { code: 'growth', name: { en: 'Growth', bn: null } },
        interval: 'month',
        startsAt: '2026-12-15T04:00:00.000Z',
      },
    });
    expect(show(paidAhead, '2026-12-14T04:00:00Z')).toBeNull();
  });
});

describe('planDay', () => {
  it("is the day in the workspace's time zone, not in UTC", () => {
    // 20:00 UTC on 14 Dec is already 15 Dec in Dhaka (UTC+6)
    const day = planDay('2026-12-14T20:00:00.000Z', 'Asia/Dhaka');
    expect([day.getFullYear(), day.getMonth() + 1, day.getDate()]).toEqual([2026, 12, 15]);
  });
});

describe('moneyDecimals', () => {
  it('shows paisa only when there are some in the first two places', () => {
    expect(moneyDecimals('1500.0000')).toBe(0);
    expect(moneyDecimals('733.8710')).toBe(2);
    expect(moneyDecimals('10')).toBe(0);
    expect(moneyDecimals('10.0050')).toBe(0);
  });
});
