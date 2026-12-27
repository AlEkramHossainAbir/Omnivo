import { z } from 'zod';

import { accountRoutes } from './accounts.js';
import { agingRoutes } from './aging.js';
import { approvalRoutes, approvalRuleRoutes } from './approvals.js';
import { attachmentRoutes } from './attachments.js';
import { auditRoutes } from './audit.js';
import { authRoutes } from './auth.js';
import { billingRoutes } from './billing.js';
import { billingPaymentRoutes } from './billing-payments.js';
import {
  consoleCouponRoutes,
  consoleDesignRoutes,
  consolePaymentRoutes,
  consoleWorkspaceRoutes,
} from './console.js';
import { consoleCleanupRoutes } from './console-cleanup.js';
import { consolePeopleRoutes } from './console-people.js';
import { billRoutes } from './bills.js';
import { branchRoutes } from './branches.js';
import { defineRoute } from './http.js';
import { invitationRoutes } from './invitations.js';
import { invoiceRoutes } from './invoices.js';
import { journalRoutes, ledgerRoutes, openingBalanceRoutes, periodLockRoutes } from './journal.js';
import { memberRoutes } from './members.js';
import { notificationRoutes } from './notifications.js';
import { numberSeriesRoutes } from './numbering.js';
import { adminPlanReleaseRoutes, adminPlanRoutes, publicPlanRoutes } from './plans.js';
import { platformAuditRoutes, staffAuthRoutes, staffMeRoutes, staffTeamRoutes } from './staff.js';
import { meRoutes } from './preferences.js';
import { reportScheduleRoutes } from './report-schedules.js';
import { fiscalYearRoutes, reportExportRoutes, reportRoutes } from './reports.js';
import { stockMovementReportRoutes } from './stock-movement-report.js';
import { publicShopAccountRoutes } from './storefront-account.js';
import { storefrontRoutes } from './storefront-admin.js';
import { storefrontAppearanceRoutes } from './storefront-appearance.js';
import { storefrontBulkRoutes } from './storefront-bulk.js';
import { courierHistoryRoutes } from './storefront-courier-history.js';
import { storefrontCouponRoutes } from './storefront-coupons.js';
import { publicDesignPreviewRoutes, storefrontDesignRoutes } from './storefront-design-choice.js';
import { storefrontDomainRoutes } from './storefront-domain.js';
import {
  storefrontOrderDeliveryRoutes,
  storefrontOrderEmailRoutes,
  storefrontOrderRoutes,
} from './storefront-orders.js';
import { shippingRoutes } from './shipping.js';
import { chatRoutes } from './chat.js';
import { storefrontPaymentRoutes } from './storefront-payments.js';
import { storefrontPayoutRoutes } from './storefront-payouts.js';
import { publicStorefrontRoutes } from './storefront.js';
import { creditNoteRoutes } from './credit-notes.js';
import { customFieldRoutes } from './custom-fields.js';
import { customerGroupRoutes, customerRoutes } from './customers.js';
import { dashboardRoutes } from './dashboard.js';
import { debitNoteRoutes } from './debit-notes.js';
import { deliveryRoutes } from './deliveries.js';
import { deviceRoutes } from './devices.js';
import { documentOutputRoutes, publicDocumentRoutes } from './document-output.js';
import { goodsReceiptRoutes } from './goods-receipts.js';
import { posRoutes } from './pos.js';
import { posReturnRoutes } from './pos-returns.js';
import { posShiftRoutes } from './pos-shifts.js';
import { priceListRoutes } from './price-lists.js';
import { productCategoryRoutes } from './product-categories.js';
import { productImportRoutes } from './product-imports.js';
import { productRoutes } from './products.js';
import { purchaseCostRoutes } from './purchase.js';
import { purchaseAccountRoutes } from './purchase-accounts.js';
import { purchaseOrderRoutes } from './purchase-orders.js';
import { purchaseReturnRoutes } from './purchase-returns.js';
import { quotationRoutes } from './quotations.js';
import { receiptRoutes } from './receipts.js';
import { refundRoutes } from './refunds.js';
import { requisitionLineRoutes, requisitionRoutes } from './requisitions.js';
import { roleRoutes } from './roles.js';
import { salesAccountRoutes } from './sales-accounts.js';
import { salesOrderRoutes } from './sales-orders.js';
import { salesReturnRoutes } from './sales-returns.js';
import { salesPriceRoutes } from './sales.js';
import { settingsRoutes } from './settings.js';
import { setupRoutes } from './setup.js';
import { stockAccountRoutes } from './stock-accounts.js';
import { stockAdjustmentRoutes } from './stock-adjustments.js';
import { stockRevaluationRoutes } from './stock-revaluations.js';
import { stockTransferRoutes } from './stock-transfers.js';
import { stockRoutes } from './stock.js';
import { supplierPaymentRoutes } from './supplier-payments.js';
import { supplierRefundRoutes } from './supplier-refunds.js';
import { supplierGroupRoutes, supplierRoutes } from './suppliers.js';
import { syncRoutes } from './sync.js';
import { taxRateRoutes } from './tax-rates.js';
import { tradeReportRoutes } from './trade-reports.js';
import { vatReportRoutes } from './vat-report.js';
import { unitRoutes } from './units.js';
import { warehouseRoutes } from './warehouses.js';

