import { describe, expect, it } from 'vitest';

import { planNotice, type PlanNoticeInput } from './billing-status.js';

// The trial of a workspace made on 1 Dec 2026 at 10:00 UTC
const ends = '2026-12-15T10:00:00.000Z';
const grace = '2026-12-22T10:00:00.000Z';
const trial: PlanNoticeInput = {
  periodKind: 'trial',
  accessEndsAt: ends,
  graceEndsAt: grace,
  nextPeriod: null,
};

describe('planNotice', () => {
  it('says nothing while more than 7 days are left', () => {
    expect(planNotice(trial, '2026-12-01T10:00:00.000Z')).toBeNull();
    expect(planNotice(trial, '2026-12-08T09:59:59.000Z')).toBeNull();
  });

  it('counts the days left rounded up, and turns soon at 3', () => {
    expect(planNotice(trial, '2026-12-08T10:00:00.000Z')).toEqual({
      kind: 'ending',
      periodKind: 'trial',
      endsAt: ends,
      daysLeft: 7,
      soon: false,
    });
    expect(planNotice(trial, '2026-12-11T10:00:00.000Z')).toMatchObject({
      daysLeft: 4,
      soon: false,
    });
    // 3 days and 1 hour left reads 4; exactly 3 reads 3
    expect(planNotice(trial, '2026-12-12T09:00:00.000Z')).toMatchObject({ daysLeft: 4 });
    expect(planNotice(trial, '2026-12-12T10:00:00.000Z')).toMatchObject({
      daysLeft: 3,
      soon: true,
    });
    // The last hours are "1 day left", never 0
    expect(planNotice(trial, '2026-12-15T09:59:00.000Z')).toMatchObject({
      daysLeft: 1,
      soon: true,
    });
  });

  it('tells the grace days apart from read only, at the same instants as the status', () => {
    expect(planNotice(trial, ends)).toEqual({ kind: 'past_due', endedAt: ends, readOnlyAt: grace });
    expect(planNotice(trial, grace)).toEqual({ kind: 'read_only', since: grace });
  });

  it('says nothing about days whose next period is paid already', () => {
    const paid: PlanNoticeInput = {
      periodKind: 'paid',
      accessEndsAt: ends,
      graceEndsAt: grace,
      nextPeriod: { startsAt: ends },
    };
    expect(planNotice(paid, '2026-12-14T10:00:00.000Z')).toBeNull();
    // Paid days with nothing after them are the same as a trial's
    expect(planNotice({ ...paid, nextPeriod: null }, '2026-12-14T10:00:00.000Z')).toMatchObject({
      kind: 'ending',
      periodKind: 'paid',
      daysLeft: 1,
    });
  });

  it('never speaks on a free plan', () => {
    const free: PlanNoticeInput = {
      periodKind: 'free',
      accessEndsAt: null,
      graceEndsAt: null,
      nextPeriod: null,
    };
    expect(planNotice(free, '2099-01-01T00:00:00.000Z')).toBeNull();
  });
});
