import { Inject, Injectable } from '@nestjs/common';
import { BILLING_MIN_CHARGE } from '@omnivo/contracts';
import { subscriptionPayments, tenants, tenantSettings, users } from '@omnivo/db';
import { and, eq, isNull } from 'drizzle-orm';

import {
  emit,
  type EventHandler,
  type OutboxEvent,
  PermanentJobError,
} from '../common/outbox/outbox.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { writeDocumentPdf } from '../documents/pdf.js';
import { WITH_TENANT } from '../infra/tokens.js';
import { StorageService } from '../storage/storage.service.js';
import { asApp, asPlatform } from './billing-roles.js';
import { receiptModelOf } from './receipt-model.js';
import { OMNIVO_SELLER } from './receipt-seller.js';

type Event = OutboxEvent<'billing.payment_paid'>;

const PDF = 'application/pdf';

// Where a receipt's PDF is kept: fixed by the payment, so a job that runs twice writes the same
// object, and under the workspace's own folder like its documents (documents/files.ts)
export function receiptKeyOf(tenantId: string, paymentId: string): string {
  return ['tenants', tenantId, 'billing', 'receipts', `${paymentId}.pdf`].join('/');
}

// Step 24b (B7, decision 65): draws a paid payment's receipt once and keeps it, then asks for its
// email. The PDF is drawn here, never in the request that was paid: the settle runs inside the
// gateway's return, and a PDF there would slow down the page the person waits on (and fail the
// payment's transaction if the drawing failed).
@Injectable()
export class BillingReceiptFileHandler implements EventHandler<'billing.payment_paid'> {
  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly storage: StorageService,
  ) {}

  async handle(event: Event): Promise<void> {
    const tenantId = getTenantId();
    const { paymentId } = event.payload;
    // 1) The payment, the workspace and the payer's language, in one short transaction as
    //    omnivo_app, which may read all three (0097 grants it SELECT on the payments)
    const found = await this.withTenant(async (tx) => {
      const [payment] = await tx
        .select()
        .from(subscriptionPayments)
        .where(
          and(eq(subscriptionPayments.tenantId, tenantId), eq(subscriptionPayments.id, paymentId)),
        );
      // A payment is never deleted (0097): a missing row is a broken event, and a retry cannot
      // bring it back
      if (payment === undefined) throw new PermanentJobError(`Payment ${paymentId} is not there`);
      // Drawn already: this is a retry after the key was saved. The email was asked for then
      if (payment.receiptFileKey !== null) return null;
      const [workspace] = await tx
        .select({
          name: tenants.name,
          slug: tenants.slug,
          legalName: tenantSettings.legalName,
          address: tenantSettings.address,
          bin: tenantSettings.bin,
        })
        .from(tenants)
        .leftJoin(tenantSettings, eq(tenantSettings.tenantId, tenants.id))
        .where(eq(tenants.id, tenantId));
      if (workspace === undefined) throw new PermanentJobError(`Workspace ${tenantId} is gone`);
      // Decision 65: the receipt is in the payer's language (the workspace has none of its own).
      // Finance's bank transfer (24d) has no payer, and an account with no choice reads English
      const [payer] =
        payment.createdBy === null
          ? []
          : await tx
              .select({ language: users.language })
              .from(users)
              .where(eq(users.id, payment.createdBy));
      return { payment, workspace, language: payer?.language ?? 'en' };
    });
    if (found === null) return;

    // 2) Draw and store it, outside any transaction: drawing holds no database lock
    const { payment, workspace, language } = found;
    const model = receiptModelOf({
      payment,
      workspace: {
        name: workspace.legalName ?? workspace.name,
        slug: workspace.slug,
        address: workspace.address,
        bin: workspace.bin,
      },
      seller: OMNIVO_SELLER,
      language,
      minimumCharge: BILLING_MIN_CHARGE,
    });
    // A throw here (the storage is down) runs the job again later, from step 1
    const bytes = await writeDocumentPdf(model, null);
    const key = receiptKeyOf(tenantId, payment.id);
    await this.storage.put(key, bytes, PDF);

    // 3) The key, and the email's event, in one transaction: exactly one email job, however often
    //    this job runs. `receipt_file_key IS NULL`: of two runs at once, only the first saves the
    //    key and asks for the email; the second writes the same object and stops here. The key is
    //    the platform's column (0097: omnivo_app may not change a payment), the outbox the app's
    await this.withTenant(async (tx) => {
      await asPlatform(tx);
      const [saved] = await tx
        .update(subscriptionPayments)
        .set({ receiptFileKey: key, updatedAt: new Date() })
        .where(
          and(
            eq(subscriptionPayments.tenantId, tenantId),
            eq(subscriptionPayments.id, payment.id),
            isNull(subscriptionPayments.receiptFileKey),
          ),
        )
        .returning({ id: subscriptionPayments.id });
      if (saved === undefined) return;
      await asApp(tx, () => emit(tx, 'billing.receipt_email', { paymentId: payment.id }));
    });
  }
}
