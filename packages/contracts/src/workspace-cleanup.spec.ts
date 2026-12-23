import { describe, expect, it } from 'vitest';

import { hourIn } from './numbering.js';
import { type CleanupFacts, cleanupStep, idleBefore } from './workspace-cleanup.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// 10:00 in Dhaka (UTC+6)
const NOW = new Date('2026-12-23T04:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

function facts(over: Partial<CleanupFacts>): CleanupFacts {
  return { lastActiveAt: daysAgo(10), blocked: false, notice: null, localHour: 10, ...over };
}

describe('cleanupStep', () => {
  it('leaves a workspace used within 90 days', () => {
    expect(cleanupStep(facts({ lastActiveAt: daysAgo(89) }), NOW)).toEqual({ kind: 'none' });
    expect(cleanupStep(facts({ lastActiveAt: idleBefore(NOW) }), NOW)).toEqual({ kind: 'none' });
  });

  it('warns an unused workspace from 09:00 in its own day, with the delete 7 days later', () => {
    const old = facts({ lastActiveAt: daysAgo(91) });
    expect(cleanupStep({ ...old, localHour: 8 }, NOW)).toEqual({ kind: 'none' });
    expect(cleanupStep({ ...old, localHour: 9 }, NOW)).toEqual({
      kind: 'warn',
      deletesAt: new Date(NOW.getTime() + 7 * DAY_MS),
    });
  });

  it('never warns a blocked workspace, however old', () => {
    expect(cleanupStep(facts({ lastActiveAt: daysAgo(400), blocked: true }), NOW)).toEqual({
      kind: 'none',
    });
  });

  describe('with a warning', () => {
    const warnedAt = daysAgo(3);
    const notice = { warnedAt, deletesAt: new Date(warnedAt.getTime() + 7 * DAY_MS) };
    const lastActiveAt = daysAgo(95);

    it('closes it when the workspace was used after it', () => {
      expect(cleanupStep(facts({ lastActiveAt: daysAgo(1), notice }), NOW)).toEqual({
        kind: 'close',
        reason: 'used',
      });
    });

    it('closes it when a blocker came after it', () => {
      expect(cleanupStep(facts({ lastActiveAt, notice, blocked: true }), NOW)).toEqual({
        kind: 'close',
        reason: 'blocked',
      });
    });

    it('says used when it was both used and blocked', () => {
      expect(cleanupStep(facts({ lastActiveAt: daysAgo(1), notice, blocked: true }), NOW)).toEqual({
        kind: 'close',
        reason: 'used',
      });
    });

    it('waits until the moment of the delete, then deletes at any hour', () => {
      expect(cleanupStep(facts({ lastActiveAt, notice }), NOW)).toEqual({ kind: 'none' });
      const due = facts({ lastActiveAt, notice, localHour: 2 });
      expect(cleanupStep(due, new Date(notice.deletesAt.getTime() - 1))).toEqual({ kind: 'none' });
      expect(cleanupStep(due, notice.deletesAt)).toEqual({ kind: 'delete' });
    });
  });
});

describe('hourIn', () => {
  it('reads the hour in the given time zone', () => {
    expect(hourIn('Asia/Dhaka', NOW)).toBe(10);
    expect(hourIn('UTC', NOW)).toBe(4);
    // Midnight is 0, never 24 (hourCycle h23)
    expect(hourIn('UTC', new Date('2026-12-23T00:30:00Z'))).toBe(0);
  });
});
