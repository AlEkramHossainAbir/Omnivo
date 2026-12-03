import { type PlanFlagKey, type PlanLimitKey, routes } from '@omnivo/contracts';
import { keepPlan, keptPlan } from '@omnivo/sync';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { call } from './api';
import { useLocalCopy, useLocalQuery } from './local-data';
import { featureOn, limitIn, type PlanView, planViewOf, statusIn } from './plan-rules';
import { useOnline } from './use-online';
import { useTenantId } from './workspace';

// Step 24c: the workspace's plan as every screen reads it: the menu's locks (C9), the banner
// (C7), the limit lines (C10), the POS (C13), the approval card (C14) and the device-mode forms
// (C11). One answer from GET /billing/plan, kept in the device's sealed copy (C12), and read here.

// ---------------------------------------------------------------------------------------------
// The answer

// The API keeps its own copy of the plan in Redis for 5 minutes (EntitlementService). Asking more
// often would only get the same answer; asking less often would let a page left open miss the day
// the trial ends. A payment refreshes it at once (the billing page invalidates ['billing', tenant]),
// so this is the slow path
export const PLAN_STALE_MS = 5 * 60 * 1000;

export function planQuery(tenantId: string) {
  return queryOptions({
    // Under ['billing', tenant], so a payment refreshes the plan, the usage and the payments with
    // one invalidate
    queryKey: ['billing', tenantId, 'plan'],
    queryFn: () => call(routes.billing.plan),
    staleTime: PLAN_STALE_MS,
    // Asked again while the tab is open, so the banner turns over without a reload. TanStack does
    // not poll a hidden tab
    refetchInterval: PLAN_STALE_MS,
  });
}

export function usePlanView(): PlanView | null {
  const tenantId = useTenantId();
  const online = useOnline();
  const copy = useLocalCopy();
  const live = useQuery({ ...planQuery(tenantId), enabled: online && tenantId !== '' });
  // undefined while the copy is read, null when it keeps nothing
  const kept = useLocalQuery(copy ? keptPlan : null);
  return planViewOf(
    // dataUpdatedAt: the device's clock when this answer arrived, the receivedAt keepPlan keeps
    live.data ? { plan: live.data, receivedAt: live.dataUpdatedAt } : null,
    kept ?? null,
  );
}

// Called once, by the AppFrame (around the shell and the POS screen): each new answer goes into the
// sealed copy, so the next offline opening still knows the plan. A write that fails (the storage
// is full) leaves the older copy; the Sync page's storage card says what is wrong.
export function useKeepPlan(): void {
  const tenantId = useTenantId();
  const online = useOnline();
  const copy = useLocalCopy();
  const live = useQuery({ ...planQuery(tenantId), enabled: online && tenantId !== '' });
  const { data, dataUpdatedAt } = live;
  useEffect(() => {
    if (!copy || !data) return;
    keepPlan(copy, data, dataUpdatedAt).catch(() => undefined);
  }, [copy, data, dataUpdatedAt]);
}

export function usePlanFeature(key: PlanFlagKey): boolean {
  return featureOn(usePlanView(), key);
}

export function usePlanLimit(key: PlanLimitKey): number | null | undefined {
  return limitIn(usePlanView(), key);
}

// C11: a form in device mode with the kept plan read only saves nothing, like the 7-day rule. The
// API would refuse the push anyway (423), and the change would wait on the device for nothing
export function usePlanReadOnly(): boolean {
  return statusIn(usePlanView()) === 'read_only';
}
