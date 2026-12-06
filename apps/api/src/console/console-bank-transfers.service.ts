import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  BANK_TRANSFER_MAX_AGE_DAYS,
  type BankTransferChoice,
  type BillingQuote,
  compareMoney,
  type ConsolePayment,
  isZeroMoney,
  platformDayOf,
  platformDayStart,
  type RecordBankTransferInput,
} from '@omnivo/contracts';
import { subscriptionPaymentNotes, subscriptionPayments } from '@omnivo/db';

import { AppError } from '../common/http/app-error.js';
import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { Transaction, WithTenant } from '../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../infra/tokens.js';
import {
  couponRefused,
  lockSubscription,
  type PricedChoice,
  priceChoice,
} from '../billing/billing-quote.js';
import { asPlatform } from '../billing/billing-roles.js';
import { receiptNumberFor, settleFreePayment, startDuePeriod } from '../billing/billing-settle.js';
import { EntitlementService } from '../billing/entitlement.service.js';
import { platformAudit } from '../platform/platform-audit.js';
import { currentStaffId } from '../platform/staff-context.js';
import { ConsolePaymentsService } from './console-payments.service.js';
import { workspaceRow } from './console-workspace-read.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// The day the money arrived, against Omnivo's own today (D14): not after it, and not more than
// BANK_TRANSFER_MAX_AGE_DAYS before it. The table's check (0099) says the same against the row's
// created_at; this answers first, under the box, in the person's words. ISO dates compare as text
function checkReceivedOn(receivedOn: string, now: Date): void {
  const today = platformDayOf(now);
  // Dhaka has no summer time, so a day is always 24 hours (platformDayStart)
  const earliest = platformDayOf(
    new Date(platformDayStart(today).getTime() - BANK_TRANSFER_MAX_AGE_DAYS * DAY_MS),
  );
  if (receivedOn > today || receivedOn < earliest) {
    throw new AppError(
      422,
      'console_received_on_range',
      `The money must have arrived in the last ${String(BANK_TRANSFER_MAX_AGE_DAYS)} days.`,
      {
        params: { days: BANK_TRANSFER_MAX_AGE_DAYS },
        fieldErrors: { receivedOn: ['console_received_on_range'] },
      },
    );
  }
}

// Step 24d (D6): a bank transfer typed in by Finance on a workspace's page. The money already
// reached Omnivo's bank, so the payment is paid from the start, and everything after that is 24b's
// code for a payment paid at once: the receipt number, where its days go, the coupon's use, the
// workspace's audit row and the receipt's PDF and email (billing-settle.ts).
//
// The transaction is the workspace's own (runWithTenant, withTenant), switched to the platform's
// role for the platform's rows, like the checkout: the audit row and the outbox event that 24b's
// settle writes as omnivo_app need the workspace's tenant context.
@Injectable()
export class ConsoleBankTransfersService {
  private readonly logger = new Logger(ConsoleBankTransfersService.name);

  constructor(
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly entitlements: EntitlementService,
    private readonly payments: ConsolePaymentsService,
  ) {}

  // What the transfer must be, by the checkout's own rules (the unused days' credit, the coupon,
  // the ৳10 least charge), so Finance asks the owner for exactly that
  async quote(tenantId: string, choice: BankTransferChoice): Promise<BillingQuote> {
    const priced = await this.priced(tenantId, choice, new Date(), () =>
      Promise.resolve(undefined),
    );
    if (priced.started) await this.entitlements.invalidate([tenantId]);
    return priced.priced.quote;
  }

