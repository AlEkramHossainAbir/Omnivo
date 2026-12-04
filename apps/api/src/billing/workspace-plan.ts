import {
  combineEntitlements,
  type PlanFlagKey,
  type PlanInterval,
  type PlanLimitKey,
  type SubscriptionPeriodKind,
  subscriptionStatus,
  type SubscriptionStatus,
  TRIAL_ENTITLEMENTS,
  type WorkspaceEntitlements,
  type WorkspacePlan,
} from '@omnivo/contracts';
import { subscriptionPayments, tenantSubscriptionItems, tenantSubscriptions } from '@omnivo/db';
import { and, asc, eq } from 'drizzle-orm';

import { AppError } from '../common/http/app-error.js';
import { getTenantId } from '../common/tenant/tenant-context.js';
import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 24a: a workspace's subscription as the API uses it. One shape for the cached copy the guard
// reads (EntitlementService) and for the row a transaction reads itself (readWorkspacePlan): the
// dates, the plan's copies and the entitlements already combined. The status is NOT in it: it is
// worked out from the dates at the moment it is asked (decision 6), so a copy kept in Redis for a
// few minutes can never be "active" after its grace ended.
export interface TenantPlan {
  periodKind: SubscriptionPeriodKind;
  plan: { code: string; name: { en: string; bn: string | null } } | null;
  // Step 24c: the paid period's interval, and the paid period waiting after it (decision C8)
  interval: PlanInterval | null;
  nextPeriod: {
    plan: { code: string; name: { en: string; bn: string | null } };
    interval: PlanInterval;
    startsAt: string;
  } | null;
  // ISO strings, not Dates: the same value goes into Redis as JSON and comes back unchanged
  accessEndsAt: string | null;
  graceEndsAt: string | null;
  chosenPlanCode: string | null;
  entitlements: WorkspaceEntitlements;
}

type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;
export type SubscriptionItemRow = typeof tenantSubscriptionItems.$inferSelect;
// Step 24c: what the app is told of the waiting payment (24b's next_payment_id): its plan, as the
// payment copied it, its interval and when it starts
export type NextPaymentRow = Pick<
  typeof subscriptionPayments.$inferSelect,
  'planCode' | 'planNameEn' | 'planNameBn' | 'interval' | 'startsAt'
>;

// The row → what the API works with. A trial keeps no rows of its own (decision 27): it always
// has everything, TRIAL_ENTITLEMENTS from the code, so a key added later is in every running trial
// at once. A plan's rows are combined by the contracts' one function, with the add-ons the
// workspace bought (step 24b), each counted `quantity` times. A trial has everything already, so
// its add-ons (none can be bought in a trial today) would add nothing
export function tenantPlanOf(
  row: SubscriptionRow,
  items: readonly SubscriptionItemRow[],
  next: NextPaymentRow | null,
): TenantPlan {
  const entitlements =
    row.periodKind === 'trial'
      ? combineEntitlements([{ type: 'plan', quantity: 1, entitlements: TRIAL_ENTITLEMENTS }])
      : combineEntitlements([
          { type: 'plan', quantity: 1, entitlements: row.entitlements },
          ...items.map((item) => ({
            type: item.type,
            quantity: item.quantity,
            entitlements: item.entitlements,
          })),
        ]);
  return {
    periodKind: row.periodKind,
    plan:
      row.planCode === null || row.planNameEn === null
        ? null
        : { code: row.planCode, name: { en: row.planNameEn, bn: row.planNameBn } },
    interval: row.interval,
    nextPeriod:
      next === null
        ? null
        : {
            plan: { code: next.planCode, name: { en: next.planNameEn, bn: next.planNameBn } },
            interval: next.interval,
            startsAt: next.startsAt.toISOString(),
          },
    accessEndsAt: row.accessEndsAt?.toISOString() ?? null,
    graceEndsAt: row.graceEndsAt?.toISOString() ?? null,
    chosenPlanCode: row.chosenPlanCode,
    entitlements,
  };
}

// The subscription, read inside the caller's transaction (tenant context set). For the checks
// that must see the row as it is now, under the transaction's own locks: a limit, an approval, the
// report sweep. The trigger on tenants (0095) makes a row for every workspace, so none is a bug,
// never "no plan": a 500 that says so, not a guess that would open or close the doors.
export async function readWorkspacePlan(tx: Transaction): Promise<TenantPlan> {
  const tenantId = getTenantId();
  const [row] = await tx
    .select()
    .from(tenantSubscriptions)
    .where(eq(tenantSubscriptions.tenantId, tenantId));
  if (!row) throw new Error(`tenant_subscriptions row missing for tenant ${tenantId}`);
  // Step 24b: the add-ons. omnivo_app may read them (0097), and RLS keeps them to this workspace;
  // the tenant filter is there too, like every query, so the index is used
  const items = await tx
    .select()
    .from(tenantSubscriptionItems)
    .where(eq(tenantSubscriptionItems.tenantId, tenantId))
    .orderBy(asc(tenantSubscriptionItems.code));
  // Step 24c: the waiting payment, when there is one. omnivo_app reads the payments (0096); the
  // tenant filter is there with the id, as everywhere. A pointer with no row is impossible (a
  // foreign key on both columns), so none is simply "nothing waits"
  let next: NextPaymentRow | null = null;
  if (row.nextPaymentId !== null) {
    const [payment] = await tx
      .select({
        planCode: subscriptionPayments.planCode,
        planNameEn: subscriptionPayments.planNameEn,
        planNameBn: subscriptionPayments.planNameBn,
        interval: subscriptionPayments.interval,
        startsAt: subscriptionPayments.startsAt,
      })
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.tenantId, tenantId),
          eq(subscriptionPayments.id, row.nextPaymentId),
        ),
      );
    next = payment ?? null;
  }
  return tenantPlanOf(row, items, next);
}

export function statusOf(plan: TenantPlan, now: Date = new Date()): SubscriptionStatus {
  return subscriptionStatus(plan, now);
}

// The answer of GET /billing/plan
export function workspacePlanAnswer(plan: TenantPlan, now: Date = new Date()): WorkspacePlan {
  return {
    status: statusOf(plan, now),
    periodKind: plan.periodKind,
    plan: plan.plan,
    interval: plan.interval,
    accessEndsAt: plan.accessEndsAt,
    graceEndsAt: plan.graceEndsAt,
    chosenPlanCode: plan.chosenPlanCode,
    entitlements: plan.entitlements,
    nextPeriod: plan.nextPeriod,
    serverTime: now.toISOString(),
  };
}

// ---------------------------------------------------------------------------------------------
// The three refusals (24a.1's decision 22: their statuses are fixed by the contract)

export function workspaceReadOnly(): AppError {
  return new AppError(
    423,
    'workspace_read_only',
    'This workspace is read only because its plan and its grace days ended.',
  );
}

export function planFeatureMissing(feature: PlanFlagKey): AppError {
  return new AppError(403, 'plan_feature_missing', `The plan does not include ${feature}.`, {
    params: { feature },
  });
}

export function planLimitReached(key: PlanLimitKey, limit: number): AppError {
  return new AppError(403, 'plan_limit_reached', `The plan allows ${String(limit)} (${key}).`, {
    params: { limit, key },
  });
}
