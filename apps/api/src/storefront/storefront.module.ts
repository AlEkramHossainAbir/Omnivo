import { Module } from '@nestjs/common';

import { AttachmentsModule } from '../attachments/attachments.module.js';
import { JournalModule } from '../journal/journal.module.js';
import { NumberingModule } from '../numbering/numbering.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SalesModule } from '../sales/sales.module.js';
import { ShopAccountController } from './accounts/shop-account.controller.js';
import { ShopAccountService } from './accounts/shop-account.service.js';
import { ShopperMailQueue } from '../shopper-mail/shopper-mail-queue.js';
import { StorefrontAppearanceService } from './admin/appearance.service.js';
import { StorefrontBulkService } from './admin/bulk.service.js';
import { StorefrontDesignService } from './admin/design.service.js';
import { StorefrontDesignSettingsService } from './admin/design-settings.service.js';
import { StorefrontCategoriesService } from './admin/categories.service.js';
import { StorefrontCollectionsService } from './admin/collections.service.js';
import { StorefrontCouponsService } from './admin/coupons.service.js';
import { StorefrontImagesService } from './admin/images.service.js';
import { StorefrontListingsService } from './admin/listings.service.js';
import { StorefrontPagesService } from './admin/pages.service.js';
import { StorefrontSettingsService } from './admin/settings.service.js';
import { StorefrontAdminController } from './admin/storefront-admin.controller.js';
import { StorefrontAppearanceController } from './admin/storefront-appearance.controller.js';
import { StorefrontBulkController } from './admin/storefront-bulk.controller.js';
import { StorefrontDesignController } from './admin/storefront-design.controller.js';
import { StorefrontDomainsController } from './domains/domains.controller.js';
import { StorefrontDomainsService } from './domains/domains.service.js';
import { StorefrontCouponsController } from './admin/storefront-coupons.controller.js';
import { StorefrontPaymentGatewayService } from './admin/payment-gateway.service.js';
import { StorefrontPaymentsController } from './admin/storefront-payments.controller.js';
import { GatewayAccounts } from './gateway-accounts.js';
import { PaymentPages } from './orders/payment-pages.js';
import { ShopPaymentReceipts } from './orders/payment-receipts.js';
import { ShopPaymentsService } from './orders/shop-payments.service.js';
import { SmsQueue } from '../sms/sms-queue.js';
import { ShopLimits } from './orders/shop-limits.js';
import { ShopOrdersController } from './orders/shop-orders.controller.js';
import { ShopOrdersService } from './orders/shop-orders.service.js';
import { ShopSalesOrderMaker } from './orders/sales-order-maker.js';
import { CourierHistoryController } from './orders/courier-history.controller.js';
import { CourierHistoryService } from './orders/courier-history.service.js';
import { StorefrontOrdersController } from './orders/storefront-orders.controller.js';
import { StorefrontOrdersService } from './orders/storefront-orders.service.js';
import { PublicStorefrontController } from './public-storefront.controller.js';
import { PublicStorefrontService } from './public-storefront.service.js';
import { ShopOrderMoves } from './orders/order-moves.js';
import { ShopCodReceipts } from './shipping/cod-receipts.js';
import { ChatChannelsService } from './chat/channels.service.js';
import { ChatController } from './chat/chat.controller.js';
import { ChatWebhooks } from './chat/chat-webhooks.js';
import { ChatConversationsService } from './chat/conversations.service.js';
import { CourierAccountsController } from './shipping/courier-accounts.controller.js';
import { CourierAccountsService } from './shipping/courier-accounts.service.js';
import { CourierWebhooks } from './shipping/courier-webhooks.js';
import { ShipmentNews } from './shipping/shipment-news.js';
import { PayoutBooks } from './payouts/payout-books.js';
import { PayoutsController } from './payouts/payouts.controller.js';
import { PayoutsService } from './payouts/payouts.service.js';
import { DesignPreviews } from './design-previews.js';
import { ShopDb } from './shop-db.js';

