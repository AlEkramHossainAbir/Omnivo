import {
  type DynamicModule,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

import { AccountsModule } from './accounts/accounts.module.js';
import { AttachmentsModule } from './attachments/attachments.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthMiddleware } from './auth/auth.middleware.js';
import { AuthModule } from './auth/auth.module.js';
import { BillingModule } from './billing/billing.module.js';
import { EntitlementGuard } from './billing/entitlement.guard.js';
import { BranchesModule } from './branches/branches.module.js';
import { ConsoleModule } from './console/console.module.js';
import { CustomFieldsModule } from './custom-fields/custom-fields.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { ContractInterceptor } from './common/http/contract.interceptor.js';
import { ProblemFilter } from './common/http/problem.filter.js';
import { RequestContextMiddleware } from './common/request/request-context.js';
import type { Config } from './config.js';
import { DocsController } from './docs/docs.controller.js';
import { HealthController } from './health/health.controller.js';
import { InfraModule } from './infra/infra.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { JournalModule } from './journal/journal.module.js';
import { MembersModule } from './members/members.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { NumberingModule } from './numbering/numbering.module.js';
import { PosModule } from './pos/pos.module.js';
import { PermissionGuard } from './rbac/permission.guard.js';
import { PlansModule } from './plans/plans.module.js';
import { PlatformModule } from './platform/platform.module.js';
import { StaffGuard } from './platform/staff.guard.js';
import { ProductsModule } from './products/products.module.js';
import { PurchaseModule } from './purchase/purchase.module.js';
import { RbacModule } from './rbac/rbac.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RolesModule } from './roles/roles.module.js';
import { SalesModule } from './sales/sales.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SetupModule } from './setup/setup.module.js';
import { StaffModule } from './staff/staff.module.js';
import { ShopKeyGuard } from './storefront/shop-key.guard.js';
import { StorefrontModule } from './storefront/storefront.module.js';
import { SyncModule } from './sync/sync.module.js';
import { TaxModule } from './tax/tax.module.js';

@Module({})
export class AppModule implements NestModule {
  // config বাইরে থেকে আসে: main.ts-এ process.env থেকে, টেস্টে Testcontainers-এর URL থেকে
  static register(config: Config): DynamicModule {
    return {
      module: AppModule,
      imports: [
        InfraModule.register(config),
        RbacModule,
        AuthModule,
        MembersModule,
        InvitationsModule,
        RolesModule,
        SettingsModule,
        BranchesModule,
        NumberingModule,
        AuditModule,
        AttachmentsModule,
        SetupModule,
        NotificationsModule,
        AccountsModule,
        JournalModule,
        ReportsModule,
        DashboardModule,
        CustomFieldsModule,
        ProductsModule,
        InventoryModule,
        TaxModule,
        SalesModule,
        DocumentsModule,
        PurchaseModule,
        SyncModule,
        PosModule,
        StorefrontModule,
        // Step 23a: the platform's own side: the Admin console's staff and the plans
        PlatformModule,
        PlansModule,
        // Step 23b: the team's sign-in, the team page and the platform's audit log
        StaffModule,
        // Step 24a: each workspace's plan, its guard and the limits
        BillingModule,
        // Step 24d: the Admin console's Workspaces, Payments and Coupons
        ConsoleModule,
      ],
      controllers: [HealthController, ...(config.exposeDocs ? [DocsController] : [])],
      providers: [
        // ক্রম গুরুত্বপূর্ণ: আগে "কে" (AuthGuard → 401), তারপর "কী করতে পারে" (PermissionGuard → 403)
        { provide: APP_GUARD, useClass: AuthGuard },
        // Step 27a: "who" for the shop's server: its key, on the 'shop' routes only (→ 401)
        { provide: APP_GUARD, useClass: ShopKeyGuard },
        { provide: APP_GUARD, useClass: PermissionGuard },
        // Step 24a: what the workspace's plan allows, on the 'bearer' routes only (→ 423 read only,
        // 403 plan_feature_missing). After PermissionGuard: a removed member gets 401 and a person
        // without the permission 403 first, before the plan is even read
        { provide: APP_GUARD, useClass: EntitlementGuard },
        // Step 23a: "what may this staff member do", on the 'staff' routes only (→ 403). After
        // AuthGuard, which answered 401 when there was no staff token
        { provide: APP_GUARD, useClass: StaffGuard },
        // প্রতিটা response চুক্তির schema দিয়ে যাচাই আর অচেনা ফিল্ড ছাঁটাই
        { provide: APP_INTERCEPTOR, useClass: ContractInterceptor },
        // প্রতিটা error একই আকারে: RFC 9457 problem + আমাদের code
        { provide: APP_FILTER, useClass: ProblemFilter },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    // ক্রম: আগে request-এর পরিচয় (id, IP) — তারপর টোকেন। দুটোই সব রুটে, public-এও (লগইনের audit)
    consumer.apply(RequestContextMiddleware, AuthMiddleware).forRoutes('{*splat}');
  }
}
