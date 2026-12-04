import { Injectable, Logger } from '@nestjs/common';
import {
  compareMoney,
  type PlanSnapshot,
  type PlanSnapshotProduct,
  planSnapshotSchema,
} from '@omnivo/contracts';
import { planReleases, tenantSubscriptions } from '@omnivo/db';
import { and, desc, eq, isNull, lte, sql } from 'drizzle-orm';

import { PlatformDb } from '../platform/platform-db.js';
import { EntitlementService } from './entitlement.service.js';

// The Free plan of a release: a plan (not an add-on) that costs ৳0 a month and is bought on the
// website, not through a call. The first one in the release's order, if the team made two. A
// release without one has no Free plan, and an ended trial then runs into its grace days
// (decision 7). The amount is compared as money (compareMoney), never as text: "0", "0.00" and
// "0.0000" are all ৳0
export function freePlanOf(snapshot: PlanSnapshot): PlanSnapshotProduct | null {
  return (
    snapshot.products.find(
      (product) =>
        product.type === 'plan' &&
        !product.contactSales &&
        product.prices.some(
          (price) => price.interval === 'month' && compareMoney(price.amount, '0') === 0,
        ),
    ) ?? null
  );
}

// Step 24a (decision 7): every hour, the trials that have ended move to the Free plan of the
// newest release. Provided by WorkerModule only.
//
// The status never waits for this job (decision 6): an ended trial is "past due" from its end, by
// its dates, whether this ran or not. So the hour does not matter, and a sweep that fails is the
// next one. What the job changes is what the workspace has after that: on the Free plan it is
// active again, with the Free plan's flags and limits, and it never becomes read only.
//
// It runs as omnivo_platform (PlatformDb), the only role that may write a subscription (decision
// 4), with the cross-workspace policies 0095 gave it: one UPDATE moves every ended trial, with
// no tenant context to set per row.
@Injectable()
export class FreePlanSweep {
  private readonly logger = new Logger(FreePlanSweep.name);

  constructor(
    private readonly platformDb: PlatformDb,
    private readonly entitlements: EntitlementService,
  ) {}

  // The number of workspaces moved
  async run(now: Date = new Date()): Promise<number> {
    const moved = await this.platformDb.staff(async (tx) => {
      const [release] = await tx
        .select({ number: planReleases.number, snapshot: planReleases.snapshot })
        .from(planReleases)
        .orderBy(desc(planReleases.number))
        .limit(1);
      // No release yet (a new server): nothing to move to
      if (!release) return [];
      // The column's type says PlanSnapshot, but the JSON was written by another version of the
      // code: checked, never trusted. A release this code cannot read moves nobody, and says so
      const snapshot = planSnapshotSchema.safeParse(release.snapshot);
      if (!snapshot.success) {
        this.logger.warn(`release ${String(release.number)}: snapshot not readable, no move`);
        return [];
      }
      const free = freePlanOf(snapshot.data);
      if (!free) return [];
      // Its own ৳0 month price, which the subscription keeps like a bought one
      const price = free.prices.find(
        (candidate) => candidate.interval === 'month' && compareMoney(candidate.amount, '0') === 0,
      );

      return tx
        .update(tenantSubscriptions)
        .set({
          periodKind: 'free',
          planProductId: free.id,
          planPriceId: price?.id ?? null,
          releaseNumber: release.number,
          planCode: free.code,
          planNameEn: free.name.en,
          planNameBn: free.name.bn,
          // What the Free plan gives as this release says it, kept with the row (decision 3)
          entitlements: free.entitlements,
          // The free period began when the trial ended, not when this job happened to run. The
          // right-hand side of SET reads the row as it was before this UPDATE
          periodStartedAt: sql`${tenantSubscriptions.accessEndsAt}`,
          // A free plan never ends, so it has no grace either (the table's dates_check)
          accessEndsAt: null,
          graceEndsAt: null,
          updatedAt: now,
          // The system, not a staff member
          updatedBy: null,
          version: sql`${tenantSubscriptions.version} + 1`,
        })
        .where(
          and(
            eq(tenantSubscriptions.periodKind, 'trial'),
            lte(tenantSubscriptions.accessEndsAt, now),
            // Step 24b: a trial whose plan was bought (B1) waits for that payment, which the
            // billing sweep starts. A free plan may not keep a waiting payment
            // (tenant_subscriptions_paid_check), so moving it here would fail this whole UPDATE,
            // every workspace's with it
            isNull(tenantSubscriptions.nextPaymentId),
          ),
        )
        .returning({ tenantId: tenantSubscriptions.tenantId });
    });
    // After the commit (PlatformDb's transaction has ended here): their cached rows still say
    // "trial", and would for five more minutes
    await this.entitlements.invalidate(moved.map((row) => row.tenantId));
    return moved.length;
  }
}