  async record(tenantId: string, input: RecordBankTransferInput): Promise<ConsolePayment> {
    const now = new Date();
    checkReceivedOn(input.receivedOn, now);
    const staffId = currentStaffId();

    const { written } = await this.priced(
      tenantId,
      input,
      now,
      async (tx, priced, subscription) => {
        const { quote } = priced;
        // A coupon typed and not taken: as at the checkout, recording without it is a new choice
        if (quote.couponProblem !== null) throw couponRefused(quote.couponProblem);
        // The total Finance saw and asked the owner for (decision 46 of 24b)
        if (compareMoney(input.total, quote.total) !== 0) {
          throw new AppError(409, 'billing_quote_changed', 'The price changed. Look at it again.');
        }
        // ৳0 needs no transfer: the owner makes that choice in the app (D21)
        if (isZeroMoney(quote.total)) {
          throw new AppError(422, 'console_bank_transfer_zero', 'A total of ৳0 needs no transfer.');
        }

        const [payment] = await tx
          .insert(subscriptionPayments)
          .values({
            tenantId,
            status: 'paid',
            kind: quote.kind,
            method: 'bank_transfer',
            // No gateway, so no tran_id: the bank's reference is the transfer's own id
            tranId: null,
            releaseNumber: quote.release,
            planProductId: priced.plan.id,
            // null for a "Talk to us" plan priced by hand (D26)
            planPriceId: priced.planPriceId,
            planCode: priced.plan.code,
            planNameEn: priced.plan.name.en,
            planNameBn: priced.plan.name.bn,
            interval: input.interval,
            planRank: priced.planRank,
            lines: priced.lines,
            subtotal: quote.subtotal,
            discount: priced.discount,
            credit: quote.credit,
            total: quote.total,
            couponId: priced.coupon?.id ?? null,
            couponCode: priced.coupon?.code ?? null,
            couponMonths: priced.coupon?.months ?? 0,
            startsAt: priced.startsAt,
            endsAt: priced.endsAt,
            // Paid now, when it is recorded: the receipt's number and fiscal year count from here,
            // and received_on keeps the bank's day
            paidAt: now,
            receiptNo: await receiptNumberFor(tx, now),
            // No member started it, so the receipt goes to the owners only, in English (24b's
            // decision 65: the payer's language, and there is no payer)
            createdBy: null,
            receivedOn: input.receivedOn,
            bankReference: input.bankReference,
            recordedBy: staffId,
          })
          .returning();
        if (payment === undefined) throw new Error('The bank transfer was not written');

        // The note typed with it is the payment's first note (D17), never on the receipt
        if (input.note !== null) {
          await tx.insert(subscriptionPaymentNotes).values({
            tenantId,
            paymentId: payment.id,
            text: input.note,
            createdBy: staffId,
          });
        }
        await platformAudit(tx, {
          action: 'subscription_payment.recorded',
          entityType: 'subscription_payment',
          entityId: payment.id,
          workspaceId: tenantId,
          changes: {
            receiptNo: { from: null, to: payment.receiptNo },
            plan: { from: null, to: payment.planCode },
            interval: { from: null, to: payment.interval },
            total: { from: null, to: payment.total },
            receivedOn: { from: null, to: input.receivedOn },
            bankReference: { from: null, to: input.bankReference },
          },
        });
        // 24b's settle for a payment paid at once: its days placed and applied (or set to wait),
        // the coupon's use counted, and as omnivo_app the workspace's audit row and the receipt's
        // outbox event
        await settleFreePayment(tx, subscription, payment, now, this.logger);
        return payment.id;
      },
    );

    // After the commit: the plan changed (or a waiting period started first)
    await this.entitlements.invalidate([tenantId]);
    return this.payments.get(written);
  }

  // The quote in the workspace's transaction, under the subscription's lock, then `then` in the
  // same transaction: the quote route writes nothing, the record route writes the payment
  private async priced<T>(
    tenantId: string,
    choice: BankTransferChoice,
    now: Date,
    then: (
      tx: Transaction,
      priced: PricedChoice,
      subscription: Awaited<ReturnType<typeof lockSubscription>>,
    ) => Promise<T>,
  ): Promise<{ priced: PricedChoice; started: boolean; written: T }> {
    return runWithTenant(tenantId, () =>
      this.withTenant(async (tx) => {
        await asPlatform(tx);
        await workspaceRow(tx, tenantId);
        // A paid period whose day came starts first, as in every billing transaction (24b)
        const { subscription, started } = await startDuePeriod(
          tx,
          await lockSubscription(tx, tenantId),
          now,
        );
        const priced = await priceChoice(tx, subscription, choice, now, {
          typedPrice: choice.customPrice,
        });
        return { priced, started, written: await then(tx, priced, subscription) };
      }),
    );
  }
}
