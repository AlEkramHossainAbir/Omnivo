import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { ConsoleBankTransfersService } from './console-bank-transfers.service.js';
import { ConsoleCouponsController } from './console-coupons.controller.js';
import { ConsoleCouponsService } from './console-coupons.service.js';
import { ConsoleDesignsController } from './console-designs.controller.js';
import { ConsoleDesignsService } from './console-designs.service.js';
import { ConsolePaymentsController } from './console-payments.controller.js';
import { ConsolePaymentsService } from './console-payments.service.js';
import { ConsoleWorkspacesController } from './console-workspaces.controller.js';
import { ConsoleWorkspacesService } from './console-workspaces.service.js';

// Step 24d: the Admin console's Workspaces, Payments and Coupons (D3–D9). Every route is 'staff',
// and reaches the database through PlatformDb (or, for what 24b's settle writes as the workspace,
// a tenant transaction switched to the platform's role). EntitlementService comes from the global
// BillingModule, the gateway, the storage and the configuration from InfraModule
@Module({
  imports: [PlatformModule],
  controllers: [
    ConsoleWorkspacesController,
    ConsolePaymentsController,
    ConsoleCouponsController,
    // Step 29e (F1): a workspace's shop designs
    ConsoleDesignsController,
  ],
  providers: [
    ConsoleWorkspacesService,
    ConsoleBankTransfersService,
    ConsolePaymentsService,
    ConsoleCouponsService,
    ConsoleDesignsService,
  ],
})
export class ConsoleModule {}
