import type { PlanFlagKey } from '@omnivo/contracts';
import { keptPlan } from '@omnivo/sync';

import { useLocalCopy, useLocalQuery } from './local-data';
import { featureOn, planViewOf } from './plan-rules';

// Step 24c (decision C13): the POS screen's plan check, from the device's sealed copy alone. The
// POS reads everything from the device and never loads TanStack Query; asking GET /billing/plan here
// would add the query code (about 7 KB) to every POS chunk. It needs no answer of its own: the
// AppFrame around it keeps each answer in the copy (useKeepPlan), so online the copy is as fresh
// as the shell's, and offline it is all there is anyway. Nothing kept = on (C12).
export function useDevicePlanFeature(key: PlanFlagKey): boolean {
  const copy = useLocalCopy();
  const kept = useLocalQuery(copy ? keptPlan : null);
  return featureOn(planViewOf(null, kept ?? null), key);
}
