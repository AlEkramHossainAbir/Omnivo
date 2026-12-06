import { Inject, Injectable, Logger } from '@nestjs/common';
import { BILLING_PAYMENT_EXPIRE_MINUTES } from '@omnivo/contracts';
import { subscriptionPayments, tenantSubscriptions } from '@omnivo/db';
import { and, asc, eq, lte } from 'drizzle-orm';

import { runWithTenant } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import type { PaymentsConfig } from '../config.js';
import { PAYMENT_GATEWAY, PAYMENTS_CONFIG, WITH_TENANT } from '../infra/tokens.js';
import type { PaymentGateway } from '../payments/gateway.js';
import { PlatformDb } from '../platform/platform-db.js';
import { lockSubscription } from './billing-quote.js';
import { asPlatform } from './billing-roles.js';
import { recordAnswer, startDuePeriod } from './billing-settle.js';
import { EntitlementService } from './entitlement.service.js';

// How many of each a run takes. A run every 5 minutes clears far more than Omnivo will ever have
// waiting; a bigger backlog (the worker was down for a day) is cleared over a few runs
const BATCH = 200;

const MINUTE_MS = 60 * 1000;

// Step 24b: every 5 minutes, the two things about paying that no request would do in time:
// - a paid period that waited (a renewal, a downgrade, a plan bought in the trial) starts on its
//   day: the plan, its entitlements and its add-ons change (decision 52: its days were already
//   added when it was paid, so nobody saw grace in between)
// - a try nobody came back from is asked about once more after BILLING_PAYMENT_EXPIRE_MINUTES,
//   then expired when the gateway knows no payment for it (B8), so the Plan and billing page stops
//   waiting for it. A payment that comes after that still counts (0097 lets an expired try become
//   paid)
// Provided by WorkerModule only. Each workspace in its own short transaction, like a request, so
// one that fails is logged and the others go on; the next run tries it again.
@Injectable()
export class BillingSweep {
  private readonly logger = new Logger(BillingSweep.name);

  constructor(
    private readonly platformDb: PlatformDb,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    @Inject(PAYMENTS_CONFIG) private readonly config: PaymentsConfig,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    private readonly entitlements: EntitlementService,
  ) {}

  async run(now: Date = new Date()): Promise<{ started: number; asked: number }> {
    const started = await this.startDuePeriods(now);
    const asked = await this.askOldTries(now);
    return { started, asked };
  }

  private async startDuePeriods(now: Date): Promise<number> {
    // Across every workspace, as omnivo_platform (0095 and 0097 let it read every row)
    const due = await this.platformDb.staff(
      (tx) =>
        tx
          .select({ tenantId: tenantSubscriptions.tenantId })
          .from(tenantSubscriptions)
          .innerJoin(
            subscriptionPayments,
            and(
              eq(subscriptionPayments.tenantId, tenantSubscriptions.tenantId),
              eq(subscriptionPayments.id, tenantSubscriptions.nextPaymentId),
            ),
          )
          .where(lte(subscriptionPayments.startsAt, now))
          .orderBy(asc(subscriptionPayments.startsAt))
          .limit(BATCH),
      { readOnly: true },
    );
    const changed: string[] = [];
    for (const { tenantId } of due) {
      try {
        const started = await runWithTenant(tenantId, () =>
          this.withTenant(async (tx) => {
            await asPlatform(tx);
            // Locked and read again: a quote, a checkout or a settle may have started it a moment
            // ago, and that request cleared the cache itself
            return (await startDuePeriod(tx, await lockSubscription(tx, tenantId), now)).started;
          }),
        );
        if (started) changed.push(tenantId);
      } catch (error) {
        this.logger.error(`tenant ${tenantId}: the waiting period did not start: ${String(error)}`);
      }
    }
    // After every commit: the cached plans still say the old plan
    await this.entitlements.invalidate(changed);
    return changed.length;
  }

  private async askOldTries(now: Date): Promise<number> {
    // No store: nothing could have been started, and nothing can be asked
    const store = this.config.billingStore;
    if (store === null) return 0;
    const before = new Date(now.getTime() - BILLING_PAYMENT_EXPIRE_MINUTES * MINUTE_MS);
    const tries = await this.platformDb.staff(
      (tx) =>
        tx
          .select({
            id: subscriptionPayments.id,
            tenantId: subscriptionPayments.tenantId,
            tranId: subscriptionPayments.tranId,
          })
          .from(subscriptionPayments)
          // subscription_payments_started_idx
          .where(
            and(
              eq(subscriptionPayments.status, 'started'),
              lte(subscriptionPayments.createdAt, before),
            ),
          )
          .orderBy(asc(subscriptionPayments.createdAt))
          .limit(BATCH),
      { readOnly: true },
    );
    // The workspaces whose plan changed: a try paid at its last look, or a period that started
    const changed: string[] = [];
    for (const attempt of tries) {
      if (attempt.tranId === null) continue;
      try {
        // Outside any transaction: no lock waits for SSLCommerz
        const answer = await this.gateway.find(store, attempt.tranId);
        // The gateway could not be asked: the try stays started, and the next run asks again
        if (answer.kind === 'problem') continue;
        const result = await runWithTenant(attempt.tenantId, () =>
          this.withTenant(async (tx) => {
            await asPlatform(tx);
            return recordAnswer(tx, attempt.tenantId, attempt.id, answer, now, this.logger, {
              expire: true,
            });
          }),
        );
        if (result?.planChanged === true) changed.push(attempt.tenantId);
      } catch (error) {
        this.logger.error(
          `subscription payment ${attempt.id}: the last look failed: ${String(error)}`,
        );
      }
    }
    await this.entitlements.invalidate(changed);
    return tries.length;
  }
}