// Step 26f: the online shop's side of the API: the public reads (/public/v1). Step 26g adds the
// ERP's Storefront screens' routes (admin/), behind storefront.manage. The two halves share the
// tables and the photo addresses (media.ts), never a service: the public half runs as
// omnivo_public in a read-only transaction, the admin half as the signed-in member. Step 26h adds
// Appearance and the text pages, with their own controller (the contract's own group). Step 27a
// adds the shop server's order routes (orders/), as omnivo_shop, and the SMS they send. Step 27b
// adds Shop orders, the ERP's side of them (orders/storefront-orders.*): its moves make sales
// documents with the sales services (SalesModule), and the "Delivery charge" service with
// ProductsService. Step 27c adds Coupons (admin/coupons.service.ts, its own controller); the
// quote and placing an order read a coupon through coupon-sql.ts, never through that service, for
// the reason above. Step 27d adds paying online: the shop's payment routes (orders/shop-payments.*,
// as omnivo_shop), the Payment card (admin/payment-gateway.*), and the money receipt of a paid try
// (orders/payment-receipts.ts), which "Make the receipt" shares with the worker. The gateway itself
// comes from InfraModule (PAYMENT_GATEWAY). Step 28a adds couriers (shipping/): the Shop couriers
// page and the courier's webhook (one controller), the parcels of a shop order (shipping/
// shipments.ts, used by the order moves), and the courier's news, which moves an order with the
// buttons' own code (orders/order-moves.ts). The adapters come from InfraModule (COURIERS); the
// booking job and the poll run in the worker. Step 28c adds the courier's payout (payouts/), a
// document of its own with its number and its entry, so it imports the journal and the numbering.
// Step 29e adds the Design card (admin/design.service.ts, its own controller) and the preview links
// (design-previews.ts, in Redis), which ShopDb checks before a public read. Step 29f adds the "Your
// own domain" card (domains/, its own controller); its Cloudflare work runs in the worker only
@Module({
  imports: [AttachmentsModule, SalesModule, ProductsModule, JournalModule, NumberingModule],
  controllers: [
    PublicStorefrontController,
    ShopOrdersController,
    // Step 35a: the shoppers' accounts
    ShopAccountController,
    StorefrontAdminController,
    StorefrontBulkController,
    StorefrontAppearanceController,
    StorefrontDesignController,
    StorefrontDomainsController,
    StorefrontOrdersController,
    // Step 39: the Steadfast phone check on a shop order
    CourierHistoryController,
    StorefrontCouponsController,
    StorefrontPaymentsController,
    CourierAccountsController,
    PayoutsController,
    // Step 44a: the chat inbox, the Telegram card and Telegram's webhook
    ChatController,
  ],
  providers: [
    ShopDb,
    PublicStorefrontService,
    ShopOrdersService,
    ShopLimits,
    ShopAccountService,
    ShopperMailQueue,
    SmsQueue,
    StorefrontSettingsService,
    StorefrontCategoriesService,
    StorefrontImagesService,
    StorefrontListingsService,
    // Step 32: "Add to shop" for many products, and the products list's Shop column
    StorefrontBulkService,
    StorefrontCollectionsService,
    StorefrontAppearanceService,
    // Step 29b: a design's own options (the Appearance page reads them through it)
    StorefrontDesignSettingsService,
    // Step 29e: the Design card, and the preview links that ShopDb checks
    StorefrontDesignService,
    // Step 29f: the own domain card (the row and its outbox events; never a call to Cloudflare)
    StorefrontDomainsService,
    DesignPreviews,
    StorefrontPagesService,
    ShopSalesOrderMaker,
    StorefrontOrdersService,
    CourierHistoryService,
    StorefrontCouponsService,
    GatewayAccounts,
    PaymentPages,
    ShopPaymentsService,
    ShopPaymentReceipts,
    StorefrontPaymentGatewayService,
    ShopOrderMoves,
    // Step 28b: Delivered's COD receipt (ShopOrderMoves needs it)
    ShopCodReceipts,
    CourierAccountsService,
    CourierWebhooks,
    ShipmentNews,
    PayoutBooks,
    PayoutsService,
    ChatChannelsService,
    ChatConversationsService,
    ChatWebhooks,
  ],
})
export class StorefrontModule {}
