import { Global, Module } from '@nestjs/common';

import { BillingController } from './billing.controller.js';
import { EntitlementGuard } from './entitlement.guard.js';
import { EntitlementService } from './entitlement.service.js';

// Step 24a: the plan's side of the API. Global, because the guard (AppModule), the sync push
// and the shop's checkout all ask EntitlementService, and none of their modules should need to
// import this one for it. The limit and approval checks need no service: they are functions on
// the caller's transaction (plan-limits.ts, workspace-plan.ts), so the worker's copies of those
// services use them too, without Redis.
@Global()
@Module({
  controllers: [BillingController],
  providers: [EntitlementService, EntitlementGuard],
  exports: [EntitlementService, EntitlementGuard],
})
export class BillingModule {}
