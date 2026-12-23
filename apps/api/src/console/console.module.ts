import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { PlatformModule } from '../platform/platform.module.js';
import { StoragePurgeQueue } from '../storage/storage-purge-queue.js';
import { ConsoleCleanupController } from './console-cleanup.controller.js';
import { ConsoleCleanupService } from './console-cleanup.service.js';
import { ConsoleBankTransfersService } from './console-bank-transfers.service.js';
import { ConsoleCouponsController } from './console-coupons.controller.js';
import { ConsoleCouponsService } from './console-coupons.service.js';
import { ConsoleDesignsController } from './console-designs.controller.js';
import { ConsoleDesignsService } from './console-designs.service.js';
import { ConsolePaymentsController } from './console-payments.controller.js';
import { ConsolePaymentsService } from './console-payments.service.js';
import { ConsolePeopleController } from './console-people.controller.js';
import { ConsolePeopleService } from './console-people.service.js';
import { ConsoleWorkspacesController } from './console-workspaces.controller.js';
import { ConsoleWorkspacesService } from './console-workspaces.service.js';

// Step 24d: the Admin console's Workspaces, Payments and Coupons (D3–D9). Every route is 'staff',
// and reaches the database through PlatformDb (or, for what 24b's settle writes as the workspace,
// a tenant transaction switched to the platform's role). EntitlementService comes from the global
// BillingModule, the gateway, the storage and the configuration from InfraModule
@Module({
  // Step 31a: AuthModule for VerificationLimits. AuthModule does not import this module
  imports: [PlatformModule, AuthModule],
  controllers: [
    ConsoleWorkspacesController,
    ConsolePaymentsController,
    ConsoleCouponsController,
    // Step 29e (F1): a workspace's shop designs
    ConsoleDesignsController,
    // Step 31a: People
    ConsolePeopleController,
    // Step 41 (41.5): the Cleanup page
    ConsoleCleanupController,
  ],
  providers: [
    ConsoleWorkspacesService,
    ConsoleBankTransfersService,
    ConsolePaymentsService,
    ConsoleCouponsService,
    ConsoleDesignsService,
    ConsolePeopleService,
    ConsoleCleanupService,
    // Step 31b (R5): the deleted workspace's files go to the worker after the commit
    StoragePurgeQueue,
  ],
})
export class ConsoleModule {}
