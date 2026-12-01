import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { WebsitePurgeQueue } from '../website/website-purge-queue.js';
import { AdminPlanReleasesController } from './admin-plan-releases.controller.js';
import { AdminPlansController } from './admin-plans.controller.js';
import { PlanReleasesService } from './plan-releases.service.js';
import { PlansService } from './plans.service.js';
import { PublicPlansController } from './public-plans.controller.js';
import { PublicPlansService } from './public-plans.service.js';

// Step 23a: what Omnivo sells (decisions 2–7). The console's half (admin-*) and the website's half
// (public-*) share the readers (plan-read.ts), never a service, like the storefront's two halves:
// the website's runs as omnivo_public, the console's as omnivo_platform (PlatformDb). Step 23c: a
// release asks the worker to clear the website's page from the CDN (WebsitePurgeQueue)
@Module({
  imports: [PlatformModule],
  controllers: [AdminPlansController, AdminPlanReleasesController, PublicPlansController],
  providers: [PlansService, PlanReleasesService, PublicPlansService, WebsitePurgeQueue],
})
export class PlansModule {}
