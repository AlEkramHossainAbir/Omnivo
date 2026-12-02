import { Inject, Injectable } from '@nestjs/common';
import { BILLING_APP_PATH, type LanguageCode } from '@omnivo/contracts';
import {
  membershipRoles,
  memberships,
  roles,
  subscriptionPayments,
  tenants,
  users,
} from '@omnivo/db';
import { and, eq, isNull, or } from 'drizzle-orm';

import { type EventHandler, type OutboxEvent, PermanentJobError } from '../common/outbox/outbox.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { WorkerConfig } from '../config.js';
import { CONFIG, WITH_TENANT } from '../infra/tokens.js';
import { MailService } from '../mail/mail.service.js';
import { subscriptionReceiptEmail } from '../mail/subscription-receipt-email.js';
import { formatAmount } from '../reports/export/format.js';
import { StorageService } from '../storage/storage.service.js';

type Event = OutboxEvent<'billing.receipt_email'>;

// Step 24b (B7): emails a payment's stored receipt to the member who paid and to every owner, on
// the email queue. One email per language (decision 66): each person reads it in their own
// language (English when they never chose), and the PDF is the one stored copy, in the payer's
// language (decision 65). Like every email job, sending is the last step: a crash after the mail
// server took one language's email sends it again on the retry, which is better than never.
@Injectable()
export class BillingReceiptEmailHandler implements EventHandler<'billing.receipt_email'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(CONFIG) private readonly config: WorkerConfig,
    private readonly mail: MailService,
    private readonly storage: StorageService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();
    // 1) The payment, the workspace's name and who gets it, in one short transaction
    const job = await this.withTenant(async (tx) => {
      const [payment] = await tx
        .select()
        .from(subscriptionPayments)
        .where(
          and(
            eq(subscriptionPayments.tenantId, tenantId),
            eq(subscriptionPayments.id, event.payload.paymentId),
          ),
        );
      if (payment === undefined) {
        throw new PermanentJobError(`Payment ${event.payload.paymentId} is not there`);
      }
      // The file job asks for this email only after it saved the key, in the same transaction
      if (payment.receiptNo === null || payment.receiptFileKey === null) {
        throw new PermanentJobError(`Payment ${payment.id} has no stored receipt`);
      }
      const [workspace] = await tx
        .select({ name: tenants.name })
        .from(tenants)
        .where(eq(tenants.id, tenantId));
      // The owners, and the payer while still a member: someone who left the workspace since
      // gets nothing of it. Distinct: an owner who paid hears once
      const people = await tx
        .selectDistinct({ email: users.email, language: users.language })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          membershipRoles,
          and(
            eq(membershipRoles.tenantId, memberships.tenantId),
            eq(membershipRoles.membershipId, memberships.id),
            isNull(membershipRoles.deletedAt),
          ),
        )
        .leftJoin(
          roles,
          and(
            eq(roles.tenantId, membershipRoles.tenantId),
            eq(roles.id, membershipRoles.roleId),
            isNull(roles.deletedAt),
          ),
        )
        .where(
          and(
            eq(memberships.tenantId, tenantId),
            isNull(memberships.deletedAt),
            or(
              eq(roles.kind, 'owner'),
              payment.createdBy === null ? undefined : eq(memberships.userId, payment.createdBy),
            ),
          ),
        );
      return {
        receiptNo: payment.receiptNo,
        key: payment.receiptFileKey,
        total: payment.total,
        plan: { en: payment.planNameEn, bn: payment.planNameBn },
        workspace: workspace?.name ?? '',
        people,
      };
    });
    // Every workspace has an owner; one whose last owner left (support's work) has nobody to tell
    if (job.people.length === 0) return;

    // 2) The stored PDF, then one email per language, outside any transaction
    const bytes = await this.storage.get(job.key);
    // The file job stored it before it saved the key: gone means someone deleted it by hand
    if (bytes === null) throw new PermanentJobError(`Receipt ${job.receiptNo} has no file`);
    const byLanguage = new Map<LanguageCode, string[]>();
    for (const person of job.people) {
      const language = person.language ?? 'en';
      byLanguage.set(language, [...(byLanguage.get(language) ?? []), person.email]);
    }
    for (const [language, to] of byLanguage) {
      await this.mail.send(
        subscriptionReceiptEmail({
          to,
          language,
          workspace: job.workspace,
          receiptNo: job.receiptNo,
          amount: `৳${formatAmount(job.total, language)}`,
          plan: language === 'bn' ? (job.plan.bn ?? job.plan.en) : job.plan.en,
          billingUrl: `${this.config.appOrigin}${BILLING_APP_PATH}`,
          file: { name: `${job.receiptNo}.pdf`, bytes },
        }),
      );
    }
  }
}
