import {
  combineEntitlements,
  type PlanFlagKey,
  type PlanLimitKey,
  type SubscriptionPeriodKind,
  subscriptionStatus,
  type SubscriptionStatus,
  TRIAL_ENTITLEMENTS,
  type WorkspaceEntitlements,
  type WorkspacePlan,
} from '@omnivo/contracts';
import { tenantSubscriptionItems, tenantSubscriptions } from '@omnivo/db';
import { asc, eq } from 'drizzle-orm';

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
  // ISO strings, not Dates: the same value goes into Redis as JSON and comes back unchanged
  accessEndsAt: string | null;
  graceEndsAt: string | null;
  chosenPlanCode: string | null;
  entitlements: WorkspaceEntitlements;
}

type SubscriptionRow = typeof tenantSubscriptions.$inferSelect;
export type SubscriptionItemRow = typeof tenantSubscriptionItems.$inferSelect;

// The row → what the API works with. A trial keeps no rows of its own (decision 27): it always
// has everything, TRIAL_ENTITLEMENTS from the code, so a key added later is in every running trial
// at once. A plan's rows are combined by the contracts' one function, with the add-ons the
// workspace bought (step 24b), each counted `quantity` times. A trial has everything already, so
// its add-ons (none can be bought in a trial today) would add nothing
export function tenantPlanOf(
  row: SubscriptionRow,
  items: readonly SubscriptionItemRow[],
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
  return tenantPlanOf(row, items);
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
    accessEndsAt: plan.accessEndsAt,
    graceEndsAt: plan.graceEndsAt,
    chosenPlanCode: plan.chosenPlanCode,
    entitlements: plan.entitlements,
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
