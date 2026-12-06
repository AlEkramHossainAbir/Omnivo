import { Inject, Injectable } from '@nestjs/common';
import { BILLING_APP_PATH, DEFAULT_SETTINGS, GRACE_DAYS, todayIn } from '@omnivo/contracts';
import { tenants, tenantSettings, tenantSubscriptions, users } from '@omnivo/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import type { EventHandler, OutboxEvent } from '../common/outbox/outbox.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG, WITH_TENANT } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { subscriptionReminderEmail } from '../mail/subscription-reminder-email.js';
import { permissionHolders } from '../rbac/holds-permission.js';
import { formatIsoDate } from '../reports/export/format.js';

type Event = OutboxEvent<'billing.reminder_email'>;

// Step 24d (D10): one reminder, emailed to everyone who manages the workspace's plan: the owners
// and the members whose role has core.billing.manage (holds-permission.ts, the same rules as the
// API's permission check). One email each, in that person's language, on the email queue.
//
// Read as omnivo_app in the workspace's own transaction: the subscription, the workspace's name and
// time zone, the team and their languages are all the workspace's rows, which the platform's role
// may not read. Like every email job, sending is the last step: a crash after the mail server took
// some of them sends those again on the retry, which is better than never.
@Injectable()
export class BillingReminderEmailHandler implements EventHandler<'billing.reminder_email'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();
    const { kind, day, toFree } = event.payload;
    const endsAt = new Date(event.payload.endsAt);

    const job = await this.withTenant(async (tx) => {
      const [subscription] = await tx
        .select()
        .from(tenantSubscriptions)
        .where(eq(tenantSubscriptions.tenantId, tenantId));
      if (subscription === undefined) return null;
      // Still true? Between the job and this email the workspace may have paid, got more days or
      // moved to the Free plan. Then the end moved (a new series starts by itself) and this one
      // says nothing true any more: dropped without a word
      const end = kind === 'before_end' ? subscription.accessEndsAt : subscription.graceEndsAt;
      if (
        subscription.periodKind === 'free' ||
        subscription.nextPaymentId !== null ||
        end?.getTime() !== endsAt.getTime()
      ) {
        return null;
      }

      const [workspace] = await tx
        .select({ name: tenants.name, timeZone: tenantSettings.timezone })
        .from(tenants)
        .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      const holders = [...(await permissionHolders(tx, 'core.billing.manage'))];
      const people =
        holders.length === 0
          ? []
          : await tx
              .select({ email: users.email, fullName: users.fullName, language: users.language })
              .from(users)
              .where(and(inArray(users.id, holders), isNull(users.deletedAt)));
      return { subscription, workspace, people };
    });
    // A workspace whose last owner left (support's work) has nobody to tell
    if (job === null || job.people.length === 0) return;

    const { subscription } = job;
    const timeZone = job.workspace?.timeZone ?? DEFAULT_SETTINGS.timezone;
    // A day as the workspace sees it: an end at 00:30 Dhaka time is that day, not the day before
    const dayOf = (at: Date) => todayIn(timeZone, at);
    for (const person of job.people) {
      const language = person.language ?? 'en';
      await this.mail.send(
        subscriptionReminderEmail({
          to: person.email,
          language,
          name: person.fullName,
          workspace: job.workspace?.name ?? '',
          kind,
          period: subscription.periodKind === 'paid' ? 'paid' : 'trial',
          plan:
            subscription.planNameEn === null
              ? null
              : language === 'bn'
                ? (subscription.planNameBn ?? subscription.planNameEn)
                : subscription.planNameEn,
          days: day,
          endsOn: formatIsoDate(dayOf(endsAt), language),
          endedOn:
            kind === 'grace' && subscription.accessEndsAt !== null
              ? formatIsoDate(dayOf(subscription.accessEndsAt), language)
              : null,
          toFree,
          graceDays: GRACE_DAYS,
          plansUrl: `${this.config.appOrigin}${BILLING_APP_PATH}/plans`,
        }),
      );
    }
  }
}
