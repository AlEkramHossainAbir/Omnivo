import { Controller, Inject } from '@nestjs/common';
import { type RouteResponse, routes } from '@omnivo/contracts';

import { Endpoint } from '../common/http/endpoint.js';
import { currentPrincipal } from '../common/tenant/tenant-context.js';
import type { WithTenant } from '../common/tenant/with-tenant.js';
import { WITH_TENANT } from '../infra/tokens.js';
import { EntitlementService } from './entitlement.service.js';
import { usageOf } from './plan-limits.js';
import { workspacePlanAnswer } from './workspace-plan.js';

type Routes = typeof routes.billing;

// Step 24a: the workspace's plan, read by every member's app (the banners and the locked pages of
// 24c), and its usage, read by whoever may pay (core.billing.manage, in the contract)
@Controller()
export class BillingController {
  constructor(
    private readonly entitlements: EntitlementService,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
  ) {}

  // From the cache the guard fills, so the app's question on every page costs a Redis read. The
  // status and serverTime are worked out now, not cached
  @Endpoint(routes.billing.plan)
  async plan(): Promise<RouteResponse<Routes['plan']>> {
    return workspacePlanAnswer(await this.entitlements.forTenant(currentPrincipal().tenantId));
  }

  // In one transaction, with the plan read from the row (not the cache), like the limit checks
  @Endpoint(routes.billing.usage)
  usage(): Promise<RouteResponse<Routes['usage']>> {
    return this.withTenant(usageOf);
  }
}
