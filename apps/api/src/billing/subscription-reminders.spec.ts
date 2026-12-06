import { GRACE_DAYS } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { type DueReminder, dueReminder, type ReminderDates } from './subscription-reminders.js';

// Step 24d (D10, D23): which reminder a workspace is due, walked day by day without a database.
// The trial and the paid days below end on 10 Dec 2026 at 12:00 in Dhaka (06:00 UTC), so the grace
// ends on 17 Dec at the same hour. Dhaka is UTC+6 all year, so 09:00 there is 03:00 UTC.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const DHAKA = 'Asia/Dhaka';
const ENDS = new Date('2026-12-10T06:00:00Z');
const GRACE_ENDS = new Date(ENDS.getTime() + GRACE_DAYS * DAY_MS);

const trial: ReminderDates = {
  periodKind: 'trial',
  accessEndsAt: ENDS,
  graceEndsAt: GRACE_ENDS,
  hasNextPeriod: false,
};
const paid: ReminderDates = { ...trial, periodKind: 'paid' };

// 10:00 in Dhaka on that day of December 2026: after REMINDER_HOUR, and before the 12:00 end
function at(day: number, hourUtc = 4): Date {
  return new Date(Date.UTC(2026, 11, day, hourUtc));
}

// Every hourly run from 1 to 20 December, as the job runs: the first run that finds a reminder
// sends it, and the later ones find its row (0098's key: kind, end, day) and send nothing. Each
// reminder with the day and the Dhaka hour it went, like "10 13:00"
function walk(dates: ReminderDates, hasFreePlan: boolean) {
  const sent = new Map<string, { on: string } & DueReminder>();
  for (let hour = 0; hour < 20 * 24; hour += 1) {
    const now = new Date(Date.UTC(2026, 11, 1) + hour * HOUR_MS);
    const reminder = dueReminder(dates, DHAKA, hasFreePlan, now);
    if (reminder === null) continue;
    const key = `${reminder.kind} ${reminder.endsAt.toISOString()} ${String(reminder.day)}`;
    if (sent.has(key)) continue;
    const dhaka = new Date(now.getTime() + 6 * HOUR_MS);
    const on = `${String(dhaka.getUTCDate())} ${String(dhaka.getUTCHours()).padStart(2, '0')}:00`;
    sent.set(key, { on, ...reminder });
  }
  return [...sent.values()];
}

describe('dueReminder', () => {
  it('reminds 7, 3 and 1 days before a trial ends, then 7, 4 and 1 days before its grace ends', () => {
    expect(walk(trial, false)).toEqual([
      // The first run from 09:00 in Dhaka
      { on: '3 09:00', kind: 'before_end', day: 7, endsAt: ENDS, toFree: false },
      { on: '7 09:00', kind: 'before_end', day: 3, endsAt: ENDS, toFree: false },
      { on: '9 09:00', kind: 'before_end', day: 1, endsAt: ENDS, toFree: false },
      // On the 10th the trial is still on until 12:00, and 0 days is no reminder (the banner
      // says it). The first run after the end starts the grace: its first day, 7 days before it ends
      { on: '10 12:00', kind: 'grace', day: 7, endsAt: GRACE_ENDS, toFree: false },
      { on: '13 09:00', kind: 'grace', day: 4, endsAt: GRACE_ENDS, toFree: false },
      { on: '16 09:00', kind: 'grace', day: 1, endsAt: GRACE_ENDS, toFree: false },
    ]);
  });

  it('says a trial moves to the Free plan when the release has one, and sends no grace emails', () => {
    // The hourly sweep moves the trial to the Free plan when it ends (24a): "read only on 17 Dec"
    // would be untrue
    expect(walk(trial, true)).toEqual([
      { on: '3 09:00', kind: 'before_end', day: 7, endsAt: ENDS, toFree: true },
      { on: '7 09:00', kind: 'before_end', day: 3, endsAt: ENDS, toFree: true },
      { on: '9 09:00', kind: 'before_end', day: 1, endsAt: ENDS, toFree: true },
    ]);
  });

  it('gives paid days the grace emails whether or not there is a Free plan', () => {
    // Paid days never move to the Free plan by themselves: they go past due, then read only
    expect(walk(paid, true)).toEqual(walk(paid, false));
    expect(walk(paid, true).map((due) => [due.kind, due.day, due.toFree])).toEqual([
      ['before_end', 7, false],
      ['before_end', 3, false],
      ['before_end', 1, false],
      ['grace', 7, false],
      ['grace', 4, false],
      ['grace', 1, false],
    ]);
  });

  it('starts at 09:00 in the workspace’s own time zone', () => {
    // 08:59 and 09:00 in Dhaka on the 3rd, 7 days before the end
    expect(dueReminder(trial, DHAKA, false, new Date('2026-12-03T02:59:00Z'))).toBeNull();
    expect(dueReminder(trial, DHAKA, false, new Date('2026-12-03T03:00:00Z'))).toMatchObject({
      kind: 'before_end',
      day: 7,
    });
    // The same instant is 03:00 in UTC: too early for a workspace kept in UTC
    expect(dueReminder(trial, 'UTC', false, new Date('2026-12-03T03:00:00Z'))).toBeNull();
    // And late in the evening still counts, until midnight
    expect(dueReminder(trial, DHAKA, false, new Date('2026-12-03T17:59:00Z'))).toMatchObject({
      day: 7,
    });
  });

  it('counts the days in the workspace’s own time zone', () => {
    // An end at 20:00 UTC on the 10th is 02:00 on the 11th in Dhaka. At 10:00 UTC on the 3rd
    // (16:00 in Dhaka) that is 8 days away in Dhaka, but 7 in UTC
    const late = { ...trial, accessEndsAt: new Date('2026-12-10T20:00:00Z') };
    const now = new Date('2026-12-03T10:00:00Z');
    expect(dueReminder(late, DHAKA, false, now)).toBeNull();
    expect(dueReminder(late, 'UTC', false, now)).toMatchObject({ kind: 'before_end', day: 7 });
    // One day later in Dhaka it is the 7-day email
    expect(dueReminder(late, DHAKA, false, at(4))).toMatchObject({ kind: 'before_end', day: 7 });
  });

  it('sends nothing on the Free plan, with a paid period waiting, or after the grace', () => {
    expect(
      walk(
        { periodKind: 'free', accessEndsAt: null, graceEndsAt: null, hasNextPeriod: false },
        false,
      ),
    ).toEqual([]);
    // B1: the next days are paid for, so nothing is about to end
    expect(walk({ ...paid, hasNextPeriod: true }, false)).toEqual([]);
    expect(walk({ ...trial, hasNextPeriod: true }, false)).toEqual([]);
    // Read only: the banner and the API's 423 say it from here on
    expect(dueReminder(paid, DHAKA, false, at(18))).toBeNull();
  });

  it('starts a new series when the end moves', () => {
    // Support gave 3 more grace days (D5): the grace now ends on the 20th, and the reminder's key
    // has the new end, so its 1-day email goes again on the 19th
    const longer = { ...paid, graceEndsAt: new Date(GRACE_ENDS.getTime() + 3 * DAY_MS) };
    expect(dueReminder(longer, DHAKA, false, at(16))).toMatchObject({ kind: 'grace', day: 4 });
    expect(dueReminder(longer, DHAKA, false, at(19))).toEqual({
      kind: 'grace',
      day: 1,
      endsAt: longer.graceEndsAt,
      toFree: false,
    });
  });
});