export const healthRoutes = {
  check: defineRoute({
    method: 'GET',
    path: '/health',
    summary: 'Liveness check',
    auth: 'public',
    status: 200,
    response: z.object({ status: z.literal('ok') }),
  }),
};

// The type is written out, one `typeof` per group, because TypeScript would otherwise spell every
// route's whole type into the declaration file, and since step 27d that is longer than it agrees
// to write (TS7056). Each line names its group, so the declaration stays small and the type is the
// same as the one TypeScript worked out. A new group needs its line here and in the object below:
// leaving one out of either is a type error. Not an interface: the API and the OpenAPI writer take
// `routes` as a Record of groups, and an interface fits a Record only with an index signature,
// which would let `routes.storefrnt` type-check. Readonly, because nothing ever replaces a group
type Routes = Readonly<{
  health: typeof healthRoutes;
  auth: typeof authRoutes;
  me: typeof meRoutes;
  members: typeof memberRoutes;
  invitations: typeof invitationRoutes;
  roles: typeof roleRoutes;
  settings: typeof settingsRoutes;
  branches: typeof branchRoutes;
  numberSeries: typeof numberSeriesRoutes;
  audit: typeof auditRoutes;
  attachments: typeof attachmentRoutes;
  setup: typeof setupRoutes;
  notifications: typeof notificationRoutes;
  accounts: typeof accountRoutes;
  journal: typeof journalRoutes;
  ledger: typeof ledgerRoutes;
  openingBalances: typeof openingBalanceRoutes;
  periodLock: typeof periodLockRoutes;
  reports: typeof reportRoutes;
  fiscalYears: typeof fiscalYearRoutes;
  reportExports: typeof reportExportRoutes;
  dashboard: typeof dashboardRoutes;
  tradeReports: typeof tradeReportRoutes;
  aging: typeof agingRoutes;
  vatReport: typeof vatReportRoutes;
  stockMovementReport: typeof stockMovementReportRoutes;
  reportSchedules: typeof reportScheduleRoutes;
  units: typeof unitRoutes;
  productCategories: typeof productCategoryRoutes;
  customFields: typeof customFieldRoutes;
  products: typeof productRoutes;
  productImports: typeof productImportRoutes;
  warehouses: typeof warehouseRoutes;
  stock: typeof stockRoutes;
  stockAdjustments: typeof stockAdjustmentRoutes;
  stockTransfers: typeof stockTransferRoutes;
  stockRevaluations: typeof stockRevaluationRoutes;
  stockAccounts: typeof stockAccountRoutes;
  taxRates: typeof taxRateRoutes;
  customers: typeof customerRoutes;
  customerGroups: typeof customerGroupRoutes;
  priceLists: typeof priceListRoutes;
  salesPrices: typeof salesPriceRoutes;
  quotations: typeof quotationRoutes;
  salesOrders: typeof salesOrderRoutes;
  deliveries: typeof deliveryRoutes;
  invoices: typeof invoiceRoutes;
  receipts: typeof receiptRoutes;
  salesReturns: typeof salesReturnRoutes;
  creditNotes: typeof creditNoteRoutes;
  refunds: typeof refundRoutes;
  salesAccounts: typeof salesAccountRoutes;
  documentOutput: typeof documentOutputRoutes;
  publicDocuments: typeof publicDocumentRoutes;
  suppliers: typeof supplierRoutes;
  supplierGroups: typeof supplierGroupRoutes;
  approvalRules: typeof approvalRuleRoutes;
  approvals: typeof approvalRoutes;
  purchaseCosts: typeof purchaseCostRoutes;
  requisitions: typeof requisitionRoutes;
  requisitionLines: typeof requisitionLineRoutes;
  purchaseOrders: typeof purchaseOrderRoutes;
  goodsReceipts: typeof goodsReceiptRoutes;
  bills: typeof billRoutes;
  supplierPayments: typeof supplierPaymentRoutes;
  purchaseAccounts: typeof purchaseAccountRoutes;
  purchaseReturns: typeof purchaseReturnRoutes;
  debitNotes: typeof debitNoteRoutes;
  supplierRefunds: typeof supplierRefundRoutes;
  sync: typeof syncRoutes;
  devices: typeof deviceRoutes;
  pos: typeof posRoutes;
  posShifts: typeof posShiftRoutes;
  posReturns: typeof posReturnRoutes;
  publicStorefront: typeof publicStorefrontRoutes;
  storefront: typeof storefrontRoutes;
  storefrontBulk: typeof storefrontBulkRoutes;
  storefrontAppearance: typeof storefrontAppearanceRoutes;
  storefrontOrders: typeof storefrontOrderRoutes;
  storefrontOrderDeliveries: typeof storefrontOrderDeliveryRoutes;
  storefrontOrderEmails: typeof storefrontOrderEmailRoutes;
  // Step 39: the Steadfast phone check on a shop order
  courierHistory: typeof courierHistoryRoutes;
  storefrontCoupons: typeof storefrontCouponRoutes;
  storefrontPayments: typeof storefrontPaymentRoutes;
  storefrontPayouts: typeof storefrontPayoutRoutes;
  // Step 29e: the Design card, and the shop server's check of a preview link
  storefrontDesign: typeof storefrontDesignRoutes;
  publicDesignPreview: typeof publicDesignPreviewRoutes;
  publicShopAccount: typeof publicShopAccountRoutes;
  // Step 29f: the "Your own domain" card
  storefrontDomain: typeof storefrontDomainRoutes;
  shipping: typeof shippingRoutes;
  chat: typeof chatRoutes;
  // Step 23: the platform's plans. The Admin console's (auth 'staff') and the website's
  adminPlans: typeof adminPlanRoutes;
  adminPlanReleases: typeof adminPlanReleaseRoutes;
  publicPlans: typeof publicPlanRoutes;
  // Step 23b: the staff sign-in, who is signed in, the team and the platform's audit log
  staffAuth: typeof staffAuthRoutes;
  staffMe: typeof staffMeRoutes;
  staffTeam: typeof staffTeamRoutes;
  platformAudit: typeof platformAuditRoutes;
  billing: typeof billingRoutes;
  // Step 24b: paying for the plan, and SSLCommerz's return and notice
  billingPayments: typeof billingPaymentRoutes;
  // Step 24d: the Admin console's workspaces, payments and coupons
  consoleWorkspaces: typeof consoleWorkspaceRoutes;
  consolePayments: typeof consolePaymentRoutes;
  consoleCoupons: typeof consoleCouponRoutes;
  // Step 42: each workspace's shop template
  consoleDesigns: typeof consoleDesignRoutes;
  // Step 31a: the console's People page
  consolePeople: typeof consolePeopleRoutes;
  // Step 41 (41.5): what the unused-workspace cleanup will do next
  consoleCleanup: typeof consoleCleanupRoutes;
}>;

