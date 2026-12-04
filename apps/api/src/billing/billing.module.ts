import { Global, Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { BillingPaymentsController } from './billing-payments.controller.js';
import { BillingPaymentsService } from './billing-payments.service.js';
import { BillingController } from './billing.controller.js';
import { EntitlementGuard } from './entitlement.guard.js';
import { EntitlementService } from './entitlement.service.js';

// Step 24a: the plan's side of the API. Global, because the guard (AppModule), the sync push
// and the shop's checkout all ask EntitlementService, and none of their modules should need to
// import this one for it. The limit and approval checks need no service: they are functions on
// the caller's transaction (plan-limits.ts, workspace-plan.ts), so the worker's copies of those
// services use them too, without Redis. Step 24b: paying for the plan (BillingPaymentsService),
// which reads the platform's rows through PlatformDb.
@Global()
@Module({
  imports: [PlatformModule],
  controllers: [BillingController, BillingPaymentsController],
  providers: [EntitlementService, EntitlementGuard, BillingPaymentsService],
  exports: [EntitlementService, EntitlementGuard],
})
export class BillingModule {}
