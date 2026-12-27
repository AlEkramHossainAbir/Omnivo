import { Injectable } from '@nestjs/common';
import type { OutboxEventType } from '@omnivo/db';

import { VerificationEmailHandler } from '../auth/verification-email.handler.js';
import { BillingReceiptEmailHandler } from '../billing/receipt-email.handler.js';
import { BillingReceiptFileHandler } from '../billing/receipt-file.handler.js';
import { BillingReminderEmailHandler } from '../billing/reminder-email.handler.js';
import type { EventHandler } from '../common/outbox/outbox.js';
import { DocumentEmailHandler } from '../documents/email.handler.js';
import { DocumentFileHandler } from '../documents/file.handler.js';
import { LowStockHandler } from '../inventory/low-stock.handler.js';
import { InvitationEmailHandler } from '../invitations/invitation-email.handler.js';
import { MemberJoinedHandler } from '../invitations/member-joined.handler.js';
import { ShiftVarianceHandler } from '../pos/shift-variance.handler.js';
import { SoldBelowCostHandler } from '../pos/sold-below-cost.handler.js';
import { SoldShortHandler } from '../pos/sold-short.handler.js';
import { ProductImportHandler } from '../products/import.handler.js';
import { DeletionWarningEmailHandler } from '../platform/deletion-warning.handler.js';
import { ReportExportHandler } from '../reports/export.handler.js';
import { ReportScheduleEmailHandler } from '../reports/report-schedule-email.handler.js';
import { ReportScheduleRunHandler } from '../reports/report-schedule-run.handler.js';
import { CatalogHandler } from '../setup/catalog.handler.js';
import { ChartHandler } from '../setup/chart.handler.js';
import { ProvisioningHandler } from '../setup/provisioning.handler.js';
import { StockAccountsHandler } from '../setup/stock-accounts.handler.js';
import { TaxRatesHandler } from '../setup/tax-rates.handler.js';
import { WelcomeEmailHandler } from '../setup/welcome-email.handler.js';
import { ChatAssistantHandler } from '../storefront/chat/assistant/assistant.handler.js';
import { ChatPhotoHandler } from '../storefront/chat/photo.handler.js';
import { ChatSendHandler } from '../storefront/chat/send.handler.js';
import { ChatWaitingHandler } from '../storefront/chat/waiting.handler.js';
import { StorefrontImageHandler } from '../storefront/image.handler.js';
import { OrderConfirmedHandler } from '../storefront/orders/order-confirmed.handler.js';
import { ShopOrderEmailHandler } from '../storefront/orders/order-email.handler.js';
import { PaymentPaidHandler } from '../storefront/orders/payment-paid.handler.js';
import { ShipmentBookingHandler } from '../storefront/shipping/booking.handler.js';
import { DomainRemoveHandler } from '../storefront/domains/domain-remove.handler.js';
import { DomainRequestHandler } from '../storefront/domains/domain-request.handler.js';

// Which handler runs for which event — the one place to look. The mapped type ties each key to a
// handler of exactly that event, so wiring the invitation handler to 'member.joined' (or leaving
// an event out) does not compile. One handler per event for now; when an event needs a second
// consumer, the value becomes a list and the job id gets the handler's name.
type HandlerMap = { [T in OutboxEventType]: EventHandler<T> };

@Injectable()
export class EventHandlers {
  private readonly byType: HandlerMap;

  constructor(
    welcome: WelcomeEmailHandler,
    verificationEmail: VerificationEmailHandler,
    provisioning: ProvisioningHandler,
    invitationEmail: InvitationEmailHandler,
    memberJoined: MemberJoinedHandler,
    chart: ChartHandler,
    reportExport: ReportExportHandler,
    catalog: CatalogHandler,
    productImport: ProductImportHandler,
    lowStock: LowStockHandler,
    stockAccounts: StockAccountsHandler,
    taxRates: TaxRatesHandler,
    documentFile: DocumentFileHandler,
    documentEmail: DocumentEmailHandler,
    soldShort: SoldShortHandler,
    shiftVariance: ShiftVarianceHandler,
    soldBelowCost: SoldBelowCostHandler,
    scheduleRun: ReportScheduleRunHandler,
    scheduleEmail: ReportScheduleEmailHandler,
    storefrontImage: StorefrontImageHandler,
    orderConfirmed: OrderConfirmedHandler,
    paymentPaid: PaymentPaidHandler,
    shipmentBooking: ShipmentBookingHandler,
    domainRequest: DomainRequestHandler,
    domainRemove: DomainRemoveHandler,
    receiptFile: BillingReceiptFileHandler,
    receiptEmail: BillingReceiptEmailHandler,
    reminderEmail: BillingReminderEmailHandler,
    shopOrderEmail: ShopOrderEmailHandler,
    deletionWarning: DeletionWarningEmailHandler,
    chatSend: ChatSendHandler,
    chatWaiting: ChatWaitingHandler,
    chatPhoto: ChatPhotoHandler,
    chatAssistant: ChatAssistantHandler,
  ) {
    this.byType = {
      'workspace.created': welcome,
      'account.verification_requested': verificationEmail,
      'workspace.setup_requested': provisioning,
      'invitation.issued': invitationEmail,
      'member.joined': memberJoined,
      'workspace.chart_requested': chart,
      'report.export_requested': reportExport,
      'workspace.catalog_requested': catalog,
      'product.import_requested': productImport,
      'stock.below_reorder': lowStock,
      'workspace.stock_accounts_requested': stockAccounts,
      'workspace.tax_rates_requested': taxRates,
      'document.file_requested': documentFile,
      'document.email_requested': documentEmail,
      'pos.sold_short': soldShort,
      'pos.shift_variance': shiftVariance,
      'pos.sold_below_cost': soldBelowCost,
      'report.schedule_due': scheduleRun,
      'report.schedule_email': scheduleEmail,
      'storefront.image_uploaded': storefrontImage,
      'storefront.order_confirmed': orderConfirmed,
      'storefront.payment_paid': paymentPaid,
      'storefront.shipment_requested': shipmentBooking,
      'storefront.domain_requested': domainRequest,
      'storefront.domain_removed': domainRemove,
      'billing.payment_paid': receiptFile,
      'billing.receipt_email': receiptEmail,
      'billing.reminder_email': reminderEmail,
      'storefront.order_email': shopOrderEmail,
      'workspace.deletion_warning': deletionWarning,
      'chat.message_queued': chatSend,
      'chat.waiting': chatWaiting,
      'chat.photo_received': chatPhoto,
      'chat.assistant_due': chatAssistant,
    };
  }

  for<T extends OutboxEventType>(type: T): EventHandler<T> {
    return this.byType[type];
  }
}