// API-র প্রতিটা endpoint এখানে। নতুন মডিউল = এখানে এক লাইন; API-র টেস্ট দেখে যে Nest-এর রুট আর
// এই তালিকা হুবহু মেলে, আর OpenAPI স্পেক এই তালিকা থেকেই লেখা হয়
export const routes: Routes = {
  health: healthRoutes,
  auth: authRoutes,
  me: meRoutes,
  members: memberRoutes,
  invitations: invitationRoutes,
  roles: roleRoutes,
  settings: settingsRoutes,
  branches: branchRoutes,
  numberSeries: numberSeriesRoutes,
  audit: auditRoutes,
  attachments: attachmentRoutes,
  setup: setupRoutes,
  notifications: notificationRoutes,
  accounts: accountRoutes,
  journal: journalRoutes,
  ledger: ledgerRoutes,
  openingBalances: openingBalanceRoutes,
  periodLock: periodLockRoutes,
  reports: reportRoutes,
  fiscalYears: fiscalYearRoutes,
  reportExports: reportExportRoutes,
  dashboard: dashboardRoutes,
  tradeReports: tradeReportRoutes,
  aging: agingRoutes,
  vatReport: vatReportRoutes,
  stockMovementReport: stockMovementReportRoutes,
  reportSchedules: reportScheduleRoutes,
  units: unitRoutes,
  productCategories: productCategoryRoutes,
  customFields: customFieldRoutes,
  products: productRoutes,
  productImports: productImportRoutes,
  warehouses: warehouseRoutes,
  stock: stockRoutes,
  stockAdjustments: stockAdjustmentRoutes,
  stockTransfers: stockTransferRoutes,
  stockRevaluations: stockRevaluationRoutes,
  stockAccounts: stockAccountRoutes,
  taxRates: taxRateRoutes,
  customers: customerRoutes,
  customerGroups: customerGroupRoutes,
  priceLists: priceListRoutes,
  salesPrices: salesPriceRoutes,
  quotations: quotationRoutes,
  salesOrders: salesOrderRoutes,
  deliveries: deliveryRoutes,
  invoices: invoiceRoutes,
  receipts: receiptRoutes,
  salesReturns: salesReturnRoutes,
  creditNotes: creditNoteRoutes,
  refunds: refundRoutes,
  salesAccounts: salesAccountRoutes,
  documentOutput: documentOutputRoutes,
  publicDocuments: publicDocumentRoutes,
  suppliers: supplierRoutes,
  supplierGroups: supplierGroupRoutes,
  approvalRules: approvalRuleRoutes,
  approvals: approvalRoutes,
  purchaseCosts: purchaseCostRoutes,
  requisitions: requisitionRoutes,
  requisitionLines: requisitionLineRoutes,
  purchaseOrders: purchaseOrderRoutes,
  goodsReceipts: goodsReceiptRoutes,
  bills: billRoutes,
  supplierPayments: supplierPaymentRoutes,
  purchaseAccounts: purchaseAccountRoutes,
  purchaseReturns: purchaseReturnRoutes,
  debitNotes: debitNoteRoutes,
  supplierRefunds: supplierRefundRoutes,
  sync: syncRoutes,
  devices: deviceRoutes,
  pos: posRoutes,
  posShifts: posShiftRoutes,
  posReturns: posReturnRoutes,
  publicStorefront: publicStorefrontRoutes,
  storefront: storefrontRoutes,
  storefrontBulk: storefrontBulkRoutes,
  storefrontAppearance: storefrontAppearanceRoutes,
  storefrontOrders: storefrontOrderRoutes,
  storefrontOrderDeliveries: storefrontOrderDeliveryRoutes,
  storefrontOrderEmails: storefrontOrderEmailRoutes,
  courierHistory: courierHistoryRoutes,
  storefrontCoupons: storefrontCouponRoutes,
  storefrontPayments: storefrontPaymentRoutes,
  storefrontPayouts: storefrontPayoutRoutes,
  storefrontDesign: storefrontDesignRoutes,
  publicDesignPreview: publicDesignPreviewRoutes,
  publicShopAccount: publicShopAccountRoutes,
  storefrontDomain: storefrontDomainRoutes,
  shipping: shippingRoutes,
  chat: chatRoutes,
  adminPlans: adminPlanRoutes,
  adminPlanReleases: adminPlanReleaseRoutes,
  publicPlans: publicPlanRoutes,
  staffAuth: staffAuthRoutes,
  staffMe: staffMeRoutes,
  staffTeam: staffTeamRoutes,
  platformAudit: platformAuditRoutes,
  billing: billingRoutes,
  billingPayments: billingPaymentRoutes,
  consoleWorkspaces: consoleWorkspaceRoutes,
  consolePayments: consolePaymentRoutes,
  consoleCoupons: consoleCouponRoutes,
  consoleDesigns: consoleDesignRoutes,
  consolePeople: consolePeopleRoutes,
  consoleCleanup: consoleCleanupRoutes,
};
