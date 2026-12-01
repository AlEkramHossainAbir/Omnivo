import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { hasFeature, planFeatureOf, runsWhenReadOnly } from '@omnivo/contracts';

import { routeOf } from '../common/http/endpoint.js';
import { currentPrincipal } from '../common/tenant/tenant-context.js';
import { EntitlementService } from './entitlement.service.js';
import { planFeatureMissing, statusOf, workspaceReadOnly } from './workspace-plan.js';

// Step 24a (decision 5): what the workspace's plan lets it do, for every member route. It runs
// after PermissionGuard (app.module.ts's order), so a person without the permission hears that
// first, and a removed member gets 401 before anything about the plan is read.
//
// Which route needs which flag, and which writes still run while read only, come from the
// contracts (gating.ts), like a route's permission: there is no decorator to forget, and the
// OpenAPI file says the same as this guard.
@Injectable()
export class EntitlementGuard implements CanActivate {
  constructor(private readonly entitlements: EntitlementService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const route = routeOf(context);
    // Public, 'shop' and 'staff' routes belong to no member's plan. The shop's checkout checks the
    // plan itself (ShopOrdersService.place), and its other routes finish orders already placed
    if (route?.auth !== 'bearer') return true;
    // A read needs nothing from the plan: no cache read, no work
    const feature = planFeatureOf(route);
    if (route.method === 'GET' && feature === undefined) return true;

    const plan = await this.entitlements.forTenant(currentPrincipal().tenantId);
    // Read only first: a closed workspace hears "closed", never "your plan lacks POS", because
    // paying is what opens both
    if (statusOf(plan) === 'read_only' && !runsWhenReadOnly(route)) throw workspaceReadOnly();
    if (feature !== undefined && !hasFeature(plan.entitlements, feature)) {
      throw planFeatureMissing(feature);
    }
    return true;
  }
}
