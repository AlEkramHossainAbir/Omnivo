import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DEFAULT_SETTINGS,
  planSnapshotSchema,
  SUBSCRIPTION_REMINDER_DAYS,
  type SubscriptionPeriodKind,
  type SubscriptionReminderKind,
  todayIn,
} from '@omnivo/contracts';
import {
  planReleases,
  subscriptionReminders,
  tenants,
  tenantSettings,
  tenantSubscriptions,
} from '@omnivo/db';
import { and, desc, eq, gt, isNull, lt, ne } from 'drizzle-orm';

import { emit } from '../common/outbox/outbox.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../infra/tokens.js';
import { PlatformDb } from '../platform/platform-db.js';
import { lockSubscription } from './billing-quote.js';
import { asApp, asPlatform } from './billing-roles.js';
import { freePlanOf } from './free-plan-sweep.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// The day's emails go on the first hourly run after 09:00 in the workspace's own time zone (D10):
// in the morning, when the owner reads mail, never at 02:00 because a server runs in UTC
export const REMINDER_HOUR = 9;

// The hour of `at` in `timeZone`, 0–23
function hourIn(timeZone: string, at: Date): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(at)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour);
}

// Whole days from one ISO day to a later one. Both read at noon UTC, so no day's edge and no
// summer time anywhere can make it 6 or 8 instead of 7
function daysBetween(from: string, to: string): number {
  return Math.round(
    (new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / DAY_MS,
  );
}

export interface ReminderDates {
  periodKind: SubscriptionPeriodKind;
  accessEndsAt: Date | null;
  graceEndsAt: Date | null;
  // A paid period waits to start: the days are paid for, nothing to remind
  hasNextPeriod: boolean;
}

export interface DueReminder {
  kind: SubscriptionReminderKind;
  // 7, 3 or 1 days before `endsAt` (SUBSCRIPTION_REMINDER_DAYS)
  day: number;
  // The end the series counts to, and part of the reminder's key (0099)
  endsAt: Date;
  // Only before the end of a trial: the newest release has a Free plan, and the trial moves to it
  toFree: boolean;
}

// Which reminder a workspace is due now, if any. Pure, so its unit test walks the days without a
// database (part 4):
// - never on the Free plan (no end), nor with a paid period waiting (B1: the days are paid)
// - only from REMINDER_HOUR in the workspace's day
// - before_end: while the days run, 7, 3 or 1 days before their end
// - grace: once they ended and while the grace runs, 7, 4 or 1 days before its end (D23). Not for
//   a trial that the release's Free plan takes over: the hourly sweep moves it there (24a), and
//   "read only on …" would be untrue
export function dueReminder(
  dates: ReminderDates,
  timeZone: string,
  hasFreePlan: boolean,
  now: Date,
): DueReminder | null {
  const { accessEndsAt, graceEndsAt } = dates;
  if (dates.periodKind === 'free' || dates.hasNextPeriod) return null;
  if (accessEndsAt === null || graceEndsAt === null) return null;
  if (hourIn(timeZone, now) < REMINDER_HOUR) return null;
  const today = todayIn(timeZone, now);
  const trialToFree = dates.periodKind === 'trial' && hasFreePlan;

  let kind: SubscriptionReminderKind;
  let endsAt: Date;
  if (now < accessEndsAt) {
    kind = 'before_end';
    endsAt = accessEndsAt;
  } else if (now < graceEndsAt && !trialToFree) {
    kind = 'grace';
    endsAt = graceEndsAt;
  } else {
    return null;
  }
  const day = daysBetween(today, todayIn(timeZone, endsAt));
  const days: readonly number[] = SUBSCRIPTION_REMINDER_DAYS[kind];
  if (!days.includes(day)) return null;
  return { kind, day, endsAt, toFree: kind === 'before_end' && trialToFree };
}

// Step 24d (D10): every hour, the reminder emails that are due. Provided by WorkerModule only.
//
// The candidates are read across every workspace as omnivo_platform (PlatformDb): their dates,
// their time zone (0100's column grant) and the newest release. Then each workspace in its own
// short transaction, like 24b's sweep: the subscription locked and judged again, the reminder's row
// added (the platform's table) and, only when that row is new, the email's outbox event (the
// workspace's table, as omnivo_app). The row and the event commit together, so an email is never
// sent twice (the key) and never lost (the outbox): a second worker, or this run again after a
// crash, finds the row there and does nothing
@Injectable()
export class SubscriptionReminders {
  private readonly logger = new Logger(SubscriptionReminders.name);

  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
  ) {}

  // The number of reminders queued
  async run(now: Date = new Date()): Promise<number> {
    const found = await this.platformDb.staff(
      async (tx) => {
        const [release] = await tx
          .select({ snapshot: planReleases.snapshot })
          .from(planReleases)
          .orderBy(desc(planReleases.number))
          .limit(1);
        // Checked, never trusted (free-plan-sweep.ts). A release this code can't read has no Free
        // plan that the sweep would move a trial to, so the trial's grace emails go
        const snapshot =
          release === undefined ? null : planSnapshotSchema.safeParse(release.snapshot);
        const hasFreePlan = snapshot?.success === true && freePlanOf(snapshot.data) !== null;

        const rows = await tx
          .select({
            tenantId: tenantSubscriptions.tenantId,
            timeZone: tenantSettings.timezone,
          })
          .from(tenantSubscriptions)
          .innerJoin(tenants, eq(tenants.id, tenantSubscriptions.tenantId))
          .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenantSubscriptions.tenantId))
          .where(
            and(
              isNull(tenants.deletedAt),
              ne(tenantSubscriptions.periodKind, 'free'),
              isNull(tenantSubscriptions.nextPaymentId),
              // Still in its days or its grace, with its days ending within 8 days (7 days ahead
              // in any time zone): everyone else has nothing due today. No limit: with a fixed
              // order, a limit would take the same first rows every hour and never reach the rest,
              // and these are only the workspaces whose days end this week
              gt(tenantSubscriptions.graceEndsAt, now),
              lt(tenantSubscriptions.accessEndsAt, new Date(now.getTime() + 8 * DAY_MS)),
            ),
          );
        return { hasFreePlan, rows };
      },
      { readOnly: true },
    );

    let queued = 0;
    for (const { tenantId, timeZone } of found.rows) {
      try {
        const sent = await runWithTenant(tenantId, () =>
          this.withTenant(async (tx) => {
            await asPlatform(tx);
            // Judged again on the locked row: a payment or more days a moment ago moved the end
            const row = await lockSubscription(tx, tenantId);
            const due = dueReminder(
              {
                periodKind: row.periodKind,
                accessEndsAt: row.accessEndsAt,
                graceEndsAt: row.graceEndsAt,
                hasNextPeriod: row.nextPaymentId !== null,
              },
              timeZone ?? DEFAULT_SETTINGS.timezone,
              found.hasFreePlan,
              now,
            );
            if (due === null) return false;
            const [added] = await tx
              .insert(subscriptionReminders)
              .values({ tenantId, kind: due.kind, endsAt: due.endsAt, day: due.day })
              .onConflictDoNothing()
              .returning({ tenantId: subscriptionReminders.tenantId });
            // Sent already: this day of this series has its row
            if (added === undefined) return false;
            await asApp(tx, () =>
              emit(tx, 'billing.reminder_email', {
                kind: due.kind,
                day: due.day,
                endsAt: due.endsAt.toISOString(),
                toFree: due.toFree,
              }),
            );
            return true;
          }),
        );
        if (sent) queued += 1;
      } catch (error) {
        this.logger.error(`tenant ${tenantId}: the reminder was not queued: ${String(error)}`);
      }
    }
    return queued;
  }
}
