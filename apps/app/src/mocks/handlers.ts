import {
  type Account,
  accountTypeFits,
  addQuantity,
  APPROVAL_DOCUMENTS,
  type AuditAction,
  type AuthSession,
  compareMoney,
  compareQuantity,
  dashboardCardsFor,
  type ErrorCode,
  isCostSort,
  isStockValueSort,
  type PermissionKey,
  type Preferences,
  type ProductCategory,
  routes,
  type Settings,
  STOCK_ACCOUNT_USES,
} from '@omnivo/contracts';
import { delay, http, HttpResponse, type HttpResponseResolver } from 'msw';

import { API_URL } from '../lib/api';
import { dashboardOf } from './dashboard-data';
import { meIn, OWNER, WORKSPACES, type Workspace } from './fixtures';
import {
  allocateReceipt,
  assertNotVoided,
  checkCostFloor,
  confirmWithCredit,
  createReceipt,
  creditOf,
  findInvoice,
  findReceipt,
  listInvoices,
  listReceipts,
  type MockInvoice,
  postInvoice,
  removeInvoice,
  saveInvoice,
  toInvoice,
  toReceipt,
  voidReceipt,
} from './invoice-data';
import {
  createShare,
  emailDraft,
  findFile,
  publicDocument,
  requestFile,
  revokeShare,
  sendEmail,
  settleDocumentOutput,
  toDocumentEmail,
  toDocumentFile,
  toDocumentShare,
} from './document-output-data';
import { mock, MockProblem, problem, readBody, readQuery, reply, setRouteGate } from './mock';
import {
  allocateCreditNote,
  assertCreditNotePosted,
  assertRefundNotVoided,
  createRefund,
  findCreditNote,
  findRefund,
  findReturn,
  listCreditNotes,
  listRefunds,
  listReturns,
  type MockCreditNote,
  type MockSalesReturn,
  postCreditNote,
  postReturn,
  removeCreditNote,
  removeReturn,
  saveCreditNote,
  saveReturn,
  toCreditNote,
  toReturn,
  voidRefund,
} from './return-data';
import {
  assertCanChange,
  assertRoleNameFree,
  demoPreview,
  expiry,
  findMember,
  findRole,
  isOpen,
  MOCK_SEND_DELAY_MS,
  newToken,
  roleList,
  toInvitation,
  toRole,
} from './people-data';
import {
  assertAccountCodeFree,
  assertNotLocked,
  codeOf,
  findAccount,
  parentFor,
} from './accounting-data';
import {
  allocatePayment,
  cancelBill,
  cancelPayment,
  findBill,
  findPayment,
  listBills,
  listPayments,
  type MockBill,
  type MockSupplierPayment,
  paymentSummaryOf,
  postBill,
  postPayment,
  removeBill,
  removePayment,
  reopenBill,
  reopenPayment,
  saveBill,
  savePayment,
  submitBill,
  submitPayment,
  toBill,
  toSupplierPayment,
  voidPayment,
} from './bill-data';
import {
  checkLines,
  findEntry,
  ledgerOf,
  openingOf,
  postDraft,
  postNew,
  replaceDraft,
  reverseEntry,
  saveOpening,
  setLockDate,
  sortedEntries,
  statementOf,
  summaryOf,
  writeDraft,
} from './journal-data';
import {
  balanceSheetOf,
  closeYear,
  createExport,
  exportUrl,
  fiscalYearsOf,
  profitAndLossOf,
  reopenYear,
  settleExports,
  toExport,
  trialBalanceOf,
} from './report-data';
import {
  createSchedule,
  pauseSchedule,
  removeSchedule,
  resumeSchedule,
  scheduleCandidatesOf,
  scheduleListOf,
  updateSchedule,
} from './report-schedule-data';
import {
  apAgingOf,
  apAgingPartyOf,
  arAgingOf,
  arAgingPartyOf,
  purchaseReportOf,
  salesReportOf,
} from './trade-report-data';
import { stockMovementOf, vatDocumentsOf, vatReportOf } from './vat-stock-report-data';
import {
  bulkPreviewOf,
  candidatePage,
  categoryList,
  completeUpload,
  createCategory,
  createListing,
  createListings,
  createShop,
  followProductInShop,
  launchShop,
  listingOf,
  listingPage,
  moveCategory,
  productStatusOf,
  publishListings,
  receivePhoto,
  removeCategory,
  removeListing,
  setPublished,
  setupOf,
  startUpload,
  updateCategory,
  updateListing,
  updateShop,
  uploadState,
} from './storefront-data';
import {
  appearanceOf,
  collectionOf,
  createBanner,
  createCollection,
  createTile,
  deleteBanner,
  deleteCollection,
  deleteHero,
  deletePage,
  deleteTile,
  designChoiceOf,
  moveBlock,
  pageList,
  previewDesign,
  saveDesignSettings,
  saveHero,
  savePage,
  saveSpotlight,
  textPageOf,
  updateBanner,
  updateCollection,
  updateTheme,
  updateTile,
} from './storefront-appearance-data';
import {
  assignChat,
  chatCardOf,
  chatMessagesOf,
  chatOf,
  chatPage,
  checkBot,
  connectBot,
  disconnectBot,
  resendChat,
  sendChat,
  setChatStatus,
  updateAssistantOf,
  updateBot,
  waitingChats,
} from './storefront-chat-data';
import { addDomain, checkDomain, domainCardOf, removeDomain } from './storefront-domain-data';
import {
  couponOf,
  couponPage,
  couponSnapshot,
  createCoupon,
  setCouponArchived,
  toCoupon,
  updateCoupon,
} from './storefront-coupon-data';
import {
  cancelShopOrder,
  courierDeliver,
  deliverShopOrder,
  findShopOrder,
  bookShopOrder,
  type MadeSalesOrder,
  makeShopCodReceipt,
  makeShopPaymentReceipt,
  packPlanOf,
  packShopOrder,
  partlyDeliverShopOrder,
  confirmShopOrderByPhone,
  retrySalesOrder,
  retryShopParcel,
  returnPlanOf,
  returnShopOrder,
  shipShopOrder,
  shopCourierNews,
  shopOrderCounts,
  shopOrderPage,
  toShopOrder,
} from './storefront-order-data';
import { checkCourierHistory, keptCourierHistory } from './courier-history-data';
import {
  createGateway,
  gatewaySetup,
  gatewaySnapshot,
  testGateway,
  toGateway,
  updateGateway,
} from './storefront-payment-data';
import {
  courierChoicesOf,
  courierExportOf,
  courierSetup,
  courierSnapshot,
  createCourier,
  renewCourierToken,
  setCourierArchived,
  setDefaultCourier,
  testCourier,
  toCourierAccount,
  updateCourier,
} from './storefront-shipping-data';
import {
  assertReceiptNotPaidOut,
  createPayout,
  getPayout,
  listPayouts,
  matchPayoutFile,
  payoutParcelsOf,
  payoutSetupOf,
  toPayout,
  voidPayout,
} from './storefront-payout-data';
import {
  checkout,
  checkPayment,
  paymentOf,
  paymentsOf,
  planRefusal,
  publicCatalog,
  quoteFor,
  subscriptionOf,
  usageOf,
  workspacePlanOf,
} from './subscription-data';
import {
  findProduct,
  IMPORT_DELAY_MS,
  listProducts,
  type MockImport,
  saveProduct,
  settleImports,
  productSummaryOf,
  toImport,
} from './product-data';
import {
  cancelPurchaseOrder,
  closePurchaseOrder,
  findGoodsReceipt,
  findPurchaseOrder,
  listGoodsReceipts,
  listPurchaseOrders,
  postGoodsReceipt,
  purchaseOrderSummaryOf,
  removeGoodsReceipt,
  removePurchaseOrder,
  reopenPurchaseOrder,
  saveGoodsReceipt,
  savePurchaseOrder,
  submitPurchaseOrder,
  toGoodsReceipt,
  toPurchaseOrder,
} from './purchase-order-data';
import {
  allocateDebitNote,
  assertDebitNotePosted,
  assertSupplierRefundNotVoided,
  createSupplierRefund,
  findDebitNote,
  findPurchaseReturn,
  findSupplierRefund,
  listDebitNotes,
  listPurchaseReturns,
  listSupplierRefunds,
  type MockDebitNote,
  type MockPurchaseReturn,
  postDebitNote,
  postPurchaseReturn,
  removeDebitNote,
  removePurchaseReturn,
  saveDebitNote,
  savePurchaseReturn,
  toDebitNote,
  toPurchaseReturn,
  voidSupplierRefund,
} from './purchase-return-data';
import {
  assertCustomerUnused,
  assertGroupNameFree,
  assertPriceListNameFree,
  assertProductTaxRate,
  balanceOf,
  createTaxRate,
  customerSummaryOf,
  dropStalePrices,
  findCustomer,
  findGroup,
  findPriceList,
  findTaxRate,
  listCustomers,
  priceItemsOf,
  refreshPartyRefs,
  saveCustomer,
  setPriceItems,
  setTaxRateArchived,
  sortedTaxRates,
  toCustomer,
  toGroup,
  toPriceList,
  updateTaxRate,
} from './sales-data';
import {
  answerQuotation,
  changeOrderStatus,
  createOrder,
  findDelivery,
  findOrder,
  findQuotation,
  listDeliveries,
  listOrders,
  listQuotations,
  lookupPrices,
  type MockOrder,
  pageOf,
  postDelivery,
  removeDelivery,
  removeOrder,
  removeQuotation,
  saveDelivery,
  saveQuotation,
  toDelivery,
  toOrder,
  toQuotation,
  updateOrder,
} from './sales-document-data';
import {
  approvalsNeedRole,
  cancelRequisition,
  closeRequisition,
  decide,
  describeLevels,
  findRequisition,
  forgetRole,
  listRequisitions,
  lookupCosts,
  onApproved,
  openLines,
  removeRequisition,
  reopenRequisition,
  requisitionSummaryOf,
  saveRequisition,
  saveRule,
  submitRequisition,
  toRequisition,
  toRule,
  waitingList,
} from './requisition-data';
import { settleSetup, startSetup } from './setup-data';
import {
  averageCostOf,
  batchReport,
  cardOf,
  findAdjustment,
  findRevaluation,
  findTransfer,
  listStock,
  movementsOf,
  postAdjustment,
  receiveTransfer,
  reorderReport,
  revalue,
  saveAdjustment,
  saveTransfer,
  sendTransfer,
  setLevel,
  valuationList,
  valuationSummary,
  warehouse as newWarehouse,
} from './stock-data';
import {
  assertSupplierGroupNameFree,
  copyToCustomer,
  copyToSupplier,
  findSupplier,
  findSupplierGroup,
  listSuppliers,
  makeCustomer,
  makeSupplier,
  removeSupplier,
  saveSupplier,
  supplierSummaryOf,
  toSupplier,
  toSupplierGroup,
} from './supplier-data';
import {
  assertNoActiveDevices,
  deviceList,
  keepSession,
  moveDevice,
  myDevices,
  renameDevice,
  revokeDevice,
} from './device-data';
import {
  assertNoHeldRegister,
  claimRegister,
  createRegister,
  findRegister,
  findSale,
  listRegisters,
  listSales,
  registerSnapshot,
  releaseRegister,
  setRegisterArchived,
  soldShortList,
  toPosSale,
  toRegister,
  updateRegister,
  usedByPos,
} from './pos-data';
import {
  findPosReturn,
  listPosReturns,
  registerSales,
  returnableSale,
  toPosReturn,
} from './pos-return-data';
import {
  closeWithoutCount,
  createCashReason,
  findCashReason,
  findShift,
  listCashReasons,
  listShifts,
  reasonSnapshot,
  setReasonArchived,
  toShift,
  updateCashReason,
} from './pos-shift-data';
import { push } from './push-data';
import { deviceFor, deviceKey, pull, registerDevice } from './sync-data';
import {
  assertCodeFree,
  checkVersion,
  dataOf,
  diff,
  findBranch,
  record,
  seriesList,
  startFresh,
  transaction,
  type WorkspaceData,
} from './workspace-data';

// mock সার্ভারের অবস্থা — শুধু এই ট্যাবের memory-তে, reload করলে আবার শুরু থেকে
let signedIn = true;
// The company of a sign-up whose email link is not opened yet (see routes.auth.signUp below)
const MOCK_SIGN_UP_KEY = 'omnivo-mock-sign-up';
// Step 18c: the sign-in this browser uses, like the API's session id. A new one at every sign-in; a
// device remembers the one it was last used with (device-data.ts), so revoking it can end it.
let sessionId = crypto.randomUUID();
let workspace: Workspace = WORKSPACES[0];
let preferences: Preferences = { language: null, theme: 'system' };
// Step 37: the signed-in member's own choice of emails for new shop orders, for this session
let shopOrderEmails = true;

// আপলোড হওয়া ফাইল: storage-এর বদলে ব্রাউজারের blob URL — <img src>-এ সরাসরি বসে
const uploads = new Map<string, { contentType: string; sizeBytes: number; url?: string }>();
const MOCK_STORAGE = `${API_URL}/mock-storage`;

// settleSetup / settleExports: a started setup or an asked-for export "finishes" on the first read
// after its delay, like the worker would
function current() {
  const data = dataOf(workspace);
  settleSetup(data);
  settleExports(data);
  settleDocumentOutput(data);
  settleImports(data.catalog, (type, params) => {
    data.notifications.unshift({
      id: crypto.randomUUID(),
      type,
      params,
      readAt: null,
      createdAt: new Date().toISOString(),
    });
  });
  return data;
}

function me() {
  const data = current();
  return meIn(workspace, data.settings.companyName, preferences, data.setup.status);
}

// handler-এর ভেতরে MockProblem ছুড়লেই আসল API-র মতো problem response — প্রতিটা নিয়মে আলাদা
// if/return লিখতে হয় না
function guarded(resolver: HttpResponseResolver): HttpResponseResolver {
  return async (info) => {
    try {
      return await resolver(info);
    } catch (error) {
      if (error instanceof MockProblem) {
        return problem(error.status, error.code, error.fieldErrors, error.params);
      }
      throw error;
    }
  };
}

// Step 26g: every Storefront route needs storefront.manage, like the API's guard. The owner has it;
// a test's role (fixtures.ts → MOCK_ROLE_KEY) may not
function shopData(): WorkspaceData {
  if (!me().permissions.includes('storefront.manage')) {
    throw new MockProblem(403, 'permission_missing');
  }
  return current();
}

// Step 27b: the Shop orders' routes ask for their own permission, as the API's guard does:
// storefront.order.read to read, storefront.order.manage for every move (decision 9). A packer
// with these two alone has no storefront.manage
function shopOrderData(permission: PermissionKey): WorkspaceData {
  if (!me().permissions.includes(permission)) {
    throw new MockProblem(403, 'permission_missing');
  }
  return current();
}

// Step 24c: the plan's guard runs before every route (mock.ts), as the API's EntitlementGuard runs
// after its other guards: for the workspace signed in now, read when the request comes
setRouteGate((route) => planRefusal(subscriptionOf(workspace.tenantId), route));

// Step 24c: the pay routes and the usage ask for core.billing.manage, like the API's guard. GET
// /billing/plan asks for nothing: every member's app reads it
function billingSubscription() {
  if (!me().permissions.includes('core.billing.manage')) {
    throw new MockProblem(403, 'permission_missing');
  }
  return subscriptionOf(workspace.tenantId);
}

// The audit row of a move (the API's move()): the shop's number, the status before and after, and
// the reason a member typed when cancelling
function recordShopMove(
  data: WorkspaceData,
  action: AuditAction,
  order: { id: string; orderNo: string; status: string; cancelReason: string | null },
  before: string,
): void {
  record(
    data,
    action,
    'storefront_order',
    order.id,
    diff(
      { order: order.orderNo, status: before },
      {
        order: order.orderNo,
        status: order.status,
        ...(action === 'storefront_order.cancelled' && { reason: order.cancelReason }),
      },
    ),
  );
}

// Step 28b: a Delivered's documents: the invoice, and the COD receipt when one was made
function recordDelivered(data: WorkspaceData, invoiceId: string, receiptId: string | null): void {
  record(data, 'invoice.created', 'invoice', invoiceId);
  record(data, 'invoice.posted', 'invoice', invoiceId);
  if (receiptId !== null) record(data, 'receipt.created', 'receipt', receiptId);
}

// What making a shop order's sales order writes in the audit log: the customer and the "Delivery
// charge" service when they were made, the sales order, the credit override, and the link
function recordSalesOrderMade(
  data: WorkspaceData,
  order: { id: string; orderNo: string },
  made: MadeSalesOrder,
): void {
  if (made.customerMade) record(data, 'customer.created', 'customer', made.customerId);
  if (made.deliveryProductId !== null) {
    record(data, 'product.created', 'product', made.deliveryProductId);
  }
  record(data, 'sales_order.created', 'sales_order', made.salesOrder.id);
  record(data, 'sales_order.confirmed', 'sales_order', made.salesOrder.id);
  if (made.overridden) {
    record(
      data,
      'credit_limit.overridden',
      'sales_order',
      made.salesOrder.id,
      diff({}, made.overridden),
    );
  }
  record(
    data,
    'storefront_order.sales_order_made',
    'storefront_order',
    order.id,
    diff({}, { order: order.orderNo }),
  );
}

// Step 28a: a parcel booked at Packed or with Book courier (the API's startShipment audit row).
// The tracking code only for a parcel booked by hand: an API parcel has none yet
function recordShipmentBooked(
  data: WorkspaceData,
  order: { id: string; orderNo: string },
  courier: string,
  trackingCode: string | null,
): void {
  record(
    data,
    'storefront_order.shipment_booked',
    'storefront_order',
    order.id,
    diff({}, { order: order.orderNo, courier, ...(trackingCode === null ? {} : { trackingCode }) }),
  );
}

// audit-এর "আগের মান" — ফর্মের ঘরগুলো
function editable(settings: Settings) {
  return {
    allowNegativeStock: settings.allowNegativeStock,
    overReceiptPercent: settings.overReceiptPercent,
    minMarginPercent: settings.minMarginPercent,
    pricesIncludeVat: settings.pricesIncludeVat,
    companyName: settings.companyName,
    legalName: settings.legalName,
    bin: settings.bin,
    phone: settings.phone,
    email: settings.email,
    address: settings.address,
    baseCurrency: settings.baseCurrency,
    fiscalYearStartMonth: settings.fiscalYearStartMonth,
    timezone: settings.timezone,
  };
}

function session(): AuthSession {
  return {
    accessToken: `mock-${crypto.randomUUID()}`,
    accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  };
}

// The API's sibling rule: two "Knit" in one place would be two answers to "which one?"
function assertCategoryPlace(
  categories: readonly ProductCategory[],
  parentId: string | null,
  name: string,
  except?: string,
): void {
  if (parentId !== null && !categories.some((category) => category.id === parentId)) {
    throw new MockProblem(409, 'category_parent_invalid', {
      parentId: ['category_parent_invalid'],
    });
  }
  const taken = categories.some(
    (category) =>
      category.id !== except &&
      category.parentId === parentId &&
      category.name.toLowerCase() === name.toLowerCase(),
  );
  if (taken) throw new MockProblem(409, 'category_name_taken', { name: ['category_name_taken'] });
}

// Only an asset account holds money (step 15c, the API's assertMoneyType)
function assertMoneyType(holdsMoney: boolean, type: Account['type']): void {
  if (holdsMoney && type !== 'asset') {
    throw new MockProblem(409, 'account_money_type', { holdsMoney: ['account_money_type'] });
  }
}

// Confirming an order checks the credit limit (step 15c). The audit rows are the API's: confirmed,
// then the override when there was one, with the limit and what the customer owes now.
function confirmAndRecord(
  data: WorkspaceData,
  order: MockOrder,
  overrideCreditLimit: boolean,
  overrideBelowCost: boolean,
) {
  // Cost floor first, like the API: every line of the order
  const belowCost = checkCostFloor(
    data,
    order.lines.map((line, index) => ({ ...line, index })),
    overrideBelowCost,
  );
  const overridden = confirmWithCredit(data, order, overrideCreditLimit);
  record(data, 'sales_order.confirmed', 'sales_order', order.id);
  if (belowCost !== null) {
    record(data, 'cost_floor.overridden', 'sales_order', order.id, diff({}, { belowCost }));
  }
  if (overridden) {
    record(data, 'credit_limit.overridden', 'sales_order', order.id, diff({}, overridden));
  }
}

// Posting an invoice, with the audit rows the API writes: the challan it made for its own goods
// (created and posted), the credit override, then the invoice posted
function postAndRecord(
  data: WorkspaceData,
  draft: MockInvoice,
  overrideCreditLimit: boolean,
  overrideBelowCost: boolean,
) {
  // Cost floor: the lines of its own only. The API also checks a challan line with no order;
  // the mock's challans all come from orders, which were checked when they were confirmed.
  const belowCost = checkCostFloor(
    data,
    draft.lines.flatMap((line, index) =>
      line.orderLineId === null && line.deliveryLineId === null ? [{ ...line, index }] : [],
    ),
    overrideBelowCost,
  );
  const { challan, overridden } = postInvoice(data, draft, overrideCreditLimit);
  if (belowCost !== null) {
    record(data, 'cost_floor.overridden', 'invoice', draft.id, diff({}, { belowCost }));
  }
  if (challan) {
    record(data, 'delivery.created', 'delivery', challan.id);
    record(data, 'delivery.posted', 'delivery', challan.id);
  }
  if (overridden) {
    record(data, 'credit_limit.overridden', 'invoice', draft.id, diff({}, overridden));
  }
  record(data, 'invoice.posted', 'invoice', draft.id);
}

// Posting a return or a credit note, with the API's audit row (step 15d). A credit note's row says
// what its posting applied to its own invoice.
function postReturnAndRecord(data: WorkspaceData, draft: MockSalesReturn) {
  postReturn(data, draft);
  record(data, 'sales_return.posted', 'sales_return', draft.id, {
    number: { from: null, to: draft.number },
  });
}

function postCreditNoteAndRecord(data: WorkspaceData, draft: MockCreditNote) {
  const applied = postCreditNote(data, draft);
  record(data, 'credit_note.posted', 'credit_note', draft.id, {
    number: { from: null, to: draft.number },
    applied: { from: null, to: applied },
  });
}

// The sales returns account chosen in Settings → Sales (step 15d) can be neither archived nor
// deleted, like the API's account_used_by_sales
function assertNotSalesAccount(data: WorkspaceData, id: string): void {
  if (data.salesAccounts.returns === id) throw new MockProblem(409, 'account_used_by_sales');
}

// Step 17c: the same for the two accounts of Settings → Purchase accounts (account_used_by_purchase)
function assertNotPurchaseAccount(data: WorkspaceData, id: string): void {
  const { priceDifference, services } = data.purchaseAccounts;
  if (priceDifference === id || services === id) {
    throw new MockProblem(409, 'account_used_by_purchase');
  }
}

// Step 17c: a bill line, an expense or a payment that names it keeps it, drafts too (the API's
// foreign keys, mapped to account_in_use). Step 17d: a supplier refund too
// (supplier_refunds_account_fk).
function usedByPurchase(data: WorkspaceData, id: string): boolean {
  const { bills, payments, refunds } = data.purchase;
  return (
    bills.some(
      (bill) =>
        bill.lines.some((line) => line.accountId === id) ||
        bill.expenses.some((expense) => expense.accountId === id),
    ) ||
    payments.some((payment) => payment.accountId === id) ||
    refunds.some((refund) => refund.accountId === id)
  );
}

// A bill's posting, with its audit rows: the goods receipt it made for its own goods (if any), and
// the bill posted. The API writes both inside the posting.
function recordBillPosted(data: WorkspaceData, bill: MockBill): void {
  const receipt = data.purchase.receipts.find((item) => item.billId === bill.id);
  if (receipt) {
    record(
      data,
      'goods_receipt.posted',
      'goods_receipt',
      receipt.id,
      diff({}, { number: receipt.number, bill: bill.number, entry: receipt.entry?.number ?? null }),
    );
  }
  record(
    data,
    'bill.posted',
    'bill',
    bill.id,
    diff({}, { number: bill.number, entry: bill.entry?.number ?? null }),
  );
}

function recordPaymentPosted(data: WorkspaceData, payment: MockSupplierPayment): void {
  record(
    data,
    'supplier_payment.posted',
    'supplier_payment',
    payment.id,
    diff({}, { number: payment.number, entry: payment.entry?.number ?? null }),
  );
}

// "Post" or "Submit": the engine's round (approved at once for the mock's Owner), then the posting
function submitBillAndRecord(data: WorkspaceData, bill: MockBill): void {
  const steps = submitBill(data, bill);
  record(
    data,
    'approval.submitted',
    'bill',
    bill.id,
    diff({}, { amount: bill.total, steps, status: bill.status }),
  );
  recordBillPosted(data, bill);
}

function submitPaymentAndRecord(data: WorkspaceData, payment: MockSupplierPayment): void {
  const steps = submitPayment(data, payment);
  record(
    data,
    'approval.submitted',
    'supplier_payment',
    payment.id,
    diff({}, { amount: payment.amount, steps, status: payment.status }),
  );
  recordPaymentPosted(data, payment);
}

// What the approvals engine runs when a bill's or a payment's last approval is given (decision 7),
// like the API's services register in their constructors. The approve handler runs decide() in a
// transaction(), so a refused posting leaves the round waiting.
onApproved('bill', (data, id) => {
  const bill = findBill(data, id);
  postBill(data, bill);
  recordBillPosted(data, bill);
});
onApproved('supplier_payment', (data, id) => {
  const payment = findPayment(data, id);
  postPayment(data, payment);
  recordPaymentPosted(data, payment);
});

// Posting a purchase return or a debit note, with the API's audit row (step 17d). A debit note's
// row says what its posting applied to its own bill.
function postPurchaseReturnAndRecord(data: WorkspaceData, draft: MockPurchaseReturn) {
  postPurchaseReturn(data, draft);
  record(
    data,
    'purchase_return.posted',
    'purchase_return',
    draft.id,
    diff({}, { number: draft.number, entry: draft.entry?.number ?? null }),
  );
}

function postDebitNoteAndRecord(data: WorkspaceData, draft: MockDebitNote) {
  const applied = postDebitNote(data, draft);
  record(
    data,
    'debit_note.posted',
    'debit_note',
    draft.id,
    diff({}, { number: draft.number, entry: draft.entry?.number ?? null, applied }),
  );
}

// What the audit log shows of a bill and a payment: the header and the size, not every line
function billSnapshot(bill: MockBill) {
  return {
    number: bill.number,
    date: bill.date,
    dueDate: bill.dueDate,
    supplier: bill.supplier.code,
    supplierBillNumber: bill.supplierBillNumber,
    mushakNumber: bill.mushakNumber,
    total: bill.total,
    lines: bill.lines.length,
    expenses: bill.expenses.length,
  };
}

function paymentSnapshot(payment: MockSupplierPayment) {
  return {
    number: payment.number,
    date: payment.date,
    supplier: payment.supplier.code,
    amount: payment.amount,
    method: payment.method,
    reference: payment.reference,
    bills: payment.allocations.length,
  };
}

// UI-র প্রতিটা পথ দেখার জন্য: লগইনে পাসওয়ার্ড "wrong-password" → invalid_credentials,
// "unverified-password" → email_not_verified, সাইনআপে ঠিকানা "rahman-garments" → slug_taken.
// Step 31a: "turned-off-password" → account_disabled (a super admin turned the account off).
// The email check: the mock sends no email, so any token opens /verify-email#<token> (the e2e test
// and a developer use /verify-email#mock), and "not-a-real-token" shows the "no longer works" page
// Step 30: the reset links used in this page load (the mock's state lives in memory)
const usedResetTokens = new Set<string>();

export const handlers = [
  // Step 18a: an offline browser (Playwright's context.setOffline, DevTools' "Offline") gets what a
  // dead network gives, a failed fetch. MSW runs these handlers inside the page, so without this
  // the mock would answer every request with the network off. undefined = on to the next handler.
  http.all(`${API_URL}/*`, () => (navigator.onLine ? undefined : HttpResponse.error())),

  mock(routes.health.check, () => reply(routes.health.check, { status: 'ok' })),

  mock(routes.auth.refresh, () =>
    signedIn ? reply(routes.auth.refresh, session()) : problem(401, 'session_ended'),
  ),

  mock(routes.auth.me, () => reply(routes.auth.me, me())),

  mock(routes.me.updatePreferences, async ({ request }) => {
    const body = await readBody(routes.me.updatePreferences.body, request);
    preferences = {
      language: body.language ?? preferences.language,
      theme: body.theme ?? preferences.theme,
    };
    return reply(routes.me.updatePreferences, preferences);
  }),

  mock(routes.auth.login, async ({ request }) => {
    const body = await readBody(routes.auth.login.body, request);
    await delay();
    if (body.password === 'wrong-password') return problem(401, 'invalid_credentials');
    if (body.password === 'unverified-password') return problem(403, 'email_not_verified');
    if (body.password === 'turned-off-password') return problem(403, 'account_disabled');
    signedIn = true;
    sessionId = crypto.randomUUID();
    return reply(routes.auth.login, session());
  }),

  mock(routes.auth.signUp, async ({ request }) => {
    const body = await readBody(routes.auth.signUp.body, request);
    await delay();
    if (body.workspaceSlug === WORKSPACES[0].slug) {
      return problem(409, 'slug_taken', { workspaceSlug: ['slug_taken'] });
    }
    // No session yet, like the real API. The new workspace waits in sessionStorage: the email's
    // link is a new page load (a click in a mail program), which starts the mock afresh
    sessionStorage.setItem(MOCK_SIGN_UP_KEY, body.companyName);
    signedIn = false;
    return reply(routes.auth.signUp, { status: 'verify_email', email: body.email });
  }),

  mock(routes.auth.verifyEmail, async ({ request }) => {
    const { token } = await readBody(routes.auth.verifyEmail.body, request);
    await delay();
    if (token === 'not-a-real-token') return problem(400, 'verification_link_invalid');
    // A new workspace: setup 'pending', so the app goes on to the onboarding wizard
    const companyName = sessionStorage.getItem(MOCK_SIGN_UP_KEY);
    if (companyName !== null) {
      sessionStorage.removeItem(MOCK_SIGN_UP_KEY);
      workspace = WORKSPACES[0];
      startFresh(workspace, companyName);
    }
    signedIn = true;
    sessionId = crypto.randomUUID();
    return reply(routes.auth.verifyEmail, session());
  }),

  mock(routes.auth.resendVerification, async () => {
    await delay();
    return reply(routes.auth.resendVerification, undefined);
  }),

  // Step 30. The mock sends no email: /reset-password#<any token> opens the form (the e2e test and a
  // developer use /reset-password#mock), "not-a-real-token" shows "This link no longer works", and
  // "offline-check" answers like a dead network, for Retry. A token works once, like the real one
  mock(routes.auth.forgotPassword, async () => {
    await delay();
    return reply(routes.auth.forgotPassword, undefined);
  }),

  mock(routes.auth.checkPasswordReset, async ({ request }) => {
    const { token } = await readBody(routes.auth.checkPasswordReset.body, request);
    await delay();
    if (token === 'offline-check') return HttpResponse.error();
    if (token === 'not-a-real-token' || usedResetTokens.has(token)) {
      return problem(400, 'password_reset_link_invalid');
    }
    return reply(routes.auth.checkPasswordReset, undefined);
  }),

  mock(routes.auth.resetPassword, async ({ request }) => {
    const { token } = await readBody(routes.auth.resetPassword.body, request);
    await delay();
    if (token === 'not-a-real-token' || usedResetTokens.has(token)) {
      return problem(400, 'password_reset_link_invalid');
    }
    usedResetTokens.add(token);
    // Every sign-in of the person ends (decision H2): the next refresh is refused
    signedIn = false;
    return reply(routes.auth.resetPassword, undefined);
  }),

  mock(routes.auth.switchTenant, async ({ request }) => {
    const { tenantId } = await readBody(routes.auth.switchTenant.body, request);
    const target = WORKSPACES.find((candidate) => candidate.tenantId === tenantId);
    if (!target) return problem(403, 'switch_denied');
    workspace = target;
    return reply(routes.auth.switchTenant, session());
  }),

  mock(routes.auth.logout, () => {
    signedIn = false;
    return reply(routes.auth.logout, undefined);
  }),

  mock(routes.members.list, async ({ request }) => {
    const query = readQuery(routes.members.list.query, request);
    // আসল API keyset ব্যবহার করে; mock-এ cursor শুধু একটা offset — ক্লায়েন্টের কাছে দুটোই অস্বচ্ছ
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const sorted = current().people.members.toSorted((a, b) =>
      a.fullName.localeCompare(b.fullName),
    );
    if (query.sort === '-name') sorted.reverse();
    const items = sorted.slice(start, start + query.limit);
    const end = start + items.length;
    // পাতার মাঝে একটু দেরি — "Loading more…" চোখে দেখা যায়
    await delay(400);
    return reply(routes.members.list, {
      items,
      nextCursor: end < sorted.length ? String(end) : null,
    });
  }),

  mock(
    routes.members.updateRoles,
    guarded(async ({ request, params }) => {
      const { id } = routes.members.updateRoles.params.parse(params);
      const { roleIds, version } = await readBody(routes.members.updateRoles.body, request);
      const data = current();
      const member = findMember(data.people, id);
      checkVersion(member.version, version);
      assertCanChange(data.people, member, roleIds);
      const before = member.roles.map((role) => role.name).join(', ') || null;
      member.roles = roleIds
        .map((roleId) => findRole(data.people, roleId))
        .map((role) => ({ id: role.id, name: role.name }))
        .toSorted((a, b) => a.name.localeCompare(b.name));
      member.version += 1;
      const after = member.roles.map((role) => role.name).join(', ') || null;
      record(data, 'member.roles_changed', 'member', id, { roles: { from: before, to: after } });
      await delay();
      return reply(routes.members.updateRoles, member);
    }),
  ),

  mock(
    routes.members.remove,
    guarded(({ request, params }) => {
      const { id } = routes.members.remove.params.parse(params);
      const { version } = readQuery(routes.members.remove.query, request);
      const data = current();
      const member = findMember(data.people, id);
      checkVersion(member.version, version);
      assertCanChange(data.people, member, []);
      data.people.members = data.people.members.filter((other) => other.membershipId !== id);
      record(data, 'member.removed', 'member', id, { email: { from: member.email, to: null } });
      return reply(routes.members.remove, undefined);
    }),
  ),

  mock(routes.roles.list, () => reply(routes.roles.list, { items: roleList(current().people) })),

  mock(
    routes.roles.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.roles.create.body, request);
      const data = current();
      assertRoleNameFree(data.people, body.name);
      const created = {
        id: crypto.randomUUID(),
        ...body,
        kind: 'custom' as const,
        permissions: [],
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.people.roles.push(created);
      record(data, 'role.created', 'role', created.id, diff({}, body));
      await delay();
      return reply(routes.roles.create, toRole(data.people, created));
    }),
  ),

  mock(
    routes.roles.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.roles.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.roles.update.body, request);
      const data = current();
      const target = findRole(data.people, id);
      if (target.kind === 'owner') throw new MockProblem(409, 'owner_role_locked');
      checkVersion(target.version, version);
      assertRoleNameFree(data.people, fields.name, id);
      const before = { name: target.name, description: target.description };
      Object.assign(target, fields, { version: version + 1 });
      // সদস্যের তালিকায় রোলের নামও নতুন
      for (const member of data.people.members) {
        for (const held of member.roles) if (held.id === id) held.name = fields.name;
      }
      record(data, 'role.updated', 'role', id, diff(before, fields));
      return reply(routes.roles.update, toRole(data.people, target));
    }),
  ),

  mock(
    routes.roles.remove,
    guarded(({ request, params }) => {
      const { id } = routes.roles.remove.params.parse(params);
      const { version } = readQuery(routes.roles.remove.query, request);
      const data = current();
      const target = findRole(data.people, id);
      if (target.kind === 'owner') throw new MockProblem(409, 'owner_role_locked');
      checkVersion(target.version, version);
      const inUse =
        data.people.members.some((member) => member.roles.some((held) => held.id === id)) ||
        data.people.invitations.some(
          (invitation) => isOpen(invitation) && invitation.roles.some((held) => held.id === id),
        );
      // Step 17a: an approval level names it, or a waiting round still needs it
      if (inUse || approvalsNeedRole(data, id)) throw new MockProblem(409, 'role_in_use');
      forgetRole(data, id);
      data.people.roles = data.people.roles.filter((other) => other.id !== id);
      record(data, 'role.deleted', 'role', id, { name: { from: target.name, to: null } });
      return reply(routes.roles.remove, undefined);
    }),
  ),

  mock(
    routes.roles.updateMatrix,
    guarded(async ({ request }) => {
      const body = await readBody(routes.roles.updateMatrix.body, request);
      const data = current();
      // আসল API-র মতো সব-নয়-কিছুই-না: আগে সব যাচাই, তারপর লেখা
      const targets = body.roles.map((change) => {
        const target = findRole(data.people, change.id);
        if (target.kind === 'owner') throw new MockProblem(409, 'owner_role_locked');
        checkVersion(target.version, change.version);
        return { target, change };
      });
      for (const { target, change } of targets) {
        const changes = diff(
          Object.fromEntries(target.permissions.map((key) => [key, true])),
          Object.fromEntries(change.permissions.map((key) => [key, true])),
        );
        for (const key of target.permissions) {
          if (!change.permissions.includes(key)) changes[key] = { from: true, to: false };
        }
        target.permissions = change.permissions;
        target.version += 1;
        record(data, 'role.permissions_changed', 'role', target.id, changes);
      }
      await delay();
      return reply(routes.roles.updateMatrix, { items: roleList(data.people) });
    }),
  ),

  mock(routes.invitations.list, () =>
    reply(routes.invitations.list, {
      items: current().people.invitations.filter(isOpen).map(toInvitation),
    }),
  ),

  mock(
    routes.invitations.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.invitations.create.body, request);
      const data = current();
      if (data.people.members.some((member) => member.email === body.email)) {
        throw new MockProblem(409, 'already_member', { email: ['already_member'] });
      }
      if (data.people.invitations.some((other) => isOpen(other) && other.email === body.email)) {
        throw new MockProblem(409, 'already_invited', { email: ['already_invited'] });
      }
      const invitation = {
        id: crypto.randomUUID(),
        email: body.email,
        roles: body.roleIds.map((roleId) => {
          const held = findRole(data.people, roleId);
          return { id: held.id, name: held.name };
        }),
        invitedBy: { id: OWNER.id, fullName: OWNER.fullName },
        sendsAt: Date.now() + MOCK_SEND_DELAY_MS,
        expiresAt: expiry(),
        createdAt: new Date().toISOString(),
        version: 1,
        token: newToken(),
        acceptedAt: null,
        revokedAt: null,
      };
      data.people.invitations.unshift(invitation);
      record(data, 'member.invited', 'invitation', invitation.id, {
        email: { from: null, to: invitation.email },
      });
      // ইমেইলের বদলে console — `pnpm dev:mock`-এ লিংকটা খুলে join পেজ দেখা যায়
      console.info(`[mock] invitation link: ${window.location.origin}/invite#${invitation.token}`);
      await delay();
      return reply(routes.invitations.create, toInvitation(invitation));
    }),
  ),

  mock(
    routes.invitations.resend,
    guarded(async ({ request, params }) => {
      const { id } = routes.invitations.resend.params.parse(params);
      const { version } = await readBody(routes.invitations.resend.body, request);
      const invitation = current().people.invitations.find(
        (candidate) => candidate.id === id && isOpen(candidate),
      );
      if (!invitation) throw new MockProblem(404, 'not_found');
      checkVersion(invitation.version, version);
      Object.assign(invitation, {
        token: newToken(),
        expiresAt: expiry(),
        sendsAt: Date.now() + MOCK_SEND_DELAY_MS,
        version: version + 1,
      });
      console.info(`[mock] invitation link: ${window.location.origin}/invite#${invitation.token}`);
      return reply(routes.invitations.resend, toInvitation(invitation));
    }),
  ),

  mock(
    routes.invitations.revoke,
    guarded(({ request, params }) => {
      const { id } = routes.invitations.revoke.params.parse(params);
      const { version } = readQuery(routes.invitations.revoke.query, request);
      const invitation = current().people.invitations.find(
        (candidate) => candidate.id === id && isOpen(candidate),
      );
      if (!invitation) throw new MockProblem(404, 'not_found');
      checkVersion(invitation.version, version);
      Object.assign(invitation, { revokedAt: new Date().toISOString(), version: version + 1 });
      return reply(routes.invitations.revoke, undefined);
    }),
  ),

  mock(
    routes.invitations.lookup,
    guarded(async ({ request }) => {
      const { token } = await readBody(routes.invitations.lookup.body, request);
      const invitation = current().people.invitations.find(
        (candidate) => candidate.token === token && isOpen(candidate),
      );
      const preview = invitation
        ? {
            workspace: { name: workspace.name, slug: workspace.slug },
            email: invitation.email,
            invitedBy: invitation.invitedBy?.fullName ?? null,
            accountExists: false,
            expiresAt: invitation.expiresAt,
          }
        : demoPreview(token, workspace);
      if (!preview) throw new MockProblem(404, 'invitation_invalid');
      await delay();
      return reply(routes.invitations.lookup, preview);
    }),
  ),

  mock(
    routes.invitations.accept,
    guarded(async ({ request }) => {
      const body = await readBody(routes.invitations.accept.body, request);
      const invitation = current().people.invitations.find(
        (candidate) => candidate.token === body.token && isOpen(candidate),
      );
      if (!invitation && !demoPreview(body.token, workspace)) {
        throw new MockProblem(404, 'invitation_invalid');
      }
      if (body.account === 'existing' && body.password === 'wrong-password') {
        throw new MockProblem(401, 'invalid_credentials');
      }
      if (invitation) invitation.acceptedAt = new Date().toISOString();
      await delay();
      // mock-এ "আমি" সবসময় OWNER — গ্রহণের পরে একই ড্যাশবোর্ড, শুধু পথটা দেখার জন্য
      signedIn = true;
      return reply(routes.invitations.accept, session());
    }),
  ),

  mock(routes.settings.get, () => reply(routes.settings.get, current().settings)),

  mock(
    routes.settings.update,
    guarded(async ({ request }) => {
      const { version, ...fields } = await readBody(routes.settings.update.body, request);
      const data = current();
      checkVersion(data.settings.version, version);
      if (
        fields.baseCurrency !== data.settings.baseCurrency &&
        data.journal.entries.some((entry) => entry.status === 'posted')
      ) {
        throw new MockProblem(409, 'base_currency_locked', {
          baseCurrency: ['base_currency_locked'],
        });
      }
      const before = editable(data.settings);
      // Step 17b: the form's "3" is stored as NUMERIC(5,2), "3.00" (it has at most 2 decimals, so
      // cutting the 4 that addQuantity() gives is exact); an unchanged percent is not logged
      const overReceiptPercent = addQuantity(fields.overReceiptPercent, '0').slice(0, -2);
      const unchanged = compareQuantity(overReceiptPercent, before.overReceiptPercent) === 0;
      // Cost floor: the same NUMERIC(5,2) form; missing = unchanged, like the API
      const { minMarginPercent: margin, ...rest } = fields;
      const minMarginPercent =
        margin === undefined ? before.minMarginPercent : addQuantity(margin, '0').slice(0, -2);
      data.settings = {
        ...data.settings,
        ...rest,
        overReceiptPercent,
        minMarginPercent,
        version: version + 1,
      };
      record(
        data,
        'settings.updated',
        'workspace',
        workspace.tenantId,
        diff(before, {
          ...rest,
          overReceiptPercent: unchanged ? before.overReceiptPercent : fields.overReceiptPercent,
          minMarginPercent:
            compareQuantity(minMarginPercent, before.minMarginPercent) === 0
              ? before.minMarginPercent
              : minMarginPercent,
        }),
      );
      await delay();
      return reply(routes.settings.update, data.settings);
    }),
  ),

  mock(
    routes.settings.setLogo,
    guarded(async ({ request }) => {
      const { attachmentId } = await readBody(routes.settings.setLogo.body, request);
      const data = current();
      const file = attachmentId === null ? undefined : uploads.get(attachmentId);
      if (attachmentId !== null && !file?.url) throw new MockProblem(409, 'attachment_not_ready');
      data.settings = {
        ...data.settings,
        logo: attachmentId !== null && file?.url ? { attachmentId, url: file.url } : null,
      };
      record(data, 'settings.logo_changed', 'workspace', workspace.tenantId);
      return reply(routes.settings.setLogo, data.settings);
    }),
  ),

  mock(routes.branches.list, ({ request }) => {
    const { status } = readQuery(routes.branches.list.query, request);
    const items = current()
      .branches.filter((branch) => (status === 'active') === (branch.archivedAt === null))
      .toSorted((a, b) => a.code.localeCompare(b.code));
    return reply(routes.branches.list, { items });
  }),

  mock(
    routes.branches.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.branches.create.body, request);
      const data = current();
      assertCodeFree(data, body.code);
      const created = {
        id: crypto.randomUUID(),
        ...body,
        archivedAt: null,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.branches.push(created);
      record(data, 'branch.created', 'branch', created.id, diff({}, body));
      await delay();
      return reply(routes.branches.create, created);
    }),
  ),

  mock(
    routes.branches.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.branches.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.branches.update.body, request);
      const data = current();
      const target = findBranch(data, id);
      checkVersion(target.version, version);
      assertCodeFree(data, fields.code, id);
      const before = {
        code: target.code,
        name: target.name,
        phone: target.phone,
        address: target.address,
      };
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'branch.updated', 'branch', id, diff(before, fields));
      await delay();
      return reply(routes.branches.update, target);
    }),
  ),

  mock(
    routes.branches.archive,
    guarded(async ({ request, params }) => {
      const { id } = routes.branches.archive.params.parse(params);
      const { version } = await readBody(routes.branches.archive.body, request);
      const data = current();
      const target = findBranch(data, id);
      checkVersion(target.version, version);
      const othersActive = data.branches.some((b) => b.id !== id && b.archivedAt === null);
      if (!othersActive) throw new MockProblem(409, 'branch_last_active');
      // Step 18c (decision 20): after the last-branch rule, like the API
      assertNoActiveDevices(data, id);
      Object.assign(target, { archivedAt: new Date().toISOString(), version: version + 1 });
      record(data, 'branch.archived', 'branch', id);
      return reply(routes.branches.archive, target);
    }),
  ),

  mock(
    routes.branches.restore,
    guarded(async ({ request, params }) => {
      const { id } = routes.branches.restore.params.parse(params);
      const { version } = await readBody(routes.branches.restore.body, request);
      const data = current();
      const target = findBranch(data, id);
      checkVersion(target.version, version);
      Object.assign(target, { archivedAt: null, version: version + 1 });
      record(data, 'branch.restored', 'branch', id);
      return reply(routes.branches.restore, target);
    }),
  ),

  mock(routes.accounts.list, () =>
    reply(routes.accounts.list, {
      items: current().accounts.toSorted((a, b) => a.code.localeCompare(b.code)),
    }),
  ),

  mock(
    routes.accounts.get,
    guarded(({ params }) => {
      const { id } = routes.accounts.get.params.parse(params);
      return reply(routes.accounts.get, findAccount(current().accounts, id));
    }),
  ),

  mock(
    routes.accounts.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.accounts.create.body, request);
      const data = current();
      const parent = parentFor(data.accounts, body.parentId);
      assertAccountCodeFree(data.accounts, body.code);
      // A new account takes its parent's type
      assertMoneyType(body.holdsMoney, parent.type);
      const created = {
        ...body,
        id: crypto.randomUUID(),
        type: parent.type,
        purpose: null,
        archivedAt: null,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.accounts.push(created);
      record(
        data,
        'account.created',
        'account',
        created.id,
        diff(
          {},
          {
            code: body.code,
            name: body.name,
            description: body.description,
            parent: parent.code,
            holdsMoney: body.holdsMoney,
          },
        ),
      );
      await delay();
      return reply(routes.accounts.create, created);
    }),
  ),

  mock(
    routes.accounts.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.accounts.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.accounts.update.body, request);
      const data = current();
      const target = findAccount(data.accounts, id);
      checkVersion(target.version, version);
      if (fields.parentId !== target.parentId) {
        if (fields.parentId === null) throw new MockProblem(409, 'account_parent_invalid');
        parentFor(data.accounts, fields.parentId, target);
      }
      assertAccountCodeFree(data.accounts, fields.code, id);
      assertMoneyType(fields.holdsMoney, target.type);
      const snapshot = (account: Account) => ({
        code: account.code,
        name: account.name,
        description: account.description,
        parent: codeOf(data.accounts, account.parentId),
        holdsMoney: account.holdsMoney,
      });
      const before = snapshot(target);
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'account.updated', 'account', id, diff(before, snapshot(target)));
      await delay();
      return reply(routes.accounts.update, target);
    }),
  ),

  mock(
    routes.accounts.archive,
    guarded(async ({ request, params }) => {
      const { id } = routes.accounts.archive.params.parse(params);
      const { version } = await readBody(routes.accounts.archive.body, request);
      const data = current();
      const target = findAccount(data.accounts, id);
      checkVersion(target.version, version);
      assertNotLocked(target);
      // Chosen in Settings → Inventory (step 14), like the API
      if (Object.values(current().stockAccounts).includes(target.id)) {
        throw new MockProblem(409, 'account_used_by_stock');
      }
      assertNotSalesAccount(data, target.id);
      assertNotPurchaseAccount(data, target.id);
      if (data.accounts.some((child) => child.parentId === id && child.archivedAt === null)) {
        throw new MockProblem(409, 'account_has_active_children');
      }
      Object.assign(target, { archivedAt: new Date().toISOString(), version: version + 1 });
      record(data, 'account.archived', 'account', id);
      return reply(routes.accounts.archive, target);
    }),
  ),

  mock(
    routes.accounts.restore,
    guarded(async ({ request, params }) => {
      const { id } = routes.accounts.restore.params.parse(params);
      const { version } = await readBody(routes.accounts.restore.body, request);
      const data = current();
      const target = findAccount(data.accounts, id);
      checkVersion(target.version, version);
      const parent = data.accounts.find((account) => account.id === target.parentId);
      if (parent && parent.archivedAt !== null) {
        throw new MockProblem(409, 'account_parent_archived');
      }
      Object.assign(target, { archivedAt: null, version: version + 1 });
      record(data, 'account.restored', 'account', id);
      return reply(routes.accounts.restore, target);
    }),
  ),

  mock(
    routes.accounts.remove,
    guarded(({ request, params }) => {
      const { id } = routes.accounts.remove.params.parse(params);
      const { version } = readQuery(routes.accounts.remove.query, request);
      const data = current();
      const target = findAccount(data.accounts, id);
      checkVersion(target.version, version);
      assertNotLocked(target);
      // Chosen in Settings → Inventory (step 14), like the API
      if (Object.values(current().stockAccounts).includes(target.id)) {
        throw new MockProblem(409, 'account_used_by_stock');
      }
      assertNotSalesAccount(data, target.id);
      assertNotPurchaseAccount(data, target.id);
      if (data.accounts.some((child) => child.parentId === id)) {
        throw new MockProblem(409, 'account_has_children');
      }
      if (
        data.journal.entries.some((entry) => entry.lines.some((line) => line.accountId === id)) ||
        usedByPurchase(data, id) ||
        // Step 20a: a POS register's account, or one a POS sale was paid into
        usedByPos(data, id)
      ) {
        throw new MockProblem(409, 'account_in_use');
      }
      data.accounts = data.accounts.filter((account) => account.id !== id);
      record(data, 'account.deleted', 'account', id, {
        code: { from: target.code, to: null },
        name: { from: target.name, to: null },
      });
      return reply(routes.accounts.remove, undefined);
    }),
  ),

  mock(routes.journal.list, ({ request }) => {
    const query = readQuery(routes.journal.list.query, request);
    // The mock's cursor is an offset, like its other lists
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const all = sortedEntries(current()).filter(
      (entry) => query.status === undefined || entry.status === query.status,
    );
    const items = all.slice(start, start + query.limit).map(summaryOf);
    const end = start + items.length;
    return reply(routes.journal.list, { items, nextCursor: end < all.length ? String(end) : null });
  }),

  mock(
    routes.journal.get,
    guarded(({ params }) => {
      const { id } = routes.journal.get.params.parse(params);
      return reply(routes.journal.get, findEntry(current(), id));
    }),
  ),

  mock(
    routes.journal.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.journal.create.body, request);
      const data = current();
      // A draft may leave the customer for later; posting needs it (the API's allowMissingParty)
      checkLines(data, body.lines, { allowMissingParty: !body.post });
      const entry = body.post ? postNew(data, body) : writeDraft(data, body);
      record(data, 'journal.created', 'journal_entry', entry.id);
      if (body.post) {
        record(data, 'journal.posted', 'journal_entry', entry.id, {
          number: { from: null, to: entry.number },
        });
      }
      await delay();
      return reply(routes.journal.create, entry);
    }),
  ),

  mock(
    routes.journal.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.journal.update.params.parse(params);
      const { version, post, ...fields } = await readBody(routes.journal.update.body, request);
      const data = current();
      const entry = findEntry(data, id);
      if (entry.status !== 'draft') throw new MockProblem(409, 'journal_not_draft');
      checkVersion(entry.version, version);
      checkLines(data, fields.lines, { allowMissingParty: !post });
      // All or nothing, like the API's transaction: post a copy, keep it only if it posts
      const before = structuredClone(entry);
      replaceDraft(data, entry, fields);
      if (post) {
        try {
          postDraft(data, entry);
        } catch (error) {
          Object.assign(entry, before);
          throw error;
        }
      }
      record(data, 'journal.updated', 'journal_entry', id);
      await delay();
      return reply(routes.journal.update, entry);
    }),
  ),

  mock(
    routes.journal.remove,
    guarded(({ request, params }) => {
      const { id } = routes.journal.remove.params.parse(params);
      const { version } = readQuery(routes.journal.remove.query, request);
      const data = current();
      const entry = findEntry(data, id);
      if (entry.status !== 'draft') throw new MockProblem(409, 'journal_not_draft');
      checkVersion(entry.version, version);
      data.journal.entries = data.journal.entries.filter((item) => item.id !== id);
      record(data, 'journal.deleted', 'journal_entry', id);
      return reply(routes.journal.remove, undefined);
    }),
  ),

  mock(
    routes.journal.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.journal.post.params.parse(params);
      const { version } = await readBody(routes.journal.post.body, request);
      const data = current();
      const entry = findEntry(data, id);
      if (entry.status !== 'draft') throw new MockProblem(409, 'journal_not_draft');
      checkVersion(entry.version, version);
      postDraft(data, entry);
      record(data, 'journal.posted', 'journal_entry', id, {
        number: { from: null, to: entry.number },
      });
      return reply(routes.journal.post, entry);
    }),
  ),

  mock(
    routes.journal.reverse,
    guarded(async ({ request, params }) => {
      const { id } = routes.journal.reverse.params.parse(params);
      const { version, date } = await readBody(routes.journal.reverse.body, request);
      const data = current();
      const entry = findEntry(data, id);
      checkVersion(entry.version, version);
      const reversal = reverseEntry(data, entry, date);
      record(data, 'journal.reversed', 'journal_entry', id, {
        reversal: { from: null, to: reversal.number },
      });
      await delay();
      return reply(routes.journal.reverse, reversal);
    }),
  ),

  mock(
    routes.ledger.get,
    guarded(({ request, params }) => {
      const { id } = routes.ledger.get.params.parse(params);
      const query = readQuery(routes.ledger.get.query, request);
      return reply(routes.ledger.get, ledgerOf(current(), id, query));
    }),
  ),

  mock(routes.openingBalances.get, () => reply(routes.openingBalances.get, openingOf(current()))),

  mock(
    routes.openingBalances.save,
    guarded(async ({ request }) => {
      const body = await readBody(routes.openingBalances.save.body, request);
      const data = current();
      saveOpening(data, body);
      const saved = openingOf(data);
      record(data, 'journal.opening_balances_saved', 'workspace', workspace.tenantId, {
        entry: { from: null, to: saved.entry?.number ?? null },
      });
      await delay();
      return reply(routes.openingBalances.save, saved);
    }),
  ),

  mock(routes.periodLock.get, () => {
    const { journal } = current();
    return reply(routes.periodLock.get, {
      lockDate: journal.lockDate,
      version: journal.lockVersion,
    });
  }),

  mock(
    routes.periodLock.update,
    guarded(async ({ request }) => {
      const { lockDate, version } = await readBody(routes.periodLock.update.body, request);
      const data = current();
      const before = data.journal.lockDate;
      setLockDate(data, lockDate, version);
      record(data, 'books.lock_date_changed', 'workspace', workspace.tenantId, {
        lockDate: { from: before, to: lockDate },
      });
      return reply(routes.periodLock.update, {
        lockDate: data.journal.lockDate,
        version: data.journal.lockVersion,
      });
    }),
  ),

  mock(routes.reports.trialBalance, ({ request }) =>
    reply(
      routes.reports.trialBalance,
      trialBalanceOf(current(), readQuery(routes.reports.trialBalance.query, request)),
    ),
  ),

  mock(routes.reports.profitAndLoss, ({ request }) =>
    reply(
      routes.reports.profitAndLoss,
      profitAndLossOf(current(), readQuery(routes.reports.profitAndLoss.query, request)),
    ),
  ),

  mock(routes.reports.balanceSheet, ({ request }) =>
    reply(
      routes.reports.balanceSheet,
      balanceSheetOf(current(), readQuery(routes.reports.balanceSheet.query, request)),
    ),
  ),

  // Step 21b: withCost from the person signed in, like the API's TradeReportsService: a sort that
  // reads the cost is refused without inventory.stock.value, and every cost is null
  mock(
    routes.tradeReports.sales,
    guarded(({ request }) => {
      const query = readQuery(routes.tradeReports.sales.query, request);
      const withCost = me().permissions.includes('inventory.stock.value');
      if (!withCost && isCostSort(query.sort)) throw new MockProblem(403, 'permission_missing');
      return reply(routes.tradeReports.sales, salesReportOf(current(), query, withCost));
    }),
  ),

  mock(routes.tradeReports.purchases, ({ request }) =>
    reply(
      routes.tradeReports.purchases,
      purchaseReportOf(current(), readQuery(routes.tradeReports.purchases.query, request)),
    ),
  ),

  mock(routes.aging.receivables, ({ request }) =>
    reply(
      routes.aging.receivables,
      arAgingOf(current(), readQuery(routes.aging.receivables.query, request)),
    ),
  ),

  mock(
    routes.aging.receivablesOf,
    guarded(({ params, request }) => {
      const { customerId } = routes.aging.receivablesOf.params.parse(params);
      const { asOf } = readQuery(routes.aging.receivablesOf.query, request);
      return reply(routes.aging.receivablesOf, arAgingPartyOf(current(), customerId, asOf));
    }),
  ),

  mock(routes.aging.payables, ({ request }) =>
    reply(
      routes.aging.payables,
      apAgingOf(current(), readQuery(routes.aging.payables.query, request)),
    ),
  ),

  mock(
    routes.aging.payablesOf,
    guarded(({ params, request }) => {
      const { supplierId } = routes.aging.payablesOf.params.parse(params);
      const { asOf } = readQuery(routes.aging.payablesOf.query, request);
      return reply(routes.aging.payablesOf, apAgingPartyOf(current(), supplierId, asOf));
    }),
  ),

  // Step 21c: VAT belongs to the accounts (decision 11), so the route's permission is enough
  mock(routes.vatReport.summary, ({ request }) =>
    reply(
      routes.vatReport.summary,
      vatReportOf(current(), readQuery(routes.vatReport.summary.query, request)),
    ),
  ),

  mock(routes.vatReport.documents, ({ request }) =>
    reply(
      routes.vatReport.documents,
      vatDocumentsOf(current(), readQuery(routes.vatReport.documents.query, request)),
    ),
  ),

  // Without inventory.stock.value the values are null and a value sort is refused (decision 24),
  // like the sales report's cost
  mock(
    routes.stockMovementReport.report,
    guarded(({ request }) => {
      const query = readQuery(routes.stockMovementReport.report.query, request);
      const withValue = me().permissions.includes('inventory.stock.value');
      if (!withValue && isStockValueSort(query.sort)) {
        throw new MockProblem(403, 'permission_missing');
      }
      return reply(routes.stockMovementReport.report, stockMovementOf(current(), query, withValue));
    }),
  ),

  // The schedules: each one also needs the report's own permission (report-schedule-data.ts)
  mock(routes.reportSchedules.list, () =>
    reply(routes.reportSchedules.list, scheduleListOf(current(), me().permissions)),
  ),

  mock(
    routes.reportSchedules.candidates,
    guarded(({ request }) => {
      const { report } = readQuery(routes.reportSchedules.candidates.query, request);
      return reply(
        routes.reportSchedules.candidates,
        scheduleCandidatesOf(current(), report, me().permissions),
      );
    }),
  ),

  mock(
    routes.reportSchedules.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.reportSchedules.create.body, request);
      return reply(
        routes.reportSchedules.create,
        createSchedule(current(), body, me().permissions),
      );
    }),
  ),

  mock(
    routes.reportSchedules.update,
    guarded(async ({ params, request }) => {
      const { id } = routes.reportSchedules.update.params.parse(params);
      const body = await readBody(routes.reportSchedules.update.body, request);
      return reply(
        routes.reportSchedules.update,
        updateSchedule(current(), id, body, me().permissions),
      );
    }),
  ),

  mock(
    routes.reportSchedules.pause,
    guarded(async ({ params, request }) => {
      const { id } = routes.reportSchedules.pause.params.parse(params);
      const { version } = await readBody(routes.reportSchedules.pause.body, request);
      return reply(
        routes.reportSchedules.pause,
        pauseSchedule(current(), id, version, me().permissions),
      );
    }),
  ),

  mock(
    routes.reportSchedules.resume,
    guarded(async ({ params, request }) => {
      const { id } = routes.reportSchedules.resume.params.parse(params);
      const { version } = await readBody(routes.reportSchedules.resume.body, request);
      return reply(
        routes.reportSchedules.resume,
        resumeSchedule(current(), id, version, me().permissions),
      );
    }),
  ),

  mock(
    routes.reportSchedules.remove,
    guarded(({ params }) => {
      const { id } = routes.reportSchedules.remove.params.parse(params);
      removeSchedule(current(), id, me().permissions);
      return reply(routes.reportSchedules.remove, undefined);
    }),
  ),

  // Step 21a: the cards of the person signed in (me(): the owner, or the role a test left), the
  // others null, like the API's DashboardService
  mock(routes.dashboard.get, ({ request }) =>
    reply(
      routes.dashboard.get,
      dashboardOf(
        current(),
        dashboardCardsFor(me().permissions),
        readQuery(routes.dashboard.get.query, request),
      ),
    ),
  ),

  mock(routes.fiscalYears.list, () => reply(routes.fiscalYears.list, fiscalYearsOf(current()))),

  mock(
    routes.fiscalYears.close,
    guarded(async ({ request }) => {
      const { end } = await readBody(routes.fiscalYears.close.body, request);
      return reply(routes.fiscalYears.close, closeYear(current(), end));
    }),
  ),

  mock(
    routes.fiscalYears.reopen,
    guarded(async ({ request }) => {
      const { end } = await readBody(routes.fiscalYears.reopen.body, request);
      return reply(routes.fiscalYears.reopen, reopenYear(current(), end));
    }),
  ),

  mock(
    routes.reportExports.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.reportExports.create.body, request);
      return reply(routes.reportExports.create, createExport(current(), body));
    }),
  ),

  mock(routes.reportExports.list, () =>
    reply(routes.reportExports.list, {
      items: current().exports.map(toExport),
      nextCursor: null,
    }),
  ),

  mock(
    routes.reportExports.download,
    guarded(({ params }) => {
      const { id } = routes.reportExports.download.params.parse(params);
      const item = current().exports.find((candidate) => candidate.id === id);
      if (!item) throw new MockProblem(404, 'not_found');
      if (item.status !== 'ready') throw new MockProblem(409, 'export_not_ready');
      return reply(routes.reportExports.download, {
        url: exportUrl(item),
        expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      });
    }),
  ),

  mock(routes.numberSeries.list, () =>
    reply(routes.numberSeries.list, { items: seriesList(current()) }),
  ),

  mock(
    routes.numberSeries.update,
    guarded(async ({ request, params }) => {
      const { documentType } = routes.numberSeries.update.params.parse(params);
      const { version, ...format } = await readBody(routes.numberSeries.update.body, request);
      const data = current();
      checkVersion(data.series.get(documentType)?.version ?? 0, version);
      data.series.set(documentType, { ...format, version: version + 1 });
      record(data, 'number_series.updated', 'number_series', crypto.randomUUID(), {});
      const saved = seriesList(data).find((series) => series.documentType === documentType);
      if (!saved) throw new MockProblem(404, 'not_found');
      return reply(routes.numberSeries.update, saved);
    }),
  ),

  mock(routes.audit.list, ({ request }) => {
    const query = readQuery(routes.audit.list.query, request);
    // mock-এ cursor শুধু offset (members-এর মতো) — ক্লায়েন্টের কাছে অস্বচ্ছ string
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const all = current().audit.filter(
      (entry) => query.entityType === undefined || entry.entityType === query.entityType,
    );
    const items = all.slice(start, start + query.limit);
    const end = start + items.length;
    return reply(routes.audit.list, { items, nextCursor: end < all.length ? String(end) : null });
  }),

  mock(routes.setup.get, () => reply(routes.setup.get, current().setup)),

  mock(
    routes.setup.start,
    guarded(async ({ request }) => {
      const { industry } = await readBody(routes.setup.start.body, request);
      await delay();
      return reply(routes.setup.start, startSetup(current(), industry));
    }),
  ),

  mock(
    routes.setup.retry,
    guarded(() => {
      const data = current();
      if (data.setup.status !== 'failed') throw new MockProblem(409, 'setup_not_failed');
      return reply(routes.setup.retry, data.setup);
    }),
  ),

  mock(routes.notifications.list, ({ request }) => {
    const query = readQuery(routes.notifications.list.query, request);
    // mock-এ cursor শুধু offset (members-এর মতো)
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const all = current().notifications;
    const items = all.slice(start, start + query.limit);
    const end = start + items.length;
    return reply(routes.notifications.list, {
      items,
      nextCursor: end < all.length ? String(end) : null,
    });
  }),

  mock(routes.notifications.unreadCount, () =>
    reply(routes.notifications.unreadCount, {
      count: current().notifications.filter((item) => item.readAt === null).length,
    }),
  ),

  mock(
    routes.notifications.markRead,
    guarded(({ params }) => {
      const { id } = routes.notifications.markRead.params.parse(params);
      const found = current().notifications.find((item) => item.id === id);
      if (!found) throw new MockProblem(404, 'not_found');
      found.readAt ??= new Date().toISOString();
      return reply(routes.notifications.markRead, undefined);
    }),
  ),

  mock(routes.notifications.markAllRead, () => {
    const readAt = new Date().toISOString();
    for (const item of current().notifications) item.readAt ??= readAt;
    return reply(routes.notifications.markAllRead, undefined);
  }),

  mock(routes.attachments.createUpload, async ({ request }) => {
    const body = await readBody(routes.attachments.createUpload.body, request);
    const id = crypto.randomUUID();
    uploads.set(id, { contentType: body.contentType, sizeBytes: body.sizeBytes });
    return reply(routes.attachments.createUpload, {
      attachment: { id, ...body, status: 'pending', createdAt: new Date().toISOString() },
      upload: {
        method: 'PUT',
        url: `${MOCK_STORAGE}/${id}`,
        headers: { 'content-type': body.contentType },
        expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      },
    });
  }),

  // storage-এর জায়গায়: চুক্তির রুট না, তাই mock() না — সাধারণ MSW handler
  http.put(`${MOCK_STORAGE}/:id`, async ({ request, params }) => {
    const file = typeof params.id === 'string' ? uploads.get(params.id) : undefined;
    if (!file) return new HttpResponse(null, { status: 404 });
    file.url = URL.createObjectURL(await request.blob());
    await delay(600);
    return new HttpResponse(null, { status: 200 });
  }),

  mock(
    routes.attachments.complete,
    guarded(({ params }) => {
      const { id } = routes.attachments.complete.params.parse(params);
      const file = uploads.get(id);
      if (!file?.url) throw new MockProblem(409, 'upload_incomplete');
      return reply(routes.attachments.complete, {
        id,
        purpose: 'company_logo',
        fileName: 'logo',
        contentType: file.contentType,
        sizeBytes: file.sizeBytes,
        status: 'ready',
        createdAt: new Date().toISOString(),
      });
    }),
  ),

  mock(
    routes.attachments.download,
    guarded(({ params }) => {
      const { id } = routes.attachments.download.params.parse(params);
      const url = uploads.get(id)?.url;
      if (!url) throw new MockProblem(409, 'attachment_not_ready');
      return reply(routes.attachments.download, {
        url,
        expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      });
    }),
  ),

  // ---------------------------------------------------------------------------------------------
  // Units, categories, custom fields, products and imports (step 12)

  mock(routes.units.list, () => reply(routes.units.list, { items: current().catalog.units })),

  mock(
    routes.units.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.units.create.body, request);
      const data = current();
      if (data.catalog.units.some((unit) => unit.code.toLowerCase() === body.code.toLowerCase())) {
        throw new MockProblem(409, 'unit_code_taken', { code: ['unit_code_taken'] });
      }
      const created = {
        id: crypto.randomUUID(),
        ...body,
        ratio: body.ratio === null ? null : Number(body.ratio).toFixed(6),
        archivedAt: null,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.catalog.units.push(created);
      record(
        data,
        'unit.created',
        'unit',
        created.id,
        diff({}, { code: body.code, name: body.name }),
      );
      return reply(routes.units.create, created);
    }),
  ),

  mock(
    routes.units.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.units.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.units.update.body, request);
      const data = current();
      const target = data.catalog.units.find((unit) => unit.id === id);
      if (!target) throw new MockProblem(404, 'not_found');
      checkVersion(target.version, version);
      if (
        data.catalog.units.some(
          (unit) => unit.id !== id && unit.code.toLowerCase() === fields.code.toLowerCase(),
        )
      ) {
        throw new MockProblem(409, 'unit_code_taken', { code: ['unit_code_taken'] });
      }
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'unit.updated', 'unit', id);
      return reply(routes.units.update, target);
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.units[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.units[action].params.parse(params);
        const { version } = await readBody(routes.units[action].body, request);
        const data = current();
        const target = data.catalog.units.find((unit) => unit.id === id);
        if (!target) throw new MockProblem(404, 'not_found');
        checkVersion(target.version, version);
        Object.assign(target, {
          archivedAt: action === 'archive' ? new Date().toISOString() : null,
          version: version + 1,
        });
        record(data, action === 'archive' ? 'unit.archived' : 'unit.restored', 'unit', id);
        return reply(routes.units[action], target);
      }),
    ),
  ),

  mock(
    routes.units.remove,
    guarded(({ request, params }) => {
      const { id } = routes.units.remove.params.parse(params);
      const { version } = readQuery(routes.units.remove.query, request);
      const data = current();
      const target = data.catalog.units.find((unit) => unit.id === id);
      if (!target) throw new MockProblem(404, 'not_found');
      checkVersion(target.version, version);
      const used = data.catalog.products.some(
        (item) => item.baseUnitId === id || item.units.some((pack) => pack.unitId === id),
      );
      if (used) throw new MockProblem(409, 'unit_in_use');
      data.catalog.units = data.catalog.units.filter((unit) => unit.id !== id);
      record(data, 'unit.deleted', 'unit', id);
      return reply(routes.units.remove, undefined);
    }),
  ),

  mock(routes.productCategories.list, () => {
    const { categories, products } = current().catalog;
    return reply(routes.productCategories.list, {
      items: categories.map((category) => ({
        ...category,
        productCount: products.filter((item) => item.categoryId === category.id).length,
      })),
    });
  }),

  mock(
    routes.productCategories.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.productCategories.create.body, request);
      const data = current();
      assertCategoryPlace(data.catalog.categories, body.parentId, body.name);
      const created = {
        id: crypto.randomUUID(),
        ...body,
        productCount: 0,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.catalog.categories.push(created);
      record(data, 'product_category.created', 'product_category', created.id);
      return reply(routes.productCategories.create, created);
    }),
  ),

  mock(
    routes.productCategories.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.productCategories.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.productCategories.update.body, request);
      const data = current();
      const target = data.catalog.categories.find((category) => category.id === id);
      if (!target) throw new MockProblem(404, 'not_found');
      checkVersion(target.version, version);
      // Walk up from the new parent: meeting the category itself means a loop
      for (
        let above = fields.parentId;
        above !== null;
        above = data.catalog.categories.find((category) => category.id === above)?.parentId ?? null
      ) {
        if (above === id) {
          throw new MockProblem(409, 'category_parent_loop', {
            parentId: ['category_parent_loop'],
          });
        }
      }
      assertCategoryPlace(data.catalog.categories, fields.parentId, fields.name, id);
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'product_category.updated', 'product_category', id);
      return reply(routes.productCategories.update, {
        ...target,
        productCount: data.catalog.products.filter((item) => item.categoryId === id).length,
      });
    }),
  ),

  mock(
    routes.productCategories.remove,
    guarded(({ request, params }) => {
      const { id } = routes.productCategories.remove.params.parse(params);
      const { version } = readQuery(routes.productCategories.remove.query, request);
      const data = current();
      const target = data.catalog.categories.find((category) => category.id === id);
      if (!target) throw new MockProblem(404, 'not_found');
      checkVersion(target.version, version);
      if (data.catalog.categories.some((category) => category.parentId === id)) {
        throw new MockProblem(409, 'category_has_children');
      }
      if (data.catalog.products.some((item) => item.categoryId === id)) {
        throw new MockProblem(409, 'category_in_use');
      }
      data.catalog.categories = data.catalog.categories.filter((category) => category.id !== id);
      record(data, 'product_category.deleted', 'product_category', id);
      return reply(routes.productCategories.remove, undefined);
    }),
  ),

  mock(routes.customFields.list, () =>
    reply(routes.customFields.list, { items: current().catalog.fields }),
  ),

  mock(
    routes.customFields.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.customFields.create.body, request);
      const data = current();
      if (data.catalog.fields.some((field) => field.key === body.key)) {
        throw new MockProblem(409, 'custom_field_key_taken', { key: ['custom_field_key_taken'] });
      }
      const created = {
        id: crypto.randomUUID(),
        ...body,
        options: body.type === 'select' ? body.options : [],
        required: body.type === 'boolean' ? false : body.required,
        archivedAt: null,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.catalog.fields.push(created);
      record(data, 'custom_field.created', 'custom_field', created.id);
      return reply(routes.customFields.create, created);
    }),
  ),

  mock(
    routes.customFields.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.customFields.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.customFields.update.body, request);
      const data = current();
      const target = data.catalog.fields.find((field) => field.id === id);
      if (!target) throw new MockProblem(404, 'not_found');
      checkVersion(target.version, version);
      if (target.type === 'select' && fields.options.length === 0) {
        throw new MockProblem(400, 'invalid_input', { options: ['custom_field_options_required'] });
      }
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'custom_field.updated', 'custom_field', id);
      return reply(routes.customFields.update, target);
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.customFields[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.customFields[action].params.parse(params);
        const { version } = await readBody(routes.customFields[action].body, request);
        const data = current();
        const target = data.catalog.fields.find((field) => field.id === id);
        if (!target) throw new MockProblem(404, 'not_found');
        checkVersion(target.version, version);
        Object.assign(target, {
          archivedAt: action === 'archive' ? new Date().toISOString() : null,
          version: version + 1,
        });
        record(
          data,
          action === 'archive' ? 'custom_field.archived' : 'custom_field.restored',
          'custom_field',
          id,
        );
        return reply(routes.customFields[action], target);
      }),
    ),
  ),

  // The buying price column (the product list): the average cost of each product's active
  // variants, like the API; a product never bought is left out
  mock(routes.products.costs, ({ request }) => {
    const { ids } = readQuery(routes.products.costs.query, request);
    const data = current();
    const items = ids.flatMap((id) => {
      const product = data.catalog.products.find((one) => one.id === id);
      const costs = (product?.variants ?? [])
        .filter((variant) => variant.archivedAt === null)
        .flatMap((variant) => averageCostOf(data.stock, variant.id) ?? [])
        .sort(compareMoney);
      const [minCost] = costs;
      const maxCost = costs.at(-1);
      return minCost === undefined || maxCost === undefined ? [] : [{ id, minCost, maxCost }];
    });
    return reply(routes.products.costs, { items });
  }),

  mock(routes.products.list, async ({ request }) => {
    const query = readQuery(routes.products.list.query, request);
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const all = listProducts(current().catalog, query);
    const items = all.slice(start, start + query.limit).map(productSummaryOf);
    const end = start + items.length;
    // A short wait on later pages: "Loading more…" can be seen while scrolling
    if (start > 0) await delay(300);
    return reply(routes.products.list, {
      items,
      nextCursor: end < all.length ? String(end) : null,
    });
  }),

  mock(
    routes.products.get,
    guarded(({ params }) => {
      const { id } = routes.products.get.params.parse(params);
      return reply(routes.products.get, findProduct(current().catalog, id));
    }),
  ),

  mock(
    routes.products.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.products.create.body, request);
      const data = current();
      assertProductTaxRate(data.sales, body.taxRateId, null);
      const saved = saveProduct(data.catalog, body);
      data.catalog.products.push(saved);
      record(
        data,
        'product.created',
        'product',
        saved.id,
        diff({}, { code: saved.code, name: saved.name }),
      );
      await delay();
      return reply(routes.products.create, saved);
    }),
  ),

  mock(
    routes.products.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.products.update.params.parse(params);
      const { version, ...body } = await readBody(routes.products.update.body, request);
      const data = current();
      const target = findProduct(data.catalog, id);
      checkVersion(target.version, version);
      // An archived rate the product already has is kept, like an archived unit
      assertProductTaxRate(data.sales, body.taxRateId, target.taxRateId);
      const saved = saveProduct(data.catalog, body, target);
      data.catalog.products = data.catalog.products.map((item) => (item.id === id ? saved : item));
      // A dropped pack or variant takes its price-list prices with it
      dropStalePrices(data);
      record(
        data,
        'product.updated',
        'product',
        id,
        diff({ name: target.name }, { name: saved.name }),
      );
      followProductInShop(data, target, saved);
      await delay();
      return reply(routes.products.update, saved);
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.products[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.products[action].params.parse(params);
        const { version } = await readBody(routes.products[action].body, request);
        const data = current();
        const target = findProduct(data.catalog, id);
        checkVersion(target.version, version);
        Object.assign(target, {
          archivedAt: action === 'archive' ? new Date().toISOString() : null,
          version: version + 1,
          updatedAt: new Date().toISOString(),
        });
        record(data, action === 'archive' ? 'product.archived' : 'product.restored', 'product', id);
        return reply(routes.products[action], target);
      }),
    ),
  ),

  mock(
    routes.products.remove,
    guarded(({ request, params }) => {
      const { id } = routes.products.remove.params.parse(params);
      const { version } = readQuery(routes.products.remove.query, request);
      const data = current();
      const target = findProduct(data.catalog, id);
      checkVersion(target.version, version);
      data.catalog.products = data.catalog.products.filter((item) => item.id !== id);
      dropStalePrices(data);
      record(data, 'product.deleted', 'product', id, diff({ name: target.name }, { name: null }));
      return reply(routes.products.remove, undefined);
    }),
  ),

  mock(routes.productImports.create, async ({ request }) => {
    const body = await readBody(routes.productImports.create.body, request);
    const item: MockImport = {
      id: crypto.randomUUID(),
      ...body,
      status: 'uploading',
      rowCount: null,
      productCount: null,
      errorCount: 0,
      errors: [],
      requestedBy: { id: OWNER.id, fullName: OWNER.fullName },
      createdAt: new Date().toISOString(),
      finishedAt: null,
      readyAt: 0,
      text: null,
    };
    current().catalog.imports.unshift(item);
    return reply(routes.productImports.create, {
      import: toImport(item),
      upload: {
        method: 'PUT',
        url: `${MOCK_STORAGE}/imports/${item.id}`,
        headers: { 'content-type': 'text/csv' },
        expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      },
    });
  }),

  // The CSV goes to the pretend storage: kept as text for the pretend worker
  http.put(`${MOCK_STORAGE}/imports/:id`, async ({ request, params }) => {
    const item = current().catalog.imports.find((candidate) => candidate.id === params.id);
    if (!item) return new HttpResponse(null, { status: 404 });
    item.text = await request.text();
    await delay(400);
    return new HttpResponse(null, { status: 200 });
  }),

  mock(
    routes.productImports.start,
    guarded(({ params }) => {
      const { id } = routes.productImports.start.params.parse(params);
      const item = current().catalog.imports.find((candidate) => candidate.id === id);
      if (!item) throw new MockProblem(404, 'not_found');
      if (item.status !== 'uploading') throw new MockProblem(409, 'import_not_pending');
      if (item.text === null) throw new MockProblem(409, 'import_not_uploaded');
      Object.assign(item, { status: 'queued', readyAt: Date.now() + IMPORT_DELAY_MS });
      return reply(routes.productImports.start, toImport(item));
    }),
  ),

  mock(routes.productImports.list, () =>
    reply(routes.productImports.list, {
      items: current().catalog.imports.map(toImport),
      nextCursor: null,
    }),
  ),

  mock(
    routes.productImports.get,
    guarded(({ params }) => {
      const { id } = routes.productImports.get.params.parse(params);
      const item = current().catalog.imports.find((candidate) => candidate.id === id);
      if (!item) throw new MockProblem(404, 'not_found');
      return reply(routes.productImports.get, { ...toImport(item), errors: item.errors });
    }),
  ),

  // --- Warehouses and stock (step 13) ----------------------------------------------------------

  mock(routes.warehouses.list, ({ request }) => {
    const { status } = readQuery(routes.warehouses.list.query, request);
    const items = current()
      .stock.warehouses.filter((place) => (status === 'active') === (place.archivedAt === null))
      .toSorted((a, b) => a.code.localeCompare(b.code));
    return reply(routes.warehouses.list, { items });
  }),

  mock(
    routes.warehouses.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.warehouses.create.body, request);
      const data = current();
      if (data.stock.warehouses.some((place) => place.code === body.code)) {
        throw new MockProblem(409, 'warehouse_code_taken', { code: ['warehouse_code_taken'] });
      }
      const created = newWarehouse(body.branchId, body.code, body.name, body.address);
      data.stock.warehouses.push(created);
      record(data, 'warehouse.created', 'warehouse', created.id, diff({}, { code: created.code }));
      return reply(routes.warehouses.create, created);
    }),
  ),

  mock(
    routes.warehouses.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.warehouses.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.warehouses.update.body, request);
      const data = current();
      const target = data.stock.warehouses.find((place) => place.id === id);
      if (!target) throw new MockProblem(404, 'not_found');
      checkVersion(target.version, version);
      if (data.stock.warehouses.some((place) => place.code === fields.code && place.id !== id)) {
        throw new MockProblem(409, 'warehouse_code_taken', { code: ['warehouse_code_taken'] });
      }
      // Step 20a: a register a device holds keeps its warehouse in that device's branch
      if (fields.branchId !== target.branchId) assertNoHeldRegister(data, id);
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'warehouse.updated', 'warehouse', id);
      return reply(routes.warehouses.update, target);
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.warehouses[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.warehouses[action].params.parse(params);
        const { version } = await readBody(routes.warehouses[action].body, request);
        const data = current();
        const target = data.stock.warehouses.find((place) => place.id === id);
        if (!target) throw new MockProblem(404, 'not_found');
        checkVersion(target.version, version);
        if (action === 'archive') {
          const holds = data.stock.movements
            .filter((movement) => movement.warehouseId === id)
            .reduce((sum, movement) => sum + Number(movement.quantity), 0);
          if (holds !== 0) throw new MockProblem(409, 'warehouse_has_stock');
        }
        Object.assign(target, {
          archivedAt: action === 'archive' ? new Date().toISOString() : null,
          version: version + 1,
        });
        record(
          data,
          action === 'archive' ? 'warehouse.archived' : 'warehouse.restored',
          'warehouse',
          id,
        );
        return reply(routes.warehouses[action], target);
      }),
    ),
  ),

  mock(routes.stock.list, async ({ request }) => {
    const query = readQuery(routes.stock.list.query, request);
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const all = listStock(current(), query);
    const items = all.slice(start, start + query.limit);
    const end = start + items.length;
    if (start > 0) await delay(300);
    return reply(routes.stock.list, { items, nextCursor: end < all.length ? String(end) : null });
  }),

  mock(
    routes.stock.card,
    guarded(({ params }) => {
      const { id } = routes.stock.card.params.parse(params);
      return reply(routes.stock.card, cardOf(current(), id));
    }),
  ),

  mock(
    routes.stock.movements,
    guarded(({ request, params }) => {
      const { id } = routes.stock.movements.params.parse(params);
      const query = readQuery(routes.stock.movements.query, request);
      const { items, openingBalance, closingBalance } = movementsOf(current(), id, query);
      return reply(routes.stock.movements, {
        items,
        nextCursor: null,
        openingBalance,
        closingBalance,
      });
    }),
  ),

  mock(routes.stock.batches, ({ request }) => {
    const query = readQuery(routes.stock.batches.query, request);
    return reply(routes.stock.batches, { items: batchReport(current(), query), nextCursor: null });
  }),

  mock(routes.stock.reorder, ({ request }) => {
    const query = readQuery(routes.stock.reorder.query, request);
    return reply(routes.stock.reorder, {
      items: reorderReport(current(), query.warehouseId),
      nextCursor: null,
    });
  }),

  mock(
    routes.stock.setReorderLevel,
    guarded(async ({ request }) => {
      const body = await readBody(routes.stock.setReorderLevel.body, request);
      const data = current();
      const saved = setLevel(data, body);
      record(data, 'reorder_level.changed', 'reorder_level', body.variantId);
      return reply(routes.stock.setReorderLevel, saved);
    }),
  ),

  mock(routes.stockAdjustments.list, ({ request }) => {
    const query = readQuery(routes.stockAdjustments.list.query, request);
    const items = current()
      .stock.adjustments.filter(
        (adjustment) =>
          (query.status === undefined || adjustment.status === query.status) &&
          (query.warehouseId === undefined || adjustment.warehouseId === query.warehouseId),
      )
      // A whole adjustment is a summary with its lines: the client's parse drops them
      .toSorted((a, b) => b.date.localeCompare(a.date));
    return reply(routes.stockAdjustments.list, { items, nextCursor: null });
  }),

  mock(
    routes.stockAdjustments.get,
    guarded(({ params }) => {
      const { id } = routes.stockAdjustments.get.params.parse(params);
      return reply(routes.stockAdjustments.get, findAdjustment(current(), id));
    }),
  ),

  mock(
    routes.stockAdjustments.create,
    guarded(async ({ request }) => {
      const { post, ...input } = await readBody(routes.stockAdjustments.create.body, request);
      const data = current();
      const draft = saveAdjustment(data, input);
      record(data, 'stock_adjustment.created', 'stock_adjustment', draft.id);
      const saved = post ? postAdjustment(data, draft) : draft;
      await delay();
      return reply(routes.stockAdjustments.create, saved);
    }),
  ),

  mock(
    routes.stockAdjustments.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.stockAdjustments.update.params.parse(params);
      const { post, version, ...input } = await readBody(
        routes.stockAdjustments.update.body,
        request,
      );
      const data = current();
      const target = findAdjustment(data, id);
      if (target.status !== 'draft') throw new MockProblem(409, 'stock_not_draft');
      checkVersion(target.version, version);
      const draft = saveAdjustment(data, input, target);
      record(data, 'stock_adjustment.updated', 'stock_adjustment', id);
      const saved = post ? postAdjustment(data, draft) : draft;
      await delay();
      return reply(routes.stockAdjustments.update, saved);
    }),
  ),

  mock(
    routes.stockAdjustments.remove,
    guarded(({ request, params }) => {
      const { id } = routes.stockAdjustments.remove.params.parse(params);
      const { version } = readQuery(routes.stockAdjustments.remove.query, request);
      const data = current();
      const target = findAdjustment(data, id);
      if (target.status !== 'draft') throw new MockProblem(409, 'stock_not_draft');
      checkVersion(target.version, version);
      data.stock.adjustments = data.stock.adjustments.filter((row) => row.id !== id);
      record(data, 'stock_adjustment.deleted', 'stock_adjustment', id);
      return reply(routes.stockAdjustments.remove, undefined);
    }),
  ),

  mock(
    routes.stockAdjustments.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.stockAdjustments.post.params.parse(params);
      const { version } = await readBody(routes.stockAdjustments.post.body, request);
      const data = current();
      const target = findAdjustment(data, id);
      checkVersion(target.version, version);
      const posted = postAdjustment(data, target);
      record(data, 'stock_adjustment.posted', 'stock_adjustment', id);
      return reply(routes.stockAdjustments.post, posted);
    }),
  ),

  mock(routes.stockTransfers.list, ({ request }) => {
    const query = readQuery(routes.stockTransfers.list.query, request);
    const items = current()
      .stock.transfers.filter(
        (transfer) =>
          (query.status === undefined || transfer.status === query.status) &&
          (query.warehouseId === undefined ||
            transfer.fromWarehouseId === query.warehouseId ||
            transfer.toWarehouseId === query.warehouseId),
      )
      .toSorted((a, b) => b.sentOn.localeCompare(a.sentOn));
    return reply(routes.stockTransfers.list, { items, nextCursor: null });
  }),

  mock(
    routes.stockTransfers.get,
    guarded(({ params }) => {
      const { id } = routes.stockTransfers.get.params.parse(params);
      return reply(routes.stockTransfers.get, findTransfer(current(), id));
    }),
  ),

  mock(
    routes.stockTransfers.create,
    guarded(async ({ request }) => {
      const { send, ...input } = await readBody(routes.stockTransfers.create.body, request);
      const data = current();
      const draft = saveTransfer(data, input);
      record(data, 'stock_transfer.created', 'stock_transfer', draft.id);
      const saved = send ? sendTransfer(data, draft) : draft;
      await delay();
      return reply(routes.stockTransfers.create, saved);
    }),
  ),

  mock(
    routes.stockTransfers.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.stockTransfers.update.params.parse(params);
      const { send, version, ...input } = await readBody(
        routes.stockTransfers.update.body,
        request,
      );
      const data = current();
      const target = findTransfer(data, id);
      if (target.status !== 'draft') throw new MockProblem(409, 'stock_not_draft');
      checkVersion(target.version, version);
      const draft = saveTransfer(data, input, target);
      record(data, 'stock_transfer.updated', 'stock_transfer', id);
      const saved = send ? sendTransfer(data, draft) : draft;
      await delay();
      return reply(routes.stockTransfers.update, saved);
    }),
  ),

  mock(
    routes.stockTransfers.remove,
    guarded(({ request, params }) => {
      const { id } = routes.stockTransfers.remove.params.parse(params);
      const { version } = readQuery(routes.stockTransfers.remove.query, request);
      const data = current();
      const target = findTransfer(data, id);
      if (target.status !== 'draft') throw new MockProblem(409, 'stock_not_draft');
      checkVersion(target.version, version);
      data.stock.transfers = data.stock.transfers.filter((row) => row.id !== id);
      record(data, 'stock_transfer.deleted', 'stock_transfer', id);
      return reply(routes.stockTransfers.remove, undefined);
    }),
  ),

  mock(
    routes.stockTransfers.send,
    guarded(async ({ request, params }) => {
      const { id } = routes.stockTransfers.send.params.parse(params);
      const { version } = await readBody(routes.stockTransfers.send.body, request);
      const data = current();
      const target = findTransfer(data, id);
      checkVersion(target.version, version);
      const sent = sendTransfer(data, target);
      record(data, 'stock_transfer.sent', 'stock_transfer', id);
      return reply(routes.stockTransfers.send, sent);
    }),
  ),

  mock(
    routes.stockTransfers.receive,
    guarded(async ({ request, params }) => {
      const { id } = routes.stockTransfers.receive.params.parse(params);
      const { version, ...input } = await readBody(routes.stockTransfers.receive.body, request);
      const data = current();
      const target = findTransfer(data, id);
      checkVersion(target.version, version);
      const received = receiveTransfer(data, target, input);
      record(data, 'stock_transfer.received', 'stock_transfer', id);
      await delay();
      return reply(routes.stockTransfers.receive, received);
    }),
  ),

  // --- Stock values (step 14) ------------------------------------------------------------------

  mock(routes.stock.valuation, ({ request }) => {
    const query = readQuery(routes.stock.valuation.query, request);
    return reply(routes.stock.valuation, {
      items: valuationList(current(), query),
      nextCursor: null,
    });
  }),

  mock(routes.stock.valuationSummary, () =>
    reply(routes.stock.valuationSummary, valuationSummary(current())),
  ),

  mock(routes.stockRevaluations.list, () =>
    reply(routes.stockRevaluations.list, {
      items: current().stock.revaluations.map((revaluation) => ({
        id: revaluation.id,
        number: revaluation.number,
        date: revaluation.date,
        note: revaluation.note,
        lineCount: revaluation.lineCount,
        difference: revaluation.difference,
        postedAt: revaluation.postedAt,
      })),
      nextCursor: null,
    }),
  ),

  mock(
    routes.stockRevaluations.get,
    guarded(({ params }) => {
      const { id } = routes.stockRevaluations.get.params.parse(params);
      return reply(routes.stockRevaluations.get, findRevaluation(current(), id));
    }),
  ),

  mock(
    routes.stockRevaluations.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.stockRevaluations.create.body, request);
      const data = current();
      const posted = revalue(data, body);
      record(data, 'stock_revaluation.posted', 'stock_revaluation', posted.id, {
        number: { from: null, to: posted.number },
      });
      await delay();
      return reply(routes.stockRevaluations.create, posted);
    }),
  ),

  mock(routes.stockAccounts.get, () => reply(routes.stockAccounts.get, current().stockAccounts)),

  mock(
    routes.stockAccounts.update,
    guarded(async ({ request }) => {
      const body = await readBody(routes.stockAccounts.update.body, request);
      const data = current();
      // The API's rules: an active ledger of a type that fits, never the inventory account
      const fieldErrors: Record<string, ErrorCode[]> = {};
      for (const use of STOCK_ACCOUNT_USES) {
        const account = data.accounts.find((row) => row.id === body[use]);
        if (account?.purpose === 'inventory') fieldErrors[use] = ['stock_account_inventory'];
        else if (
          !account ||
          account.isGroup ||
          account.archivedAt !== null ||
          !accountTypeFits(use, account.type)
        ) {
          fieldErrors[use] = ['stock_account_invalid'];
        }
      }
      const [first] = Object.values(fieldErrors);
      if (first?.[0] !== undefined) throw new MockProblem(409, first[0], fieldErrors);
      const before = data.stockAccounts;
      data.stockAccounts = { ...body };
      record(
        data,
        'stock_accounts.changed',
        'workspace',
        crypto.randomUUID(),
        diff(
          Object.fromEntries(
            STOCK_ACCOUNT_USES.map((use) => [use, codeOf(data.accounts, before[use])]),
          ),
          Object.fromEntries(
            STOCK_ACCOUNT_USES.map((use) => [use, codeOf(data.accounts, body[use])]),
          ),
        ),
      );
      return reply(routes.stockAccounts.update, data.stockAccounts);
    }),
  ),

  // ---------------------------------------------------------------------------------------------
  // VAT rates, customers, customer groups and price lists (step 15a)

  mock(routes.taxRates.list, () =>
    reply(routes.taxRates.list, { items: sortedTaxRates(current().sales) }),
  ),

  mock(
    routes.taxRates.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.taxRates.create.body, request);
      const data = current();
      const created = createTaxRate(data.sales, body);
      record(
        data,
        'tax_rate.created',
        'tax_rate',
        created.id,
        diff({}, { name: created.name, kind: created.kind, rate: created.rate }),
      );
      return reply(routes.taxRates.create, created);
    }),
  ),

  mock(
    routes.taxRates.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.taxRates.update.params.parse(params);
      const body = await readBody(routes.taxRates.update.body, request);
      const data = current();
      const target = findTaxRate(data.sales, id);
      const before = { name: target.name, kind: target.kind, rate: target.rate };
      updateTaxRate(data.sales, target, body);
      record(
        data,
        'tax_rate.updated',
        'tax_rate',
        id,
        diff(before, { name: target.name, kind: target.kind, rate: target.rate }),
      );
      return reply(routes.taxRates.update, target);
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.taxRates[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.taxRates[action].params.parse(params);
        const { version } = await readBody(routes.taxRates[action].body, request);
        const data = current();
        const target = findTaxRate(data.sales, id);
        setTaxRateArchived(target, version, action === 'archive');
        record(
          data,
          action === 'archive' ? 'tax_rate.archived' : 'tax_rate.restored',
          'tax_rate',
          id,
        );
        return reply(routes.taxRates[action], target);
      }),
    ),
  ),

  mock(routes.customers.list, async ({ request }) => {
    const query = readQuery(routes.customers.list.query, request);
    const data = current();
    const start = query.cursor === undefined ? 0 : Number(query.cursor);
    const all = listCustomers(data.sales, query);
    const items = all
      .slice(start, start + query.limit)
      .map((item) => customerSummaryOf(data, item));
    const end = start + items.length;
    if (start > 0) await delay(300);
    return reply(routes.customers.list, {
      items,
      nextCursor: end < all.length ? String(end) : null,
    });
  }),

  mock(
    routes.customers.get,
    guarded(({ params }) => {
      const { id } = routes.customers.get.params.parse(params);
      const data = current();
      return reply(routes.customers.get, toCustomer(data, findCustomer(data.sales, id)));
    }),
  ),

  mock(
    routes.customers.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.customers.create.body, request);
      const data = current();
      const saved = saveCustomer(data, body);
      data.sales.customers.push(saved);
      record(
        data,
        'customer.created',
        'customer',
        saved.id,
        diff({}, { code: saved.code, name: saved.name }),
      );
      await delay();
      return reply(routes.customers.create, toCustomer(data, saved));
    }),
  ),

  mock(
    routes.customers.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.customers.update.params.parse(params);
      const { version, ...body } = await readBody(routes.customers.update.body, request);
      const data = current();
      const target = findCustomer(data.sales, id);
      checkVersion(target.version, version);
      const saved = saveCustomer(data, body, target);
      data.sales.customers = data.sales.customers.map((item) => (item.id === id ? saved : item));
      refreshPartyRefs(data, saved);
      // A party that is also a supplier is one row: the supplier page shows the same name
      copyToSupplier(data, saved);
      record(
        data,
        'customer.updated',
        'customer',
        id,
        diff(
          { code: target.code, name: target.name, paymentTermsDays: target.paymentTermsDays },
          { code: saved.code, name: saved.name, paymentTermsDays: saved.paymentTermsDays },
        ),
      );
      await delay();
      return reply(routes.customers.update, toCustomer(data, saved));
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.customers[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.customers[action].params.parse(params);
        const { version } = await readBody(routes.customers[action].body, request);
        const data = current();
        const target = findCustomer(data.sales, id);
        checkVersion(target.version, version);
        // Archiving an archived customer changes nothing, like the API
        if ((target.archivedAt !== null) !== (action === 'archive')) {
          Object.assign(target, {
            archivedAt: action === 'archive' ? new Date().toISOString() : null,
            version: version + 1,
            updatedAt: new Date().toISOString(),
          });
          record(
            data,
            action === 'archive' ? 'customer.archived' : 'customer.restored',
            'customer',
            id,
          );
          // Archived is the party's (decision 10): hidden from purchase documents too
          copyToSupplier(data, target);
        }
        return reply(routes.customers[action], toCustomer(data, target));
      }),
    ),
  ),

  mock(
    routes.customers.remove,
    guarded(({ request, params }) => {
      const { id } = routes.customers.remove.params.parse(params);
      const { version } = readQuery(routes.customers.remove.query, request);
      const data = current();
      const target = findCustomer(data.sales, id);
      checkVersion(target.version, version);
      assertCustomerUnused(data, id);
      data.sales.customers = data.sales.customers.filter((item) => item.id !== id);
      // A party that is also a supplier stays, as a supplier: only its customer side goes
      const supplier = data.suppliers.suppliers.find((item) => item.id === id);
      if (supplier) {
        Object.assign(supplier, {
          isCustomer: false,
          version: supplier.version + 1,
          updatedAt: new Date().toISOString(),
        });
      }
      record(
        data,
        'customer.deleted',
        'customer',
        id,
        diff({ code: target.code, name: target.name }, { code: null, name: null }),
      );
      return reply(routes.customers.remove, undefined);
    }),
  ),

  mock(
    routes.customers.statement,
    guarded(({ request, params }) => {
      const { id } = routes.customers.statement.params.parse(params);
      const query = readQuery(routes.customers.statement.query, request);
      return reply(routes.customers.statement, statementOf(current(), id, query));
    }),
  ),

  // The balances of the rows the customer list shows (step 18a): archived customers too, an id
  // that is no customer here left out
  mock(routes.customers.balances, ({ request }) => {
    const { ids } = readQuery(routes.customers.balances.query, request);
    const data = current();
    const known = new Set(data.sales.customers.map((customer) => customer.id));
    const items = ids
      .filter((id) => known.has(id))
      .map((id) => ({ id, balance: balanceOf(data, id) }));
    return reply(routes.customers.balances, { items });
  }),

  // The credit line on the order and invoice forms (step 15c)
  mock(
    routes.customers.credit,
    guarded(({ params }) => {
      const { id } = routes.customers.credit.params.parse(params);
      return reply(routes.customers.credit, creditOf(current(), id));
    }),
  ),

  // "Make customer too" on a supplier's page (step 17a)
  mock(
    routes.customers.fromSupplier,
    guarded(async ({ request, params }) => {
      const { id } = routes.customers.fromSupplier.params.parse(params);
      const { version } = await readBody(routes.customers.fromSupplier.body, request);
      const data = current();
      const target = findSupplier(data, id);
      checkVersion(target.version, version);
      const created = makeCustomer(data, target);
      record(
        data,
        'customer.created',
        'customer',
        id,
        diff({}, { code: created.code, name: created.name }),
      );
      return reply(routes.customers.fromSupplier, toCustomer(data, created));
    }),
  ),

  mock(routes.customerGroups.list, () => {
    const { sales } = current();
    return reply(routes.customerGroups.list, {
      items: sales.groups
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((item) => toGroup(sales, item)),
    });
  }),

  mock(
    routes.customerGroups.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.customerGroups.create.body, request);
      const data = current();
      assertGroupNameFree(data.sales, body.name);
      const created = {
        id: crypto.randomUUID(),
        name: body.name,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.sales.groups.push(created);
      record(data, 'customer_group.created', 'customer_group', created.id, {
        name: { from: null, to: created.name },
      });
      return reply(routes.customerGroups.create, toGroup(data.sales, created));
    }),
  ),

  mock(
    routes.customerGroups.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.customerGroups.update.params.parse(params);
      const { version, name } = await readBody(routes.customerGroups.update.body, request);
      const data = current();
      const target = findGroup(data.sales, id);
      checkVersion(target.version, version);
      assertGroupNameFree(data.sales, name, id);
      const before = target.name;
      Object.assign(target, { name, version: version + 1, updatedAt: new Date().toISOString() });
      record(
        data,
        'customer_group.updated',
        'customer_group',
        id,
        diff({ name: before }, { name }),
      );
      return reply(routes.customerGroups.update, toGroup(data.sales, target));
    }),
  ),

  mock(
    routes.customerGroups.remove,
    guarded(({ request, params }) => {
      const { id } = routes.customerGroups.remove.params.parse(params);
      const { version } = readQuery(routes.customerGroups.remove.query, request);
      const data = current();
      const target = findGroup(data.sales, id);
      checkVersion(target.version, version);
      // Archived customers count too (the API's parties_customer_group_fk)
      if (data.sales.customers.some((item) => item.groupId === id)) {
        throw new MockProblem(409, 'customer_group_in_use');
      }
      data.sales.groups = data.sales.groups.filter((item) => item.id !== id);
      record(data, 'customer_group.deleted', 'customer_group', id, {
        name: { from: target.name, to: null },
      });
      return reply(routes.customerGroups.remove, undefined);
    }),
  ),

  mock(routes.priceLists.list, () => {
    const { sales } = current();
    return reply(routes.priceLists.list, {
      items: sales.priceLists
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((item) => toPriceList(sales, item)),
    });
  }),

  mock(
    routes.priceLists.get,
    guarded(({ params }) => {
      const { id } = routes.priceLists.get.params.parse(params);
      const { sales } = current();
      return reply(routes.priceLists.get, toPriceList(sales, findPriceList(sales, id)));
    }),
  ),

  mock(
    routes.priceLists.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.priceLists.create.body, request);
      const data = current();
      assertPriceListNameFree(data.sales, body.name);
      const created = {
        id: crypto.randomUUID(),
        ...body,
        archivedAt: null,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.sales.priceLists.push(created);
      record(
        data,
        'price_list.created',
        'price_list',
        created.id,
        diff({}, { name: created.name, description: created.description }),
      );
      return reply(routes.priceLists.create, toPriceList(data.sales, created));
    }),
  ),

  mock(
    routes.priceLists.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.priceLists.update.params.parse(params);
      const { version, ...fields } = await readBody(routes.priceLists.update.body, request);
      const data = current();
      const target = findPriceList(data.sales, id);
      checkVersion(target.version, version);
      assertPriceListNameFree(data.sales, fields.name, id);
      const before = { name: target.name, description: target.description };
      Object.assign(target, fields, { version: version + 1, updatedAt: new Date().toISOString() });
      record(data, 'price_list.updated', 'price_list', id, diff(before, fields));
      return reply(routes.priceLists.update, toPriceList(data.sales, target));
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.priceLists[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.priceLists[action].params.parse(params);
        const { version } = await readBody(routes.priceLists[action].body, request);
        const data = current();
        const target = findPriceList(data.sales, id);
        checkVersion(target.version, version);
        if ((target.archivedAt !== null) !== (action === 'archive')) {
          Object.assign(target, {
            archivedAt: action === 'archive' ? new Date().toISOString() : null,
            version: version + 1,
            updatedAt: new Date().toISOString(),
          });
          record(
            data,
            action === 'archive' ? 'price_list.archived' : 'price_list.restored',
            'price_list',
            id,
          );
        }
        return reply(routes.priceLists[action], toPriceList(data.sales, target));
      }),
    ),
  ),

  mock(
    routes.priceLists.items,
    guarded(async ({ request, params }) => {
      const { id } = routes.priceLists.items.params.parse(params);
      const query = readQuery(routes.priceLists.items.query, request);
      const data = current();
      findPriceList(data.sales, id);
      const start = query.cursor === undefined ? 0 : Number(query.cursor);
      const all = priceItemsOf(data, id, query.search);
      const items = all.slice(start, start + query.limit);
      const end = start + items.length;
      if (start > 0) await delay(300);
      return reply(routes.priceLists.items, {
        items,
        nextCursor: end < all.length ? String(end) : null,
      });
    }),
  ),

  mock(
    routes.priceLists.setItems,
    guarded(async ({ request, params }) => {
      const { id } = routes.priceLists.setItems.params.parse(params);
      const body = await readBody(routes.priceLists.setItems.body, request);
      const data = current();
      const target = findPriceList(data.sales, id);
      const counts = setPriceItems(data, target, body);
      record(data, 'price_list.prices_changed', 'price_list', id, diff({}, counts));
      await delay();
      return reply(routes.priceLists.setItems, toPriceList(data.sales, target));
    }),
  ),

  // Quotations, sales orders and deliveries (step 15b). The audit rows carry no field changes:
  // the audit page shows what happened and to which document, which is what the e2e tests read.

  mock(routes.salesPrices.lookup, async ({ request }) => {
    const body = await readBody(routes.salesPrices.lookup.body, request);
    return reply(routes.salesPrices.lookup, lookupPrices(current(), body));
  }),

  mock(routes.quotations.list, ({ request }) => {
    const query = readQuery(routes.quotations.list.query, request);
    return reply(routes.quotations.list, pageOf(listQuotations(current(), query), query));
  }),

  mock(
    routes.quotations.get,
    guarded(({ params }) => {
      const { id } = routes.quotations.get.params.parse(params);
      const data = current();
      return reply(routes.quotations.get, toQuotation(data, findQuotation(data, id)));
    }),
  ),

  mock(
    routes.quotations.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.quotations.create.body, request);
      const data = current();
      const saved = saveQuotation(data, body);
      record(data, 'quotation.created', 'quotation', saved.id);
      await delay();
      return reply(routes.quotations.create, toQuotation(data, saved));
    }),
  ),

  mock(
    routes.quotations.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.quotations.update.params.parse(params);
      const { version, ...input } = await readBody(routes.quotations.update.body, request);
      const data = current();
      const target = findQuotation(data, id);
      checkVersion(target.version, version);
      const saved = saveQuotation(data, input, target);
      record(data, 'quotation.updated', 'quotation', id);
      await delay();
      return reply(routes.quotations.update, toQuotation(data, saved));
    }),
  ),

  mock(
    routes.quotations.remove,
    guarded(({ request, params }) => {
      const { id } = routes.quotations.remove.params.parse(params);
      const { version } = readQuery(routes.quotations.remove.query, request);
      const data = current();
      const target = findQuotation(data, id);
      checkVersion(target.version, version);
      removeQuotation(data, target);
      record(data, 'quotation.deleted', 'quotation', id);
      return reply(routes.quotations.remove, undefined);
    }),
  ),

  ...(['decline', 'reopen'] as const).map((action) =>
    mock(
      routes.quotations[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.quotations[action].params.parse(params);
        const { version } = await readBody(routes.quotations[action].body, request);
        const data = current();
        const target = findQuotation(data, id);
        checkVersion(target.version, version);
        answerQuotation(target, action);
        record(
          data,
          action === 'decline' ? 'quotation.declined' : 'quotation.reopened',
          'quotation',
          id,
        );
        return reply(routes.quotations[action], toQuotation(data, target));
      }),
    ),
  ),

  mock(routes.salesOrders.list, ({ request }) => {
    const query = readQuery(routes.salesOrders.list.query, request);
    return reply(routes.salesOrders.list, pageOf(listOrders(current(), query), query));
  }),

  mock(
    routes.salesOrders.get,
    guarded(({ params }) => {
      const { id } = routes.salesOrders.get.params.parse(params);
      const data = current();
      return reply(routes.salesOrders.get, toOrder(data, findOrder(data, id)));
    }),
  ),

  mock(
    routes.salesOrders.create,
    guarded(async ({ request }) => {
      const { confirm, quotationId, overrideCreditLimit, overrideBelowCost, ...input } =
        await readBody(routes.salesOrders.create.body, request);
      const data = current();
      // "Confirm order" on a new form: saved and confirmed in one step, or nothing at all, like
      // the API (step 15c: the credit check may refuse the confirmation)
      const saved = transaction(data, () => {
        const created = createOrder(data, input, quotationId);
        record(data, 'sales_order.created', 'sales_order', created.id);
        if (confirm) confirmAndRecord(data, created, overrideCreditLimit, overrideBelowCost);
        return created;
      });
      await delay();
      return reply(routes.salesOrders.create, toOrder(data, saved));
    }),
  ),

  mock(
    routes.salesOrders.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.salesOrders.update.params.parse(params);
      const { confirm, version, overrideCreditLimit, overrideBelowCost, ...input } = await readBody(
        routes.salesOrders.update.body,
        request,
      );
      const data = current();
      const target = findOrder(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        updateOrder(data, target, input);
        record(data, 'sales_order.updated', 'sales_order', id);
        if (confirm) confirmAndRecord(data, target, overrideCreditLimit, overrideBelowCost);
      });
      await delay();
      return reply(routes.salesOrders.update, toOrder(data, target));
    }),
  ),

  mock(
    routes.salesOrders.remove,
    guarded(({ request, params }) => {
      const { id } = routes.salesOrders.remove.params.parse(params);
      const { version } = readQuery(routes.salesOrders.remove.query, request);
      const data = current();
      const target = findOrder(data, id);
      checkVersion(target.version, version);
      removeOrder(data, target);
      record(data, 'sales_order.deleted', 'sales_order', id);
      return reply(routes.salesOrders.remove, undefined);
    }),
  ),

  mock(
    routes.salesOrders.confirm,
    guarded(async ({ request, params }) => {
      const { id } = routes.salesOrders.confirm.params.parse(params);
      const { version, overrideCreditLimit, overrideBelowCost } = await readBody(
        routes.salesOrders.confirm.body,
        request,
      );
      const data = current();
      const target = findOrder(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        confirmAndRecord(data, target, overrideCreditLimit, overrideBelowCost);
      });
      return reply(routes.salesOrders.confirm, toOrder(data, target));
    }),
  ),

  ...(['reopen', 'close', 'cancel'] as const).map((action) =>
    mock(
      routes.salesOrders[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.salesOrders[action].params.parse(params);
        const { version } = await readBody(routes.salesOrders[action].body, request);
        const data = current();
        const target = findOrder(data, id);
        checkVersion(target.version, version);
        changeOrderStatus(data, target, action);
        const done = {
          reopen: 'sales_order.reopened',
          close: 'sales_order.closed',
          cancel: 'sales_order.cancelled',
        } as const;
        record(data, done[action], 'sales_order', id);
        return reply(routes.salesOrders[action], toOrder(data, target));
      }),
    ),
  ),

  mock(routes.deliveries.list, ({ request }) => {
    const query = readQuery(routes.deliveries.list.query, request);
    return reply(routes.deliveries.list, pageOf(listDeliveries(current(), query), query));
  }),

  mock(
    routes.deliveries.get,
    guarded(({ params }) => {
      const { id } = routes.deliveries.get.params.parse(params);
      const data = current();
      return reply(routes.deliveries.get, toDelivery(data, findDelivery(data, id)));
    }),
  ),

  mock(
    routes.deliveries.create,
    guarded(async ({ request }) => {
      const { post, ...input } = await readBody(routes.deliveries.create.body, request);
      const data = current();
      const draft = saveDelivery(data, input);
      record(data, 'delivery.created', 'delivery', draft.id);
      // "Post delivery" on a new form: saved and posted in one step, or nothing at all, like the
      // API's transaction
      if (post) {
        try {
          postDelivery(data, draft);
        } catch (error) {
          removeDelivery(data, draft);
          data.audit.shift();
          throw error;
        }
        record(data, 'delivery.posted', 'delivery', draft.id);
      }
      await delay();
      return reply(routes.deliveries.create, toDelivery(data, draft));
    }),
  ),

  mock(
    routes.deliveries.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.deliveries.update.params.parse(params);
      const { post, version, ...input } = await readBody(routes.deliveries.update.body, request);
      const data = current();
      const target = findDelivery(data, id);
      checkVersion(target.version, version);
      const draft = saveDelivery(data, input, target);
      record(data, 'delivery.updated', 'delivery', id);
      if (post) {
        try {
          postDelivery(data, draft);
        } catch (error) {
          // Back to the draft as it was before this save
          data.salesDocuments.deliveries = data.salesDocuments.deliveries.map((item) =>
            item.id === id ? target : item,
          );
          data.audit.shift();
          throw error;
        }
        record(data, 'delivery.posted', 'delivery', id);
      }
      await delay();
      return reply(routes.deliveries.update, toDelivery(data, draft));
    }),
  ),

  mock(
    routes.deliveries.remove,
    guarded(({ request, params }) => {
      const { id } = routes.deliveries.remove.params.parse(params);
      const { version } = readQuery(routes.deliveries.remove.query, request);
      const data = current();
      const target = findDelivery(data, id);
      checkVersion(target.version, version);
      removeDelivery(data, target);
      record(data, 'delivery.deleted', 'delivery', id);
      return reply(routes.deliveries.remove, undefined);
    }),
  ),

  mock(
    routes.deliveries.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.deliveries.post.params.parse(params);
      const { version } = await readBody(routes.deliveries.post.body, request);
      const data = current();
      const target = findDelivery(data, id);
      checkVersion(target.version, version);
      postDelivery(data, target);
      record(data, 'delivery.posted', 'delivery', id);
      return reply(routes.deliveries.post, toDelivery(data, target));
    }),
  ),

  // Invoices and money receipts (step 15c). Every save that also posts runs in a transaction():
  // a refused posting (stock, period lock, credit limit) leaves nothing behind, not even the draft.

  mock(routes.invoices.list, ({ request }) => {
    const query = readQuery(routes.invoices.list.query, request);
    return reply(routes.invoices.list, pageOf(listInvoices(current(), query), query));
  }),

  mock(
    routes.invoices.get,
    guarded(({ params }) => {
      const { id } = routes.invoices.get.params.parse(params);
      const data = current();
      return reply(routes.invoices.get, toInvoice(data, findInvoice(data, id)));
    }),
  ),

  mock(
    routes.invoices.create,
    guarded(async ({ request }) => {
      const { post, overrideCreditLimit, overrideBelowCost, ...input } = await readBody(
        routes.invoices.create.body,
        request,
      );
      const data = current();
      const saved = transaction(data, () => {
        const draft = saveInvoice(data, input);
        record(data, 'invoice.created', 'invoice', draft.id);
        if (post) postAndRecord(data, draft, overrideCreditLimit, overrideBelowCost);
        return draft;
      });
      await delay();
      return reply(routes.invoices.create, toInvoice(data, saved));
    }),
  ),

  mock(
    routes.invoices.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.invoices.update.params.parse(params);
      const { post, overrideCreditLimit, overrideBelowCost, version, ...input } = await readBody(
        routes.invoices.update.body,
        request,
      );
      const data = current();
      const target = findInvoice(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = saveInvoice(data, input, target);
        record(data, 'invoice.updated', 'invoice', id);
        if (post) postAndRecord(data, draft, overrideCreditLimit, overrideBelowCost);
        return draft;
      });
      await delay();
      return reply(routes.invoices.update, toInvoice(data, saved));
    }),
  ),

  mock(
    routes.invoices.remove,
    guarded(({ request, params }) => {
      const { id } = routes.invoices.remove.params.parse(params);
      const { version } = readQuery(routes.invoices.remove.query, request);
      const data = current();
      const target = findInvoice(data, id);
      checkVersion(target.version, version);
      removeInvoice(data, target);
      record(data, 'invoice.deleted', 'invoice', id);
      return reply(routes.invoices.remove, undefined);
    }),
  ),

  mock(
    routes.invoices.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.invoices.post.params.parse(params);
      const { version, overrideCreditLimit, overrideBelowCost } = await readBody(
        routes.invoices.post.body,
        request,
      );
      const data = current();
      const target = findInvoice(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        postAndRecord(data, target, overrideCreditLimit, overrideBelowCost);
      });
      return reply(routes.invoices.post, toInvoice(data, target));
    }),
  ),

  mock(routes.receipts.list, ({ request }) => {
    const query = readQuery(routes.receipts.list.query, request);
    return reply(routes.receipts.list, pageOf(listReceipts(current(), query), query));
  }),

  mock(
    routes.receipts.get,
    guarded(({ params }) => {
      const { id } = routes.receipts.get.params.parse(params);
      const data = current();
      return reply(routes.receipts.get, toReceipt(data, findReceipt(data, id)));
    }),
  ),

  mock(
    routes.receipts.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.receipts.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const receipt = createReceipt(data, body);
        record(data, 'receipt.created', 'receipt', receipt.id);
        return receipt;
      });
      await delay();
      return reply(routes.receipts.create, toReceipt(data, saved));
    }),
  ),

  mock(
    routes.receipts.allocate,
    guarded(async ({ request, params }) => {
      const { id } = routes.receipts.allocate.params.parse(params);
      const { version, allocations } = await readBody(routes.receipts.allocate.body, request);
      const data = current();
      const target = findReceipt(data, id);
      assertNotVoided(target);
      checkVersion(target.version, version);
      allocateReceipt(data, target, allocations);
      record(data, 'receipt.allocated', 'receipt', id);
      await delay();
      return reply(routes.receipts.allocate, toReceipt(data, target));
    }),
  ),

  mock(
    routes.receipts.void,
    guarded(async ({ request, params }) => {
      const { id } = routes.receipts.void.params.parse(params);
      const { version, ...input } = await readBody(routes.receipts.void.body, request);
      const data = current();
      const target = findReceipt(data, id);
      assertNotVoided(target);
      checkVersion(target.version, version);
      // Step 28c: a COD receipt a posted courier payout took to the bank (receipt_paid_out)
      assertReceiptNotPaidOut(data, id);
      transaction(data, () => {
        voidReceipt(data, target, input);
        record(data, 'receipt.voided', 'receipt', id);
      });
      await delay();
      return reply(routes.receipts.void, toReceipt(data, target));
    }),
  ),

  // Sales returns, credit notes, refunds and the sales returns account (step 15d). Like the
  // invoices: every save that also posts, and every void, runs in a transaction().

  mock(routes.salesReturns.list, ({ request }) => {
    const query = readQuery(routes.salesReturns.list.query, request);
    return reply(routes.salesReturns.list, pageOf(listReturns(current(), query), query));
  }),

  mock(
    routes.salesReturns.get,
    guarded(({ params }) => {
      const { id } = routes.salesReturns.get.params.parse(params);
      const data = current();
      return reply(routes.salesReturns.get, toReturn(data, findReturn(data, id)));
    }),
  ),

  mock(
    routes.salesReturns.create,
    guarded(async ({ request }) => {
      const { post, ...input } = await readBody(routes.salesReturns.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = saveReturn(data, input);
        record(data, 'sales_return.created', 'sales_return', draft.id);
        if (post) postReturnAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.salesReturns.create, toReturn(data, saved));
    }),
  ),

  mock(
    routes.salesReturns.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.salesReturns.update.params.parse(params);
      const { post, version, ...input } = await readBody(routes.salesReturns.update.body, request);
      const data = current();
      const target = findReturn(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = saveReturn(data, input, target);
        record(data, 'sales_return.updated', 'sales_return', id);
        if (post) postReturnAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.salesReturns.update, toReturn(data, saved));
    }),
  ),

  mock(
    routes.salesReturns.remove,
    guarded(({ request, params }) => {
      const { id } = routes.salesReturns.remove.params.parse(params);
      const { version } = readQuery(routes.salesReturns.remove.query, request);
      const data = current();
      const target = findReturn(data, id);
      checkVersion(target.version, version);
      removeReturn(data, target);
      record(data, 'sales_return.deleted', 'sales_return', id);
      return reply(routes.salesReturns.remove, undefined);
    }),
  ),

  mock(
    routes.salesReturns.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.salesReturns.post.params.parse(params);
      const { version } = await readBody(routes.salesReturns.post.body, request);
      const data = current();
      const target = findReturn(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        postReturnAndRecord(data, target);
      });
      return reply(routes.salesReturns.post, toReturn(data, target));
    }),
  ),

  mock(routes.creditNotes.list, ({ request }) => {
    const query = readQuery(routes.creditNotes.list.query, request);
    return reply(routes.creditNotes.list, pageOf(listCreditNotes(current(), query), query));
  }),

  mock(
    routes.creditNotes.get,
    guarded(({ params }) => {
      const { id } = routes.creditNotes.get.params.parse(params);
      const data = current();
      return reply(routes.creditNotes.get, toCreditNote(data, findCreditNote(data, id)));
    }),
  ),

  mock(
    routes.creditNotes.create,
    guarded(async ({ request }) => {
      const { post, ...input } = await readBody(routes.creditNotes.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = saveCreditNote(data, input);
        record(data, 'credit_note.created', 'credit_note', draft.id);
        if (post) postCreditNoteAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.creditNotes.create, toCreditNote(data, saved));
    }),
  ),

  mock(
    routes.creditNotes.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.creditNotes.update.params.parse(params);
      const { post, version, ...input } = await readBody(routes.creditNotes.update.body, request);
      const data = current();
      const target = findCreditNote(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = saveCreditNote(data, input, target);
        record(data, 'credit_note.updated', 'credit_note', id);
        if (post) postCreditNoteAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.creditNotes.update, toCreditNote(data, saved));
    }),
  ),

  mock(
    routes.creditNotes.remove,
    guarded(({ request, params }) => {
      const { id } = routes.creditNotes.remove.params.parse(params);
      const { version } = readQuery(routes.creditNotes.remove.query, request);
      const data = current();
      const target = findCreditNote(data, id);
      checkVersion(target.version, version);
      removeCreditNote(data, target);
      record(data, 'credit_note.deleted', 'credit_note', id);
      return reply(routes.creditNotes.remove, undefined);
    }),
  ),

  mock(
    routes.creditNotes.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.creditNotes.post.params.parse(params);
      const { version } = await readBody(routes.creditNotes.post.body, request);
      const data = current();
      const target = findCreditNote(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        postCreditNoteAndRecord(data, target);
      });
      return reply(routes.creditNotes.post, toCreditNote(data, target));
    }),
  ),

  mock(
    routes.creditNotes.allocate,
    guarded(async ({ request, params }) => {
      const { id } = routes.creditNotes.allocate.params.parse(params);
      const { version, allocations } = await readBody(routes.creditNotes.allocate.body, request);
      const data = current();
      const target = findCreditNote(data, id);
      assertCreditNotePosted(target);
      checkVersion(target.version, version);
      allocateCreditNote(data, target, allocations);
      record(data, 'credit_note.allocated', 'credit_note', id);
      await delay();
      return reply(routes.creditNotes.allocate, toCreditNote(data, target));
    }),
  ),

  mock(routes.refunds.list, ({ request }) => {
    const query = readQuery(routes.refunds.list.query, request);
    return reply(routes.refunds.list, pageOf(listRefunds(current(), query), query));
  }),

  mock(
    routes.refunds.get,
    guarded(({ params }) => {
      const { id } = routes.refunds.get.params.parse(params);
      return reply(routes.refunds.get, findRefund(current(), id));
    }),
  ),

  mock(
    routes.refunds.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.refunds.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const refund = createRefund(data, body);
        record(data, 'refund.created', 'refund', refund.id);
        return refund;
      });
      await delay();
      return reply(routes.refunds.create, saved);
    }),
  ),

  mock(
    routes.refunds.void,
    guarded(async ({ request, params }) => {
      const { id } = routes.refunds.void.params.parse(params);
      const { version, ...input } = await readBody(routes.refunds.void.body, request);
      const data = current();
      const target = findRefund(data, id);
      assertRefundNotVoided(target);
      checkVersion(target.version, version);
      transaction(data, () => {
        voidRefund(data, target, input);
        record(data, 'refund.voided', 'refund', id);
      });
      await delay();
      return reply(routes.refunds.void, target);
    }),
  ),

  mock(routes.salesAccounts.get, () => reply(routes.salesAccounts.get, current().salesAccounts)),

  mock(
    routes.salesAccounts.update,
    guarded(async ({ request }) => {
      const { returns } = await readBody(routes.salesAccounts.update.body, request);
      const data = current();
      // The API's rule: an active income ledger; empty = the Sales account itself
      if (returns !== null) {
        const account = data.accounts.find((row) => row.id === returns);
        if (account?.type !== 'income' || account.isGroup || account.archivedAt !== null) {
          throw new MockProblem(409, 'sales_account_invalid', {
            returns: ['sales_account_invalid'],
          });
        }
      }
      const before = data.salesAccounts.returns;
      data.salesAccounts = { returns };
      record(
        data,
        'sales_accounts.changed',
        'workspace',
        crypto.randomUUID(),
        diff(
          { returns: codeOf(data.accounts, before) },
          { returns: codeOf(data.accounts, returns) },
        ),
      );
      return reply(routes.salesAccounts.update, data.salesAccounts);
    }),
  ),
  // --- Step 16: PDFs, emails and share links (document-output-data.ts) ---------------------------
  // The API asks for the send permission on the four routes that send; the mock signs in as the
  // owner, who has it, so it checks nothing.

  mock(
    routes.documentOutput.file,
    guarded(async ({ request, params }) => {
      const { kind, id } = routes.documentOutput.file.params.parse(params);
      const { language } = await readBody(routes.documentOutput.file.body, request);
      return reply(
        routes.documentOutput.file,
        toDocumentFile(requestFile(current(), kind, id, language)),
      );
    }),
  ),

  mock(
    routes.documentOutput.getFile,
    guarded(({ params }) => {
      const { kind, id, fileId } = routes.documentOutput.getFile.params.parse(params);
      return reply(
        routes.documentOutput.getFile,
        toDocumentFile(findFile(current(), kind, id, fileId)),
      );
    }),
  ),

  mock(
    routes.documentOutput.emailDraft,
    guarded(({ request, params }) => {
      const { kind, id } = routes.documentOutput.emailDraft.params.parse(params);
      const { language } = readQuery(routes.documentOutput.emailDraft.query, request);
      return reply(routes.documentOutput.emailDraft, emailDraft(current(), kind, id, language));
    }),
  ),

  mock(
    routes.documentOutput.emails,
    guarded(({ params }) => {
      const { kind, id } = routes.documentOutput.emails.params.parse(params);
      const items = current().documentOutput.emails.filter(
        (email) => email.kind === kind && email.documentId === id,
      );
      return reply(routes.documentOutput.emails, { items: items.map(toDocumentEmail) });
    }),
  ),

  mock(
    routes.documentOutput.sendEmail,
    guarded(async ({ request, params }) => {
      const { kind, id } = routes.documentOutput.sendEmail.params.parse(params);
      const body = await readBody(routes.documentOutput.sendEmail.body, request);
      return reply(
        routes.documentOutput.sendEmail,
        toDocumentEmail(sendEmail(current(), kind, id, body)),
      );
    }),
  ),

  mock(
    routes.documentOutput.shares,
    guarded(({ params }) => {
      const { kind, id } = routes.documentOutput.shares.params.parse(params);
      const items = current().documentOutput.shares.filter(
        (share) => share.kind === kind && share.documentId === id,
      );
      return reply(routes.documentOutput.shares, { items: items.map(toDocumentShare) });
    }),
  ),

  mock(
    routes.documentOutput.createShare,
    guarded(async ({ request, params }) => {
      const { kind, id } = routes.documentOutput.createShare.params.parse(params);
      const { language } = await readBody(routes.documentOutput.createShare.body, request);
      return reply(routes.documentOutput.createShare, createShare(current(), kind, id, language));
    }),
  ),

  mock(
    routes.documentOutput.revokeShare,
    guarded(({ params }) => {
      const { kind, id, shareId } = routes.documentOutput.revokeShare.params.parse(params);
      revokeShare(current(), kind, id, shareId);
      return reply(routes.documentOutput.revokeShare, undefined);
    }),
  ),

  // No login: the customer opens the link. The mock answers its demo links in the first
  // workspace (document-output-data.ts says why it cannot answer a link made in the dialog).
  mock(
    routes.publicDocuments.get,
    guarded(async ({ params }) => {
      const { token } = routes.publicDocuments.get.params.parse(params);
      const shared = publicDocument(dataOf(WORKSPACES[0]), token);
      await delay();
      return reply(routes.publicDocuments.get, shared);
    }),
  ),

  // ---------------------------------------------------------------------------------------------
  // Suppliers, approvals and requisitions (step 17a)

  mock(routes.suppliers.list, async ({ request }) => {
    const query = readQuery(routes.suppliers.list.query, request);
    const data = current();
    const page = pageOf(listSuppliers(data, query), query);
    if (query.cursor !== undefined) await delay(300);
    return reply(routes.suppliers.list, {
      items: page.items.map((item) => supplierSummaryOf(data, item)),
      nextCursor: page.nextCursor,
    });
  }),

  mock(
    routes.suppliers.get,
    guarded(({ params }) => {
      const { id } = routes.suppliers.get.params.parse(params);
      const data = current();
      return reply(routes.suppliers.get, toSupplier(data, findSupplier(data, id)));
    }),
  ),

  mock(
    routes.suppliers.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.suppliers.create.body, request);
      const data = current();
      const saved = saveSupplier(data, body);
      data.suppliers.suppliers.push(saved);
      record(
        data,
        'supplier.created',
        'supplier',
        saved.id,
        diff({}, { code: saved.code, name: saved.name }),
      );
      await delay();
      return reply(routes.suppliers.create, toSupplier(data, saved));
    }),
  ),

  mock(
    routes.suppliers.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.suppliers.update.params.parse(params);
      const { version, ...body } = await readBody(routes.suppliers.update.body, request);
      const data = current();
      const target = findSupplier(data, id);
      checkVersion(target.version, version);
      const saved = saveSupplier(data, body, target);
      data.suppliers.suppliers = data.suppliers.suppliers.map((item) =>
        item.id === id ? saved : item,
      );
      // The journal's lines and the customer side show the new name
      refreshPartyRefs(data, saved);
      copyToCustomer(data, saved);
      record(
        data,
        'supplier.updated',
        'supplier',
        id,
        diff(
          { code: target.code, name: target.name, paymentTermsDays: target.paymentTermsDays },
          { code: saved.code, name: saved.name, paymentTermsDays: saved.paymentTermsDays },
        ),
      );
      await delay();
      return reply(routes.suppliers.update, toSupplier(data, saved));
    }),
  ),

  // "Make supplier too" on a customer's page
  mock(
    routes.suppliers.fromCustomer,
    guarded(async ({ request, params }) => {
      const { id } = routes.suppliers.fromCustomer.params.parse(params);
      const { version } = await readBody(routes.suppliers.fromCustomer.body, request);
      const data = current();
      const target = findCustomer(data.sales, id);
      checkVersion(target.version, version);
      const created = makeSupplier(data, target);
      record(
        data,
        'supplier.created',
        'supplier',
        id,
        diff({}, { code: created.code, name: created.name }),
      );
      return reply(routes.suppliers.fromCustomer, toSupplier(data, created));
    }),
  ),

  ...(['archive', 'restore'] as const).map((action) =>
    mock(
      routes.suppliers[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.suppliers[action].params.parse(params);
        const { version } = await readBody(routes.suppliers[action].body, request);
        const data = current();
        const target = findSupplier(data, id);
        checkVersion(target.version, version);
        if ((target.archivedAt !== null) !== (action === 'archive')) {
          Object.assign(target, {
            archivedAt: action === 'archive' ? new Date().toISOString() : null,
            version: version + 1,
            updatedAt: new Date().toISOString(),
          });
          copyToCustomer(data, target);
          record(
            data,
            action === 'archive' ? 'supplier.archived' : 'supplier.restored',
            'supplier',
            id,
          );
        }
        return reply(routes.suppliers[action], toSupplier(data, target));
      }),
    ),
  ),

  mock(
    routes.suppliers.remove,
    guarded(({ request, params }) => {
      const { id } = routes.suppliers.remove.params.parse(params);
      const { version } = readQuery(routes.suppliers.remove.query, request);
      const data = current();
      const target = findSupplier(data, id);
      checkVersion(target.version, version);
      removeSupplier(data, target);
      record(
        data,
        'supplier.deleted',
        'supplier',
        id,
        diff({ code: target.code, name: target.name }, { code: null, name: null }),
      );
      return reply(routes.suppliers.remove, undefined);
    }),
  ),

  mock(
    routes.suppliers.statement,
    guarded(({ request, params }) => {
      const { id } = routes.suppliers.statement.params.parse(params);
      const query = readQuery(routes.suppliers.statement.query, request);
      return reply(routes.suppliers.statement, statementOf(current(), id, query, 'supplier'));
    }),
  ),

  mock(routes.supplierGroups.list, () => {
    const data = current();
    return reply(routes.supplierGroups.list, {
      items: data.suppliers.groups
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((item) => toSupplierGroup(data, item)),
    });
  }),

  mock(
    routes.supplierGroups.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.supplierGroups.create.body, request);
      const data = current();
      assertSupplierGroupNameFree(data, body.name);
      const created = {
        id: crypto.randomUUID(),
        name: body.name,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      data.suppliers.groups.push(created);
      record(data, 'supplier_group.created', 'supplier_group', created.id, {
        name: { from: null, to: created.name },
      });
      return reply(routes.supplierGroups.create, toSupplierGroup(data, created));
    }),
  ),

  mock(
    routes.supplierGroups.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.supplierGroups.update.params.parse(params);
      const { version, name } = await readBody(routes.supplierGroups.update.body, request);
      const data = current();
      const target = findSupplierGroup(data, id);
      checkVersion(target.version, version);
      assertSupplierGroupNameFree(data, name, id);
      const before = target.name;
      Object.assign(target, { name, version: version + 1, updatedAt: new Date().toISOString() });
      record(
        data,
        'supplier_group.updated',
        'supplier_group',
        id,
        diff({ name: before }, { name }),
      );
      return reply(routes.supplierGroups.update, toSupplierGroup(data, target));
    }),
  ),

  mock(
    routes.supplierGroups.remove,
    guarded(({ request, params }) => {
      const { id } = routes.supplierGroups.remove.params.parse(params);
      const { version } = readQuery(routes.supplierGroups.remove.query, request);
      const data = current();
      const target = findSupplierGroup(data, id);
      checkVersion(target.version, version);
      // Archived suppliers count too (the API's parties_supplier_group_fk)
      if (data.suppliers.suppliers.some((item) => item.groupId === id)) {
        throw new MockProblem(409, 'supplier_group_in_use');
      }
      data.suppliers.groups = data.suppliers.groups.filter((item) => item.id !== id);
      record(data, 'supplier_group.deleted', 'supplier_group', id, {
        name: { from: target.name, to: null },
      });
      return reply(routes.supplierGroups.remove, undefined);
    }),
  ),

  // One card per kind of document, in the contract's order (step 17b adds purchase orders)
  mock(routes.approvalRules.list, () =>
    reply(routes.approvalRules.list, {
      items: APPROVAL_DOCUMENTS.map((document) => toRule(current(), document)),
    }),
  ),

  mock(
    routes.approvalRules.update,
    guarded(async ({ request, params }) => {
      const { document } = routes.approvalRules.update.params.parse(params);
      const body = await readBody(routes.approvalRules.update.body, request);
      const data = current();
      const before = describeLevels(toRule(data, document));
      const saved = saveRule(data, document, body);
      record(data, 'approval_rules.changed', 'workspace', workspace.tenantId, {
        [document]: { from: before, to: describeLevels(saved) },
      });
      return reply(routes.approvalRules.update, saved);
    }),
  ),

  mock(routes.approvals.waiting, ({ request }) => {
    const query = readQuery(routes.approvals.waiting.query, request);
    return reply(routes.approvals.waiting, pageOf(waitingList(current()), query));
  }),

  mock(routes.approvals.waitingCount, () =>
    reply(routes.approvals.waitingCount, { count: waitingList(current()).length }),
  ),

  ...(['approve', 'reject'] as const).map((action) =>
    mock(
      routes.approvals[action],
      guarded(async ({ request, params }) => {
        const { document, id } = routes.approvals[action].params.parse(params);
        const body = await readBody(routes.approvals[action].body, request);
        const data = current();
        const decision = action === 'approve' ? 'approved' : 'rejected';
        // Step 17c: the last approval of a bill or a payment posts it; a refused posting (a closed
        // period) fails the approval and leaves the round as it was, like the API's transaction
        transaction(data, () => {
          const { step, count } = decide(data, document, id, decision, body);
          record(
            data,
            action === 'approve' ? 'approval.approved' : 'approval.rejected',
            document,
            id,
            diff(
              {},
              {
                step: `${String(step.position)} of ${String(count)}`,
                role: step.role.name,
                comment: body.comment,
              },
            ),
          );
        });
        await delay();
        return reply(routes.approvals[action], undefined);
      }),
    ),
  ),

  mock(routes.requisitions.list, ({ request }) => {
    const query = readQuery(routes.requisitions.list.query, request);
    const data = current();
    const page = pageOf(listRequisitions(data, query), query);
    return reply(routes.requisitions.list, {
      items: page.items.map((item) => requisitionSummaryOf(data, item)),
      nextCursor: page.nextCursor,
    });
  }),

  mock(
    routes.requisitions.get,
    guarded(({ params }) => {
      const { id } = routes.requisitions.get.params.parse(params);
      const data = current();
      return reply(routes.requisitions.get, toRequisition(data, findRequisition(data, id)));
    }),
  ),

  mock(
    routes.requisitions.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.requisitions.create.body, request);
      const data = current();
      const created = saveRequisition(data, body);
      record(
        data,
        'requisition.created',
        'requisition',
        created.id,
        diff({}, { number: created.number, amount: created.amount }),
      );
      await delay();
      return reply(routes.requisitions.create, toRequisition(data, created));
    }),
  ),

  mock(
    routes.requisitions.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.requisitions.update.params.parse(params);
      const { version, ...body } = await readBody(routes.requisitions.update.body, request);
      const data = current();
      const target = findRequisition(data, id);
      checkVersion(target.version, version);
      const before = target.amount;
      saveRequisition(data, body, target);
      record(
        data,
        'requisition.updated',
        'requisition',
        id,
        diff({ amount: before }, { amount: target.amount }),
      );
      await delay();
      return reply(routes.requisitions.update, toRequisition(data, target));
    }),
  ),

  mock(
    routes.requisitions.remove,
    guarded(({ request, params }) => {
      const { id } = routes.requisitions.remove.params.parse(params);
      const { version } = readQuery(routes.requisitions.remove.query, request);
      const data = current();
      const target = findRequisition(data, id);
      checkVersion(target.version, version);
      removeRequisition(data, target);
      record(
        data,
        'requisition.deleted',
        'requisition',
        id,
        diff({ number: target.number }, { number: null }),
      );
      return reply(routes.requisitions.remove, undefined);
    }),
  ),

  mock(
    routes.requisitions.submit,
    guarded(async ({ request, params }) => {
      const { id } = routes.requisitions.submit.params.parse(params);
      const { version } = await readBody(routes.requisitions.submit.body, request);
      const data = current();
      const target = findRequisition(data, id);
      checkVersion(target.version, version);
      const steps = submitRequisition(data, target);
      record(
        data,
        'approval.submitted',
        'requisition',
        id,
        diff({}, { amount: target.amount, steps, status: target.status }),
      );
      await delay();
      return reply(routes.requisitions.submit, toRequisition(data, target));
    }),
  ),

  mock(
    routes.requisitions.reopen,
    guarded(async ({ request, params }) => {
      const { id } = routes.requisitions.reopen.params.parse(params);
      const { version } = await readBody(routes.requisitions.reopen.body, request);
      const data = current();
      const target = findRequisition(data, id);
      checkVersion(target.version, version);
      const before = target.status;
      reopenRequisition(data, target);
      record(
        data,
        'approval.reopened',
        'requisition',
        id,
        diff({ status: before }, { status: target.status }),
      );
      return reply(routes.requisitions.reopen, toRequisition(data, target));
    }),
  ),

  mock(
    routes.requisitions.cancel,
    guarded(async ({ request, params }) => {
      const { id } = routes.requisitions.cancel.params.parse(params);
      const { version } = await readBody(routes.requisitions.cancel.body, request);
      const data = current();
      const target = findRequisition(data, id);
      checkVersion(target.version, version);
      const before = target.status;
      cancelRequisition(data, target);
      record(
        data,
        'requisition.cancelled',
        'requisition',
        id,
        diff({ status: before }, { status: target.status }),
      );
      return reply(routes.requisitions.cancel, toRequisition(data, target));
    }),
  ),

  mock(
    routes.purchaseCosts.lookup,
    guarded(async ({ request }) => {
      const body = await readBody(routes.purchaseCosts.lookup.body, request);
      return reply(routes.purchaseCosts.lookup, lookupCosts(current(), body));
    }),
  ),

  // ---------------------------------------------------------------------------------------------
  // Purchase orders and goods receipts (step 17b)

  mock(
    routes.requisitions.close,
    guarded(async ({ request, params }) => {
      const { id } = routes.requisitions.close.params.parse(params);
      const { version } = await readBody(routes.requisitions.close.body, request);
      const data = current();
      const target = findRequisition(data, id);
      checkVersion(target.version, version);
      closeRequisition(data, target);
      record(
        data,
        'requisition.closed',
        'requisition',
        id,
        diff({ status: 'approved' }, { status: target.status }),
      );
      return reply(routes.requisitions.close, toRequisition(data, target));
    }),
  ),

  mock(routes.requisitionLines.open, ({ request }) => {
    const { limit, cursor, ...query } = readQuery(routes.requisitionLines.open.query, request);
    return reply(
      routes.requisitionLines.open,
      pageOf(openLines(current(), query), { limit, cursor }),
    );
  }),

  mock(routes.purchaseOrders.list, ({ request }) => {
    const query = readQuery(routes.purchaseOrders.list.query, request);
    const page = pageOf(listPurchaseOrders(current(), query), query);
    return reply(routes.purchaseOrders.list, {
      items: page.items.map(purchaseOrderSummaryOf),
      nextCursor: page.nextCursor,
    });
  }),

  mock(
    routes.purchaseOrders.get,
    guarded(({ params }) => {
      const { id } = routes.purchaseOrders.get.params.parse(params);
      const data = current();
      return reply(routes.purchaseOrders.get, toPurchaseOrder(data, findPurchaseOrder(data, id)));
    }),
  ),

  mock(
    routes.purchaseOrders.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.purchaseOrders.create.body, request);
      const data = current();
      const created = savePurchaseOrder(data, body);
      record(
        data,
        'purchase_order.created',
        'purchase_order',
        created.id,
        diff({}, { supplier: created.supplier.name, total: created.total }),
      );
      await delay();
      return reply(routes.purchaseOrders.create, toPurchaseOrder(data, created));
    }),
  ),

  mock(
    routes.purchaseOrders.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.purchaseOrders.update.params.parse(params);
      const { version, ...body } = await readBody(routes.purchaseOrders.update.body, request);
      const data = current();
      const target = findPurchaseOrder(data, id);
      checkVersion(target.version, version);
      const before = { supplier: target.supplier.name, total: target.total };
      savePurchaseOrder(data, body, target);
      record(
        data,
        'purchase_order.updated',
        'purchase_order',
        id,
        diff(before, { supplier: target.supplier.name, total: target.total }),
      );
      await delay();
      return reply(routes.purchaseOrders.update, toPurchaseOrder(data, target));
    }),
  ),

  mock(
    routes.purchaseOrders.remove,
    guarded(({ request, params }) => {
      const { id } = routes.purchaseOrders.remove.params.parse(params);
      const { version } = readQuery(routes.purchaseOrders.remove.query, request);
      const data = current();
      const target = findPurchaseOrder(data, id);
      checkVersion(target.version, version);
      removePurchaseOrder(data, target);
      record(
        data,
        'purchase_order.deleted',
        'purchase_order',
        id,
        diff({ supplier: target.supplier.name }, { supplier: null }),
      );
      return reply(routes.purchaseOrders.remove, undefined);
    }),
  ),

  mock(
    routes.purchaseOrders.submit,
    guarded(async ({ request, params }) => {
      const { id } = routes.purchaseOrders.submit.params.parse(params);
      const { version } = await readBody(routes.purchaseOrders.submit.body, request);
      const data = current();
      const target = findPurchaseOrder(data, id);
      checkVersion(target.version, version);
      const steps = submitPurchaseOrder(data, target);
      record(
        data,
        'approval.submitted',
        'purchase_order',
        id,
        diff({}, { amount: target.total, steps, status: target.status }),
      );
      await delay();
      return reply(routes.purchaseOrders.submit, toPurchaseOrder(data, target));
    }),
  ),

  // Reopen, close and cancel: the same request, each with its own rule and audit row
  ...(['reopen', 'close', 'cancel'] as const).map((action) =>
    mock(
      routes.purchaseOrders[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.purchaseOrders[action].params.parse(params);
        const { version } = await readBody(routes.purchaseOrders[action].body, request);
        const data = current();
        const target = findPurchaseOrder(data, id);
        checkVersion(target.version, version);
        const before = target.status;
        const change = {
          reopen: () => {
            reopenPurchaseOrder(data, target);
            return 'approval.reopened' as const;
          },
          close: () => {
            closePurchaseOrder(data, target);
            return 'purchase_order.closed' as const;
          },
          cancel: () => {
            cancelPurchaseOrder(data, target);
            return 'purchase_order.cancelled' as const;
          },
        }[action];
        const auditAction = change();
        record(
          data,
          auditAction,
          'purchase_order',
          id,
          diff({ status: before }, { status: target.status }),
        );
        return reply(routes.purchaseOrders[action], toPurchaseOrder(data, target));
      }),
    ),
  ),

  mock(routes.goodsReceipts.list, ({ request }) => {
    const query = readQuery(routes.goodsReceipts.list.query, request);
    return reply(routes.goodsReceipts.list, pageOf(listGoodsReceipts(current(), query), query));
  }),

  mock(
    routes.goodsReceipts.get,
    guarded(({ params }) => {
      const { id } = routes.goodsReceipts.get.params.parse(params);
      const data = current();
      return reply(routes.goodsReceipts.get, toGoodsReceipt(data, findGoodsReceipt(data, id)));
    }),
  ),

  // "Post goods receipt" on a new form: saved and posted in one step, or nothing at all
  mock(
    routes.goodsReceipts.create,
    guarded(async ({ request }) => {
      const { post, orderId, ...input } = await readBody(routes.goodsReceipts.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = saveGoodsReceipt(data, orderId, input);
        record(data, 'goods_receipt.created', 'goods_receipt', draft.id);
        if (!post) return draft;
        postGoodsReceipt(data, draft);
        record(
          data,
          'goods_receipt.posted',
          'goods_receipt',
          draft.id,
          diff({}, { number: draft.number, entry: draft.entry?.number ?? null }),
        );
        return draft;
      });
      await delay();
      return reply(routes.goodsReceipts.create, toGoodsReceipt(data, saved));
    }),
  ),

  // The edit form sends no order: a receipt keeps its own (decision 20)
  mock(
    routes.goodsReceipts.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.goodsReceipts.update.params.parse(params);
      const { post, version, ...input } = await readBody(routes.goodsReceipts.update.body, request);
      const data = current();
      const target = findGoodsReceipt(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = saveGoodsReceipt(data, target.orderId, input, target);
        record(data, 'goods_receipt.updated', 'goods_receipt', id);
        if (!post) return draft;
        postGoodsReceipt(data, draft);
        record(
          data,
          'goods_receipt.posted',
          'goods_receipt',
          id,
          diff({}, { number: draft.number, entry: draft.entry?.number ?? null }),
        );
        return draft;
      });
      await delay();
      return reply(routes.goodsReceipts.update, toGoodsReceipt(data, saved));
    }),
  ),

  mock(
    routes.goodsReceipts.remove,
    guarded(({ request, params }) => {
      const { id } = routes.goodsReceipts.remove.params.parse(params);
      const { version } = readQuery(routes.goodsReceipts.remove.query, request);
      const data = current();
      const target = findGoodsReceipt(data, id);
      checkVersion(target.version, version);
      removeGoodsReceipt(data, target);
      record(data, 'goods_receipt.deleted', 'goods_receipt', id);
      return reply(routes.goodsReceipts.remove, undefined);
    }),
  ),

  mock(
    routes.goodsReceipts.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.goodsReceipts.post.params.parse(params);
      const { version } = await readBody(routes.goodsReceipts.post.body, request);
      const data = current();
      const target = findGoodsReceipt(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        postGoodsReceipt(data, target);
        record(
          data,
          'goods_receipt.posted',
          'goods_receipt',
          id,
          diff({}, { number: target.number, entry: target.entry?.number ?? null }),
        );
      });
      await delay();
      return reply(routes.goodsReceipts.post, toGoodsReceipt(data, target));
    }),
  ),
  // --- Step 17c: supplier bills, supplier payments and the purchase accounts (bill-data.ts) ------
  // A save that also submits runs in a transaction(), and so does every submit: the mock's Owner
  // is approved at once, so a submit posts, and a refused posting leaves no new draft behind and
  // an old one as it was, like the API's transaction.

  mock(routes.bills.list, ({ request }) => {
    const query = readQuery(routes.bills.list.query, request);
    return reply(routes.bills.list, pageOf(listBills(current(), query), query));
  }),

  mock(
    routes.bills.get,
    guarded(({ params }) => {
      const { id } = routes.bills.get.params.parse(params);
      const data = current();
      return reply(routes.bills.get, toBill(data, findBill(data, id)));
    }),
  ),

  mock(
    routes.bills.create,
    guarded(async ({ request }) => {
      const { submit, ...input } = await readBody(routes.bills.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = saveBill(data, input);
        record(data, 'bill.created', 'bill', draft.id, diff({}, billSnapshot(draft)));
        if (submit) submitBillAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.bills.create, toBill(data, saved));
    }),
  ),

  mock(
    routes.bills.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.bills.update.params.parse(params);
      const { submit, version, ...input } = await readBody(routes.bills.update.body, request);
      const data = current();
      const target = findBill(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = saveBill(data, input, target);
        record(data, 'bill.updated', 'bill', id, diff(billSnapshot(target), billSnapshot(draft)));
        if (submit) submitBillAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.bills.update, toBill(data, saved));
    }),
  ),

  mock(
    routes.bills.remove,
    guarded(({ request, params }) => {
      const { id } = routes.bills.remove.params.parse(params);
      const { version } = readQuery(routes.bills.remove.query, request);
      const data = current();
      const target = findBill(data, id);
      checkVersion(target.version, version);
      removeBill(data, target);
      const snapshot = billSnapshot(target);
      record(
        data,
        'bill.deleted',
        'bill',
        id,
        diff(snapshot, Object.fromEntries(Object.keys(snapshot).map((field) => [field, null]))),
      );
      return reply(routes.bills.remove, undefined);
    }),
  ),

  mock(
    routes.bills.submit,
    guarded(async ({ request, params }) => {
      const { id } = routes.bills.submit.params.parse(params);
      const { version } = await readBody(routes.bills.submit.body, request);
      const data = current();
      const target = findBill(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        submitBillAndRecord(data, target);
      });
      await delay();
      return reply(routes.bills.submit, toBill(data, target));
    }),
  ),

  // Reopen and cancel: the same request, each with its own rule and audit row
  ...(['reopen', 'cancel'] as const).map((action) =>
    mock(
      routes.bills[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.bills[action].params.parse(params);
        const { version } = await readBody(routes.bills[action].body, request);
        const data = current();
        const target = findBill(data, id);
        checkVersion(target.version, version);
        const before = target.status;
        if (action === 'reopen') reopenBill(data, target);
        else cancelBill(data, target);
        record(
          data,
          action === 'reopen' ? 'approval.reopened' : 'bill.cancelled',
          'bill',
          id,
          diff({ status: before }, { status: target.status }),
        );
        return reply(routes.bills[action], toBill(data, target));
      }),
    ),
  ),

  mock(routes.supplierPayments.list, ({ request }) => {
    const query = readQuery(routes.supplierPayments.list.query, request);
    return reply(routes.supplierPayments.list, pageOf(listPayments(current(), query), query));
  }),

  mock(
    routes.supplierPayments.get,
    guarded(({ params }) => {
      const { id } = routes.supplierPayments.get.params.parse(params);
      const data = current();
      return reply(routes.supplierPayments.get, toSupplierPayment(data, findPayment(data, id)));
    }),
  ),

  mock(
    routes.supplierPayments.create,
    guarded(async ({ request }) => {
      const { submit, ...input } = await readBody(routes.supplierPayments.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = savePayment(data, input);
        record(
          data,
          'supplier_payment.created',
          'supplier_payment',
          draft.id,
          diff({}, paymentSnapshot(draft)),
        );
        if (submit) submitPaymentAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.supplierPayments.create, toSupplierPayment(data, saved));
    }),
  ),

  mock(
    routes.supplierPayments.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.supplierPayments.update.params.parse(params);
      const { submit, version, ...input } = await readBody(
        routes.supplierPayments.update.body,
        request,
      );
      const data = current();
      const target = findPayment(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = savePayment(data, input, target);
        record(
          data,
          'supplier_payment.updated',
          'supplier_payment',
          id,
          diff(paymentSnapshot(target), paymentSnapshot(draft)),
        );
        if (submit) submitPaymentAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.supplierPayments.update, toSupplierPayment(data, saved));
    }),
  ),

  mock(
    routes.supplierPayments.remove,
    guarded(({ request, params }) => {
      const { id } = routes.supplierPayments.remove.params.parse(params);
      const { version } = readQuery(routes.supplierPayments.remove.query, request);
      const data = current();
      const target = findPayment(data, id);
      checkVersion(target.version, version);
      removePayment(data, target);
      const snapshot = paymentSnapshot(target);
      record(
        data,
        'supplier_payment.deleted',
        'supplier_payment',
        id,
        diff(snapshot, Object.fromEntries(Object.keys(snapshot).map((field) => [field, null]))),
      );
      return reply(routes.supplierPayments.remove, undefined);
    }),
  ),

  mock(
    routes.supplierPayments.submit,
    guarded(async ({ request, params }) => {
      const { id } = routes.supplierPayments.submit.params.parse(params);
      const { version } = await readBody(routes.supplierPayments.submit.body, request);
      const data = current();
      const target = findPayment(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        submitPaymentAndRecord(data, target);
      });
      await delay();
      return reply(routes.supplierPayments.submit, toSupplierPayment(data, target));
    }),
  ),

  ...(['reopen', 'cancel'] as const).map((action) =>
    mock(
      routes.supplierPayments[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.supplierPayments[action].params.parse(params);
        const { version } = await readBody(routes.supplierPayments[action].body, request);
        const data = current();
        const target = findPayment(data, id);
        checkVersion(target.version, version);
        const before = target.status;
        if (action === 'reopen') reopenPayment(data, target);
        else cancelPayment(data, target);
        record(
          data,
          action === 'reopen' ? 'approval.reopened' : 'supplier_payment.cancelled',
          'supplier_payment',
          id,
          diff({ status: before }, { status: target.status }),
        );
        return reply(routes.supplierPayments[action], toSupplierPayment(data, target));
      }),
    ),
  ),

  mock(
    routes.supplierPayments.allocate,
    guarded(async ({ request, params }) => {
      const { id } = routes.supplierPayments.allocate.params.parse(params);
      const { version, allocations } = await readBody(
        routes.supplierPayments.allocate.body,
        request,
      );
      const data = current();
      const target = findPayment(data, id);
      checkVersion(target.version, version);
      const before = paymentSummaryOf(data, target).applied;
      allocatePayment(data, target, allocations);
      record(
        data,
        'supplier_payment.allocated',
        'supplier_payment',
        id,
        diff({ applied: before }, { applied: paymentSummaryOf(data, target).applied }),
      );
      await delay();
      return reply(routes.supplierPayments.allocate, toSupplierPayment(data, target));
    }),
  ),

  mock(
    routes.supplierPayments.void,
    guarded(async ({ request, params }) => {
      const { id } = routes.supplierPayments.void.params.parse(params);
      const { version, ...input } = await readBody(routes.supplierPayments.void.body, request);
      const data = current();
      const target = findPayment(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        voidPayment(data, target, input);
        record(
          data,
          'supplier_payment.voided',
          'supplier_payment',
          id,
          diff(
            {},
            { date: input.date, reason: input.reason, reversal: target.voidEntry?.number ?? null },
          ),
        );
      });
      await delay();
      return reply(routes.supplierPayments.void, toSupplierPayment(data, target));
    }),
  ),

  // --- Step 17d: purchase returns, debit notes and supplier refunds (purchase-return-data.ts) -----
  // No approval (decision 5): "Post" posts. Like the sales returns of 15d, every save that also
  // posts, and every void, runs in a transaction().

  mock(routes.purchaseReturns.list, ({ request }) => {
    const query = readQuery(routes.purchaseReturns.list.query, request);
    return reply(routes.purchaseReturns.list, pageOf(listPurchaseReturns(current(), query), query));
  }),

  mock(
    routes.purchaseReturns.get,
    guarded(({ params }) => {
      const { id } = routes.purchaseReturns.get.params.parse(params);
      const data = current();
      return reply(
        routes.purchaseReturns.get,
        toPurchaseReturn(data, findPurchaseReturn(data, id)),
      );
    }),
  ),

  mock(
    routes.purchaseReturns.create,
    guarded(async ({ request }) => {
      const { post, ...input } = await readBody(routes.purchaseReturns.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = savePurchaseReturn(data, input);
        record(data, 'purchase_return.created', 'purchase_return', draft.id);
        if (post) postPurchaseReturnAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.purchaseReturns.create, toPurchaseReturn(data, saved));
    }),
  ),

  mock(
    routes.purchaseReturns.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.purchaseReturns.update.params.parse(params);
      const { post, version, ...input } = await readBody(
        routes.purchaseReturns.update.body,
        request,
      );
      const data = current();
      const target = findPurchaseReturn(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = savePurchaseReturn(data, input, target);
        record(data, 'purchase_return.updated', 'purchase_return', id);
        if (post) postPurchaseReturnAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.purchaseReturns.update, toPurchaseReturn(data, saved));
    }),
  ),

  mock(
    routes.purchaseReturns.remove,
    guarded(({ request, params }) => {
      const { id } = routes.purchaseReturns.remove.params.parse(params);
      const { version } = readQuery(routes.purchaseReturns.remove.query, request);
      const data = current();
      const target = findPurchaseReturn(data, id);
      checkVersion(target.version, version);
      removePurchaseReturn(data, target);
      record(data, 'purchase_return.deleted', 'purchase_return', id);
      return reply(routes.purchaseReturns.remove, undefined);
    }),
  ),

  mock(
    routes.purchaseReturns.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.purchaseReturns.post.params.parse(params);
      const { version } = await readBody(routes.purchaseReturns.post.body, request);
      const data = current();
      const target = findPurchaseReturn(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        postPurchaseReturnAndRecord(data, target);
      });
      return reply(routes.purchaseReturns.post, toPurchaseReturn(data, target));
    }),
  ),

  mock(routes.debitNotes.list, ({ request }) => {
    const query = readQuery(routes.debitNotes.list.query, request);
    return reply(routes.debitNotes.list, pageOf(listDebitNotes(current(), query), query));
  }),

  mock(
    routes.debitNotes.get,
    guarded(({ params }) => {
      const { id } = routes.debitNotes.get.params.parse(params);
      const data = current();
      return reply(routes.debitNotes.get, toDebitNote(data, findDebitNote(data, id)));
    }),
  ),

  mock(
    routes.debitNotes.create,
    guarded(async ({ request }) => {
      const { post, ...input } = await readBody(routes.debitNotes.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const draft = saveDebitNote(data, input);
        record(data, 'debit_note.created', 'debit_note', draft.id);
        if (post) postDebitNoteAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.debitNotes.create, toDebitNote(data, saved));
    }),
  ),

  mock(
    routes.debitNotes.update,
    guarded(async ({ request, params }) => {
      const { id } = routes.debitNotes.update.params.parse(params);
      const { post, version, ...input } = await readBody(routes.debitNotes.update.body, request);
      const data = current();
      const target = findDebitNote(data, id);
      checkVersion(target.version, version);
      const saved = transaction(data, () => {
        const draft = saveDebitNote(data, input, target);
        record(data, 'debit_note.updated', 'debit_note', id);
        if (post) postDebitNoteAndRecord(data, draft);
        return draft;
      });
      await delay();
      return reply(routes.debitNotes.update, toDebitNote(data, saved));
    }),
  ),

  mock(
    routes.debitNotes.remove,
    guarded(({ request, params }) => {
      const { id } = routes.debitNotes.remove.params.parse(params);
      const { version } = readQuery(routes.debitNotes.remove.query, request);
      const data = current();
      const target = findDebitNote(data, id);
      checkVersion(target.version, version);
      removeDebitNote(data, target);
      record(data, 'debit_note.deleted', 'debit_note', id);
      return reply(routes.debitNotes.remove, undefined);
    }),
  ),

  mock(
    routes.debitNotes.post,
    guarded(async ({ request, params }) => {
      const { id } = routes.debitNotes.post.params.parse(params);
      const { version } = await readBody(routes.debitNotes.post.body, request);
      const data = current();
      const target = findDebitNote(data, id);
      checkVersion(target.version, version);
      transaction(data, () => {
        postDebitNoteAndRecord(data, target);
      });
      return reply(routes.debitNotes.post, toDebitNote(data, target));
    }),
  ),

  mock(
    routes.debitNotes.allocate,
    guarded(async ({ request, params }) => {
      const { id } = routes.debitNotes.allocate.params.parse(params);
      const { version, allocations } = await readBody(routes.debitNotes.allocate.body, request);
      const data = current();
      const target = findDebitNote(data, id);
      assertDebitNotePosted(target);
      checkVersion(target.version, version);
      const before = toDebitNote(data, target).applied;
      allocateDebitNote(data, target, allocations);
      record(
        data,
        'debit_note.allocated',
        'debit_note',
        id,
        diff({ applied: before }, { applied: toDebitNote(data, target).applied }),
      );
      await delay();
      return reply(routes.debitNotes.allocate, toDebitNote(data, target));
    }),
  ),

  mock(routes.supplierRefunds.list, ({ request }) => {
    const query = readQuery(routes.supplierRefunds.list.query, request);
    return reply(routes.supplierRefunds.list, pageOf(listSupplierRefunds(current(), query), query));
  }),

  mock(
    routes.supplierRefunds.get,
    guarded(({ params }) => {
      const { id } = routes.supplierRefunds.get.params.parse(params);
      return reply(routes.supplierRefunds.get, findSupplierRefund(current(), id));
    }),
  ),

  mock(
    routes.supplierRefunds.create,
    guarded(async ({ request }) => {
      const body = await readBody(routes.supplierRefunds.create.body, request);
      const data = current();
      const saved = transaction(data, () => {
        const refund = createSupplierRefund(data, body);
        record(
          data,
          'supplier_refund.created',
          'supplier_refund',
          refund.id,
          diff(
            {},
            {
              number: refund.number,
              amount: refund.amount,
              source: refund.source.number,
              entry: refund.entry.number,
            },
          ),
        );
        return refund;
      });
      await delay();
      return reply(routes.supplierRefunds.create, saved);
    }),
  ),

  mock(
    routes.supplierRefunds.void,
    guarded(async ({ request, params }) => {
      const { id } = routes.supplierRefunds.void.params.parse(params);
      const { version, ...input } = await readBody(routes.supplierRefunds.void.body, request);
      const data = current();
      const target = findSupplierRefund(data, id);
      assertSupplierRefundNotVoided(target);
      checkVersion(target.version, version);
      transaction(data, () => {
        voidSupplierRefund(data, target, input);
        record(
          data,
          'supplier_refund.voided',
          'supplier_refund',
          id,
          diff(
            {},
            { date: input.date, reason: input.reason, reversal: target.voidEntry?.number ?? null },
          ),
        );
      });
      await delay();
      return reply(routes.supplierRefunds.void, target);
    }),
  ),

  mock(routes.purchaseAccounts.get, () =>
    reply(routes.purchaseAccounts.get, current().purchaseAccounts),
  ),

  mock(
    routes.purchaseAccounts.update,
    guarded(async ({ request }) => {
      const input = await readBody(routes.purchaseAccounts.update.body, request);
      const data = current();
      // The API's rule: an active expense ledger, under its own field
      const issues = (['priceDifference', 'services'] as const).flatMap((field) => {
        const id = input[field];
        if (id === null) return [];
        const account = data.accounts.find((row) => row.id === id);
        return account?.type === 'expense' && !account.isGroup && account.archivedAt === null
          ? []
          : [field];
      });
      if (issues.length > 0) {
        throw new MockProblem(
          409,
          'purchase_account_invalid',
          Object.fromEntries(issues.map((field) => [field, ['purchase_account_invalid']])),
        );
      }
      const before = data.purchaseAccounts;
      data.purchaseAccounts = { priceDifference: input.priceDifference, services: input.services };
      record(
        data,
        'purchase_accounts.changed',
        'workspace',
        workspace.tenantId,
        diff(
          {
            priceDifference: codeOf(data.accounts, before.priceDifference),
            services: codeOf(data.accounts, before.services),
          },
          {
            priceDifference: codeOf(data.accounts, input.priceDifference),
            services: codeOf(data.accounts, input.services),
          },
        ),
      );
      return reply(routes.purchaseAccounts.update, data.purchaseAccounts);
    }),
  ),

  // Step 18a: the device and its pulls (sync-data.ts). The mock's person is always the owner.
  mock(
    routes.sync.registerDevice,
    guarded(async ({ request }) => {
      const body = await readBody(routes.sync.registerDevice.body, request);
      const data = current();
      const { device, branchCode } = registerDevice(data, OWNER.id, body);
      keepSession(data, device.id, sessionId);
      // The API's audit row, for a new device only
      if (branchCode !== null) {
        record(data, 'device.registered', 'device', device.id, {
          name: { from: null, to: device.name },
          branch: { from: null, to: branchCode },
        });
      }
      return reply(routes.sync.registerDevice, device);
    }),
  ),

  mock(
    routes.sync.pull,
    guarded(({ request }) => {
      const query = readQuery(routes.sync.pull.query, request);
      const data = current();
      const page = pull(data, workspace.tenantId, OWNER.id, query);
      // The API writes the sign-in at the end of a pull; any page is close enough for the mock
      keepSession(data, query.deviceId, sessionId);
      return reply(routes.sync.pull, page);
    }),
  ),

  // Step 19b: the device's key, asked at every online opening. It follows the sign-in like a pull,
  // so a revoke after a reload still signs this browser out.
  mock(
    routes.sync.deviceKey,
    guarded(async ({ params }) => {
      const { id } = routes.sync.deviceKey.params.parse(params);
      const data = current();
      const key = await deviceKey(data, OWNER.id, id);
      keepSession(data, id, sessionId);
      return reply(routes.sync.deviceKey, key);
    }),
  ),

  // Step 18b: the commands a device saved offline (push-data.ts)
  mock(
    routes.sync.push,
    guarded(async ({ request }) => {
      const body = await readBody(routes.sync.push.body, request);
      const data = current();
      const answer = push(data, OWNER.id, body);
      keepSession(data, body.deviceId, sessionId);
      await delay();
      return reply(routes.sync.push, answer);
    }),
  ),

  // Step 18c: the device lists, rename, move and revoke (device-data.ts)
  mock(routes.devices.mine, () => reply(routes.devices.mine, { items: myDevices(current()) })),

  mock(routes.devices.list, async ({ request }) => {
    const query = readQuery(routes.devices.list.query, request);
    await delay();
    return reply(routes.devices.list, deviceList(current(), query));
  }),

  mock(
    routes.devices.rename,
    guarded(async ({ request, params }) => {
      const { id } = routes.devices.rename.params.parse(params);
      const body = await readBody(routes.devices.rename.body, request);
      await delay();
      return reply(routes.devices.rename, renameDevice(current(), id, body));
    }),
  ),

  mock(
    routes.devices.move,
    guarded(async ({ request, params }) => {
      const { id } = routes.devices.move.params.parse(params);
      const body = await readBody(routes.devices.move.body, request);
      await delay();
      return reply(routes.devices.move, moveDevice(current(), id, body));
    }),
  ),

  // A revoke of the device this browser uses ends its sign-in: the app's refresh after the wipe
  // then fails, and it signs out with the notice (local-session.ts's revoke())
  mock(
    routes.devices.revoke,
    guarded(async ({ params }) => {
      const { id } = routes.devices.revoke.params.parse(params);
      const { device, endsSession } = revokeDevice(current(), id, sessionId);
      if (endsSession) signedIn = false;
      await delay();
      return reply(routes.devices.revoke, device);
    }),
  ),

  // Step 20a: the POS registers (pos-data.ts). Reading needs no permission, like the API; the
  // mock's person is the owner, who has pos.register.manage and pos.sale.create.
  mock(routes.pos.listRegisters, async ({ request }) => {
    const query = readQuery(routes.pos.listRegisters.query, request);
    await delay();
    return reply(routes.pos.listRegisters, { items: listRegisters(current(), query) });
  }),

  mock(
    routes.pos.getRegister,
    guarded(({ params }) => {
      const { id } = routes.pos.getRegister.params.parse(params);
      const data = current();
      return reply(routes.pos.getRegister, toRegister(data, findRegister(data, id)));
    }),
  ),

  mock(
    routes.pos.createRegister,
    guarded(async ({ request }) => {
      const input = await readBody(routes.pos.createRegister.body, request);
      const data = current();
      const created = createRegister(data, input);
      record(
        data,
        'pos_register.created',
        'pos_register',
        created.id,
        diff({}, { code: created.code, ...registerSnapshot(data, created) }),
      );
      await delay();
      return reply(routes.pos.createRegister, toRegister(data, created));
    }),
  ),

  mock(
    routes.pos.updateRegister,
    guarded(async ({ request, params }) => {
      const { id } = routes.pos.updateRegister.params.parse(params);
      const { version, ...input } = await readBody(routes.pos.updateRegister.body, request);
      const data = current();
      const target = findRegister(data, id);
      checkVersion(target.version, version);
      const before = registerSnapshot(data, target);
      updateRegister(data, target, input);
      record(
        data,
        'pos_register.updated',
        'pos_register',
        id,
        diff(before, registerSnapshot(data, target)),
      );
      await delay();
      return reply(routes.pos.updateRegister, toRegister(data, target));
    }),
  ),

  ...(['archiveRegister', 'restoreRegister'] as const).map((action) =>
    mock(
      routes.pos[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.pos[action].params.parse(params);
        const { version } = await readBody(routes.pos[action].body, request);
        const data = current();
        const target = findRegister(data, id);
        checkVersion(target.version, version);
        const archived = action === 'archiveRegister';
        const changes = (target.archivedAt !== null) !== archived;
        setRegisterArchived(data, target, archived);
        if (changes) {
          record(
            data,
            archived ? 'pos_register.archived' : 'pos_register.restored',
            'pos_register',
            id,
          );
        }
        return reply(routes.pos[action], toRegister(data, target));
      }),
    ),
  ),

  // Decision 14: the device is the signed-in person's own and not revoked (the pull's check)
  mock(
    routes.pos.claimRegister,
    guarded(async ({ request, params }) => {
      const { id } = routes.pos.claimRegister.params.parse(params);
      const { deviceId } = await readBody(routes.pos.claimRegister.body, request);
      const data = current();
      const device = deviceFor(data, OWNER.id, deviceId);
      const target = findRegister(data, id);
      if (claimRegister(data, target, device)) {
        record(data, 'pos_register.claimed', 'pos_register', id, {
          device: { from: null, to: device.name },
        });
      }
      await delay();
      return reply(routes.pos.claimRegister, toRegister(data, target));
    }),
  ),

  mock(
    routes.pos.releaseRegister,
    guarded(async ({ request, params }) => {
      const { id } = routes.pos.releaseRegister.params.parse(params);
      const { deviceId } = await readBody(routes.pos.releaseRegister.body, request);
      const data = current();
      const device = deviceFor(data, OWNER.id, deviceId);
      const target = findRegister(data, id);
      if (releaseRegister(data, target, device)) {
        record(data, 'pos_register.released', 'pos_register', id, {
          device: { from: device.name, to: null },
        });
      }
      return reply(routes.pos.releaseRegister, toRegister(data, target));
    }),
  ),

  // The sales the devices pushed (push-data.ts writes them), and the lines that went below zero
  mock(routes.pos.listSales, async ({ request }) => {
    const query = readQuery(routes.pos.listSales.query, request);
    await delay();
    return reply(routes.pos.listSales, listSales(current(), query));
  }),

  mock(
    routes.pos.getSale,
    guarded(({ params }) => {
      const { id } = routes.pos.getSale.params.parse(params);
      const data = current();
      return reply(routes.pos.getSale, toPosSale(data, findSale(data, id)));
    }),
  ),

  mock(routes.pos.soldShort, async ({ request }) => {
    const query = readQuery(routes.pos.soldShort.query, request);
    await delay();
    return reply(routes.pos.soldShort, soldShortList(current(), query));
  }),

  // Step 20b: the pay in and pay out reasons (pos-shift-data.ts). Reading needs no permission,
  // like the API; the mock's owner has pos.register.manage.
  mock(routes.posShifts.listCashReasons, async ({ request }) => {
    const query = readQuery(routes.posShifts.listCashReasons.query, request);
    await delay();
    return reply(routes.posShifts.listCashReasons, {
      items: listCashReasons(current(), query),
    });
  }),

  mock(
    routes.posShifts.createCashReason,
    guarded(async ({ request }) => {
      const input = await readBody(routes.posShifts.createCashReason.body, request);
      const data = current();
      const created = createCashReason(data, input);
      record(
        data,
        'pos_cash_reason.created',
        'pos_cash_reason',
        created.id,
        diff({}, reasonSnapshot(data, created)),
      );
      await delay();
      return reply(routes.posShifts.createCashReason, created);
    }),
  ),

  mock(
    routes.posShifts.updateCashReason,
    guarded(async ({ request, params }) => {
      const { id } = routes.posShifts.updateCashReason.params.parse(params);
      const { version, ...input } = await readBody(routes.posShifts.updateCashReason.body, request);
      const data = current();
      const target = findCashReason(data, id);
      checkVersion(target.version, version);
      const before = reasonSnapshot(data, target);
      updateCashReason(data, target, input);
      record(
        data,
        'pos_cash_reason.updated',
        'pos_cash_reason',
        id,
        diff(before, reasonSnapshot(data, target)),
      );
      await delay();
      return reply(routes.posShifts.updateCashReason, target);
    }),
  ),

  ...(['archiveCashReason', 'restoreCashReason'] as const).map((action) =>
    mock(
      routes.posShifts[action],
      guarded(async ({ request, params }) => {
        const { id } = routes.posShifts[action].params.parse(params);
        const { version } = await readBody(routes.posShifts[action].body, request);
        const data = current();
        const target = findCashReason(data, id);
        checkVersion(target.version, version);
        const archived = action === 'archiveCashReason';
        const changes = (target.archivedAt !== null) !== archived;
        setReasonArchived(data, target, archived);
        if (changes) {
          record(
            data,
            archived ? 'pos_cash_reason.archived' : 'pos_cash_reason.restored',
            'pos_cash_reason',
            id,
          );
        }
        return reply(routes.posShifts[action], target);
      }),
    ),
  ),

  // The shifts the devices pushed (push-data.ts writes them). The mock's owner has
  // pos.shift.manage.
  mock(routes.posShifts.listShifts, async ({ request }) => {
    const query = readQuery(routes.posShifts.listShifts.query, request);
    await delay();
    return reply(routes.posShifts.listShifts, listShifts(current(), query));
  }),

  mock(
    routes.posShifts.getShift,
    guarded(({ params }) => {
      const { id } = routes.posShifts.getShift.params.parse(params);
      const data = current();
      return reply(routes.posShifts.getShift, toShift(data, findShift(data, id)));
    }),
  ),

  // Decision 11: a stuck shift, closed online. A close from its device that arrives later finds it
  // closed, and its count goes to the audit log only (push-data.ts).
  mock(
    routes.posShifts.closeWithoutCount,
    guarded(async ({ request, params }) => {
      const { id } = routes.posShifts.closeWithoutCount.params.parse(params);
      const { note } = await readBody(routes.posShifts.closeWithoutCount.body, request);
      const data = current();
      const target = findShift(data, id);
      const expected = closeWithoutCount(data, target, OWNER.id);
      record(
        data,
        'pos_shift.closed_without_count',
        'pos_shift',
        id,
        diff({}, { number: target.number, expected, note, by: 'manager' }),
      );
      await delay();
      return reply(routes.posShifts.closeWithoutCount, toShift(data, target));
    }),
  ),

  // Step 20c: the returns (pos-return-data.ts; push-data.ts writes them). A register's recent
  // sales and a sale by its receipt number are the cashier's (pos.sale.create, pos.return.create);
  // the list and the page need no permission, like the API. The mock's owner has all of them.
  mock(
    routes.posReturns.registerSales,
    guarded(async ({ request, params }) => {
      const { id } = routes.posReturns.registerSales.params.parse(params);
      const query = readQuery(routes.posReturns.registerSales.query, request);
      await delay();
      return reply(routes.posReturns.registerSales, registerSales(current(), id, query));
    }),
  ),

  mock(
    routes.posReturns.returnableSale,
    guarded(async ({ params }) => {
      const { number } = routes.posReturns.returnableSale.params.parse(params);
      await delay();
      return reply(routes.posReturns.returnableSale, returnableSale(current(), number));
    }),
  ),

  mock(routes.posReturns.listReturns, async ({ request }) => {
    const query = readQuery(routes.posReturns.listReturns.query, request);
    await delay();
    return reply(routes.posReturns.listReturns, listPosReturns(current(), query));
  }),

  mock(
    routes.posReturns.getReturn,
    guarded(({ params }) => {
      const { id } = routes.posReturns.getReturn.params.parse(params);
      const data = current();
      return reply(routes.posReturns.getReturn, toPosReturn(data, findPosReturn(data, id)));
    }),
  ),

  // --- Step 26g: the Storefront menu (storefront-data.ts) ---------------------------------------

  mock(
    routes.storefront.getSettings,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefront.getSettings, setupOf(data, workspace));
    }),
  ),

  mock(
    routes.storefront.createSettings,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefront.createSettings.body, request);
      return reply(routes.storefront.createSettings, createShop(data, workspace.tenantId, body));
    }),
  ),

  mock(
    routes.storefront.updateSettings,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefront.updateSettings.body, request);
      return reply(routes.storefront.updateSettings, updateShop(data, workspace.tenantId, body));
    }),
  ),

  mock(
    routes.storefront.launch,
    guarded(async ({ request }) => {
      const data = shopData();
      const { version } = await readBody(routes.storefront.launch.body, request);
      return reply(routes.storefront.launch, launchShop(data, workspace.tenantId, version));
    }),
  ),

  mock(
    routes.storefront.listCategories,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefront.listCategories, { items: categoryList(data) });
    }),
  ),

  mock(
    routes.storefront.createCategory,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefront.createCategory.body, request);
      return reply(routes.storefront.createCategory, createCategory(data, body));
    }),
  ),

  mock(
    routes.storefront.updateCategory,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.updateCategory.params.parse(params);
      const body = await readBody(routes.storefront.updateCategory.body, request);
      return reply(routes.storefront.updateCategory, updateCategory(data, id, body));
    }),
  ),

  mock(
    routes.storefront.moveCategory,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.moveCategory.params.parse(params);
      const { direction, version } = await readBody(routes.storefront.moveCategory.body, request);
      return reply(routes.storefront.moveCategory, {
        items: moveCategory(data, id, direction, version),
      });
    }),
  ),

  mock(
    routes.storefront.deleteCategory,
    guarded(({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.deleteCategory.params.parse(params);
      const { version } = readQuery(routes.storefront.deleteCategory.query, request);
      removeCategory(data, id, version);
      return reply(routes.storefront.deleteCategory, undefined);
    }),
  ),

  // A photo goes up like the logo: an upload address in the mock's storage, then "complete". The
  // pretend job answers MOCK_PREPARE_MS later (storefront-data.ts)
  mock(
    routes.storefront.createUpload,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefront.createUpload.body, request);
      const id = startUpload(data, body);
      return reply(routes.storefront.createUpload, {
        image: { id, status: 'uploading' },
        upload: {
          method: 'PUT',
          url: `${MOCK_STORAGE}/storefront/${id}`,
          headers: { 'content-type': body.contentType },
          expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
        },
      });
    }),
  ),

  // Storage, not a contract route (like the logo's PUT above)
  http.put(`${MOCK_STORAGE}/storefront/:id`, async ({ request, params }) => {
    const id = typeof params.id === 'string' ? params.id : '';
    if (!(await receivePhoto(current(), id, await request.blob()))) {
      return new HttpResponse(null, { status: 404 });
    }
    await delay(400);
    return new HttpResponse(null, { status: 200 });
  }),

  mock(
    routes.storefront.completeUpload,
    guarded(({ params }) => {
      const data = shopData();
      const { id } = routes.storefront.completeUpload.params.parse(params);
      return reply(routes.storefront.completeUpload, completeUpload(data, id));
    }),
  ),

  mock(
    routes.storefront.getUpload,
    guarded(({ params }) => {
      const data = shopData();
      const { id } = routes.storefront.getUpload.params.parse(params);
      return reply(routes.storefront.getUpload, uploadState(data, id));
    }),
  ),

  mock(
    routes.storefront.listListings,
    guarded(async ({ request }) => {
      const data = shopData();
      const query = readQuery(routes.storefront.listListings.query, request);
      await delay();
      return reply(routes.storefront.listListings, listingPage(data, query));
    }),
  ),

  mock(
    routes.storefront.listCandidates,
    guarded(async ({ request }) => {
      const data = shopData();
      const query = readQuery(routes.storefront.listCandidates.query, request);
      await delay();
      return reply(routes.storefront.listCandidates, candidatePage(data, query));
    }),
  ),

  mock(
    routes.storefront.createListing,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefront.createListing.body, request);
      return reply(routes.storefront.createListing, createListing(data, body));
    }),
  ),

  // Step 32: many products at once. Before getListing: MSW takes the first path that fits
  mock(
    routes.storefrontBulk.productStatus,
    guarded(async ({ request }) => {
      const data = shopData();
      const { ids } = readQuery(routes.storefrontBulk.productStatus.query, request);
      await delay();
      return reply(routes.storefrontBulk.productStatus, { items: productStatusOf(data, ids) });
    }),
  ),

  mock(
    routes.storefrontBulk.previewListings,
    guarded(async ({ request }) => {
      const data = shopData();
      const { productIds } = await readBody(routes.storefrontBulk.previewListings.body, request);
      await delay();
      return reply(routes.storefrontBulk.previewListings, {
        items: bulkPreviewOf(data, productIds),
      });
    }),
  ),

  mock(
    routes.storefrontBulk.createListings,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontBulk.createListings.body, request);
      return reply(routes.storefrontBulk.createListings, createListings(data, body));
    }),
  ),

  mock(
    routes.storefrontBulk.publishListings,
    guarded(async ({ request }) => {
      const data = shopData();
      const { items } = await readBody(routes.storefrontBulk.publishListings.body, request);
      return reply(routes.storefrontBulk.publishListings, publishListings(data, items));
    }),
  ),

  mock(
    routes.storefront.getListing,
    guarded(async ({ params }) => {
      const data = shopData();
      const { id } = routes.storefront.getListing.params.parse(params);
      await delay();
      return reply(routes.storefront.getListing, listingOf(data, id));
    }),
  ),

  mock(
    routes.storefront.updateListing,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.updateListing.params.parse(params);
      const body = await readBody(routes.storefront.updateListing.body, request);
      return reply(routes.storefront.updateListing, updateListing(data, id, body));
    }),
  ),

  mock(
    routes.storefront.publishListing,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.publishListing.params.parse(params);
      const { version } = await readBody(routes.storefront.publishListing.body, request);
      return reply(routes.storefront.publishListing, setPublished(data, id, version, true));
    }),
  ),

  mock(
    routes.storefront.unpublishListing,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.unpublishListing.params.parse(params);
      const { version } = await readBody(routes.storefront.unpublishListing.body, request);
      return reply(routes.storefront.unpublishListing, setPublished(data, id, version, false));
    }),
  ),

  mock(
    routes.storefront.deleteListing,
    guarded(({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefront.deleteListing.params.parse(params);
      const { version } = readQuery(routes.storefront.deleteListing.query, request);
      removeListing(data, id, version);
      return reply(routes.storefront.deleteListing, undefined);
    }),
  ),

  // --- Step 26h: Shop appearance and Shop pages (storefront-appearance-data.ts) ----------------
  // The pictures go up through 26g's upload routes above; these only name them

  mock(
    routes.storefrontAppearance.getAppearance,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefrontAppearance.getAppearance, appearanceOf(data));
    }),
  ),

  mock(
    routes.storefrontAppearance.updateTheme,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.updateTheme.body, request);
      return reply(
        routes.storefrontAppearance.updateTheme,
        updateTheme(data, workspace.tenantId, body),
      );
    }),
  ),

  mock(
    routes.storefrontAppearance.saveHero,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.saveHero.body, request);
      return reply(routes.storefrontAppearance.saveHero, saveHero(data, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.deleteHero,
    guarded(({ request }) => {
      const data = shopData();
      const { version } = readQuery(routes.storefrontAppearance.deleteHero.query, request);
      deleteHero(data, version);
      return reply(routes.storefrontAppearance.deleteHero, undefined);
    }),
  ),

  mock(
    routes.storefrontAppearance.createBanner,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.createBanner.body, request);
      return reply(routes.storefrontAppearance.createBanner, createBanner(data, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.updateBanner,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.updateBanner.params.parse(params);
      const body = await readBody(routes.storefrontAppearance.updateBanner.body, request);
      return reply(routes.storefrontAppearance.updateBanner, updateBanner(data, id, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.deleteBanner,
    guarded(({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.deleteBanner.params.parse(params);
      const { version } = readQuery(routes.storefrontAppearance.deleteBanner.query, request);
      deleteBanner(data, id, version);
      return reply(routes.storefrontAppearance.deleteBanner, undefined);
    }),
  ),

  // Step 29b: the tiles, the spotlight and the design's own options
  mock(
    routes.storefrontAppearance.createTile,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.createTile.body, request);
      return reply(routes.storefrontAppearance.createTile, createTile(data, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.updateTile,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.updateTile.params.parse(params);
      const body = await readBody(routes.storefrontAppearance.updateTile.body, request);
      return reply(routes.storefrontAppearance.updateTile, updateTile(data, id, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.deleteTile,
    guarded(({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.deleteTile.params.parse(params);
      const { version } = readQuery(routes.storefrontAppearance.deleteTile.query, request);
      deleteTile(data, id, version);
      return reply(routes.storefrontAppearance.deleteTile, undefined);
    }),
  ),

  mock(
    routes.storefrontAppearance.saveSpotlight,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.saveSpotlight.body, request);
      return reply(
        routes.storefrontAppearance.saveSpotlight,
        saveSpotlight(data, workspace.tenantId, body),
      );
    }),
  ),

  mock(
    routes.storefrontAppearance.saveDesignSettings,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.saveDesignSettings.body, request);
      return reply(
        routes.storefrontAppearance.saveDesignSettings,
        saveDesignSettings(data, workspace.tenantId, body),
      );
    }),
  ),

  // Step 29e: the Design card (storefront-appearance-data.ts)
  mock(
    routes.storefrontDesign.getDesign,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefrontDesign.getDesign, designChoiceOf(data));
    }),
  ),

  mock(
    routes.storefrontDesign.previewDesign,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontDesign.previewDesign.body, request);
      return reply(
        routes.storefrontDesign.previewDesign,
        previewDesign(data, workspace.tenantId, body),
      );
    }),
  ),

  // Step 44a: the Telegram card and the Inbox (storefront-chat-data.ts)
  mock(
    routes.chat.getChannel,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.chat.getChannel, chatCardOf(data));
    }),
  ),

  mock(
    routes.chat.createTelegram,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.chat.createTelegram.body, request);
      await delay();
      return reply(routes.chat.createTelegram, connectBot(data, body));
    }),
  ),

  mock(
    routes.chat.updateChannel,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.chat.updateChannel.body, request);
      await delay();
      return reply(routes.chat.updateChannel, updateBot(data, body));
    }),
  ),

  mock(
    routes.chat.updateAssistant,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.chat.updateAssistant.body, request);
      await delay();
      return reply(routes.chat.updateAssistant, updateAssistantOf(data, body));
    }),
  ),

  mock(
    routes.chat.checkChannel,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.chat.checkChannel, checkBot(data));
    }),
  ),

  mock(
    routes.chat.disconnectChannel,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.chat.disconnectChannel.body, request);
      await delay();
      return reply(routes.chat.disconnectChannel, disconnectBot(data, body.version));
    }),
  ),

  mock(
    routes.chat.list,
    guarded(async ({ request }) => {
      const data = shopOrderData(routes.chat.list.permission);
      const query = readQuery(routes.chat.list.query, request);
      await delay();
      return reply(routes.chat.list, chatPage(data, query));
    }),
  ),

  mock(
    routes.chat.count,
    guarded(async () => {
      const data = shopOrderData(routes.chat.count.permission);
      await delay();
      return reply(routes.chat.count, { waiting: waitingChats(data).length });
    }),
  ),

  mock(
    routes.chat.get,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.chat.get.permission);
      const { id } = routes.chat.get.params.parse(params);
      await delay();
      return reply(routes.chat.get, chatOf(data, id));
    }),
  ),

  mock(
    routes.chat.messages,
    guarded(async ({ params, request }) => {
      const data = shopOrderData(routes.chat.messages.permission);
      const { id } = routes.chat.messages.params.parse(params);
      const query = readQuery(routes.chat.messages.query, request);
      await delay();
      return reply(routes.chat.messages, chatMessagesOf(data, id, query));
    }),
  ),

  mock(
    routes.chat.send,
    guarded(async ({ params, request }) => {
      const data = shopOrderData(routes.chat.send.permission);
      const { id } = routes.chat.send.params.parse(params);
      const body = await readBody(routes.chat.send.body, request);
      await delay();
      return reply(routes.chat.send, sendChat(data, id, body));
    }),
  ),

  mock(
    routes.chat.resend,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.chat.resend.permission);
      const { id, messageId } = routes.chat.resend.params.parse(params);
      await delay();
      return reply(routes.chat.resend, resendChat(data, id, messageId));
    }),
  ),

  mock(
    routes.chat.assign,
    guarded(async ({ params, request }) => {
      const data = shopOrderData(routes.chat.assign.permission);
      const { id } = routes.chat.assign.params.parse(params);
      const body = await readBody(routes.chat.assign.body, request);
      await delay();
      return reply(routes.chat.assign, assignChat(data, id, body.to));
    }),
  ),

  mock(
    routes.chat.setStatus,
    guarded(async ({ params, request }) => {
      const data = shopOrderData(routes.chat.setStatus.permission);
      const { id } = routes.chat.setStatus.params.parse(params);
      const body = await readBody(routes.chat.setStatus.body, request);
      await delay();
      return reply(routes.chat.setStatus, setChatStatus(data, id, body.status));
    }),
  ),

  // Step 29f.6: the "Your own domain" card (storefront-domain-data.ts)
  mock(
    routes.storefrontDomain.getDomain,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefrontDomain.getDomain, domainCardOf(data));
    }),
  ),

  mock(
    routes.storefrontDomain.addDomain,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontDomain.addDomain.body, request);
      return reply(routes.storefrontDomain.addDomain, addDomain(data, workspace.tenantId, body));
    }),
  ),

  mock(
    routes.storefrontDomain.checkDomain,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontDomain.checkDomain.body, request);
      return reply(routes.storefrontDomain.checkDomain, checkDomain(data, body));
    }),
  ),

  mock(
    routes.storefrontDomain.removeDomain,
    guarded(({ request }) => {
      const data = shopData();
      const query = readQuery(routes.storefrontDomain.removeDomain.query, request);
      return reply(
        routes.storefrontDomain.removeDomain,
        removeDomain(data, workspace.tenantId, query),
      );
    }),
  ),

  mock(
    routes.storefrontAppearance.getCollection,
    guarded(async ({ params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.getCollection.params.parse(params);
      await delay();
      return reply(routes.storefrontAppearance.getCollection, collectionOf(data, id));
    }),
  ),

  mock(
    routes.storefrontAppearance.createCollection,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.createCollection.body, request);
      return reply(routes.storefrontAppearance.createCollection, createCollection(data, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.updateCollection,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.updateCollection.params.parse(params);
      const body = await readBody(routes.storefrontAppearance.updateCollection.body, request);
      return reply(routes.storefrontAppearance.updateCollection, updateCollection(data, id, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.deleteCollection,
    guarded(({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontAppearance.deleteCollection.params.parse(params);
      const { version } = readQuery(routes.storefrontAppearance.deleteCollection.query, request);
      deleteCollection(data, id, version);
      return reply(routes.storefrontAppearance.deleteCollection, undefined);
    }),
  ),

  mock(
    routes.storefrontAppearance.moveHomeBlock,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontAppearance.moveHomeBlock.body, request);
      return reply(routes.storefrontAppearance.moveHomeBlock, moveBlock(data, body));
    }),
  ),

  mock(
    routes.storefrontAppearance.listPages,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefrontAppearance.listPages, pageList(data));
    }),
  ),

  mock(
    routes.storefrontAppearance.getPage,
    guarded(async ({ params }) => {
      const data = shopData();
      const { slug } = routes.storefrontAppearance.getPage.params.parse(params);
      await delay();
      return reply(routes.storefrontAppearance.getPage, textPageOf(data, slug));
    }),
  ),

  mock(
    routes.storefrontAppearance.savePage,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { slug } = routes.storefrontAppearance.savePage.params.parse(params);
      const body = await readBody(routes.storefrontAppearance.savePage.body, request);
      return reply(
        routes.storefrontAppearance.savePage,
        savePage(data, workspace.tenantId, slug, body),
      );
    }),
  ),

  mock(
    routes.storefrontAppearance.deletePage,
    guarded(({ request, params }) => {
      const data = shopData();
      const { slug } = routes.storefrontAppearance.deletePage.params.parse(params);
      const { version } = readQuery(routes.storefrontAppearance.deletePage.query, request);
      deletePage(data, workspace.tenantId, slug, version);
      return reply(routes.storefrontAppearance.deletePage, undefined);
    }),
  ),

  // --- Step 27b: Shop orders (storefront-order-data.ts) ----------------------------------------
  // Every move runs in transaction(): a document the mock refuses (stock_insufficient on a batch)
  // leaves no number used and no stock moved, like the API's transaction

  mock(
    routes.storefrontOrders.listOrders,
    guarded(async ({ request }) => {
      const data = shopOrderData(routes.storefrontOrders.listOrders.permission);
      const query = readQuery(routes.storefrontOrders.listOrders.query, request);
      await delay();
      return reply(routes.storefrontOrders.listOrders, shopOrderPage(data, query));
    }),
  ),

  // Before /:id, like the API's controller: "counts" is not an id
  mock(
    routes.storefrontOrders.countOrders,
    guarded(() => {
      const data = shopOrderData(routes.storefrontOrders.countOrders.permission);
      return reply(routes.storefrontOrders.countOrders, shopOrderCounts(data));
    }),
  ),

  // Step 37: the member's own choice; .read like the API
  mock(
    routes.storefrontOrderEmails.getOrderEmails,
    guarded(() => {
      shopOrderData(routes.storefrontOrderEmails.getOrderEmails.permission);
      return reply(routes.storefrontOrderEmails.getOrderEmails, { on: shopOrderEmails });
    }),
  ),

  mock(
    routes.storefrontOrderEmails.setOrderEmails,
    guarded(async ({ request }) => {
      shopOrderData(routes.storefrontOrderEmails.setOrderEmails.permission);
      const body = await readBody(routes.storefrontOrderEmails.setOrderEmails.body, request);
      await delay();
      shopOrderEmails = body.on;
      return reply(routes.storefrontOrderEmails.setOrderEmails, { on: shopOrderEmails });
    }),
  ),

  // Step 28a: before /:id too ("courier-export" and "courier-choices" are not ids)
  mock(
    routes.storefrontOrders.courierExport,
    guarded(async () => {
      const data = shopOrderData(routes.storefrontOrders.courierExport.permission);
      await delay();
      return reply(routes.storefrontOrders.courierExport, courierExportOf(data));
    }),
  ),

  mock(
    routes.storefrontOrders.courierChoices,
    guarded(async () => {
      const data = shopOrderData(routes.storefrontOrders.courierChoices.permission);
      await delay();
      return reply(routes.storefrontOrders.courierChoices, courierChoicesOf(data));
    }),
  ),

  mock(
    routes.storefrontOrders.getOrder,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.storefrontOrders.getOrder.permission);
      const { id } = routes.storefrontOrders.getOrder.params.parse(params);
      await delay();
      return reply(routes.storefrontOrders.getOrder, toShopOrder(data, findShopOrder(data, id)));
    }),
  ),

  // Step 39: the Steadfast phone check (courier-history-data.ts has the fake's rule)
  mock(
    routes.courierHistory.getCourierHistory,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.courierHistory.getCourierHistory.permission);
      const { id } = routes.courierHistory.getCourierHistory.params.parse(params);
      await delay();
      return reply(
        routes.courierHistory.getCourierHistory,
        keptCourierHistory(workspace.tenantId, data.storefront.couriers, findShopOrder(data, id)),
      );
    }),
  ),

  mock(
    routes.courierHistory.checkCourierHistory,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.courierHistory.checkCourierHistory.permission);
      const { id } = routes.courierHistory.checkCourierHistory.params.parse(params);
      // A real check signs in to Steadfast's panel: a few seconds
      await delay(1200);
      return reply(
        routes.courierHistory.checkCourierHistory,
        checkCourierHistory(workspace.tenantId, data.storefront.couriers, findShopOrder(data, id)),
      );
    }),
  ),

  // Not in transaction(): a refusal is kept on the order (its documentError) and still answered
  mock(
    routes.storefrontOrders.makeSalesOrder,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.makeSalesOrder.permission);
      const { id } = routes.storefrontOrders.makeSalesOrder.params.parse(params);
      const { version } = await readBody(routes.storefrontOrders.makeSalesOrder.body, request);
      const made = retrySalesOrder(data, id, version);
      const order = findShopOrder(data, id);
      recordSalesOrderMade(data, order, made);
      return reply(routes.storefrontOrders.makeSalesOrder, toShopOrder(data, order));
    }),
  ),

  mock(
    routes.storefrontOrders.getPackPlan,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.storefrontOrders.getPackPlan.permission);
      const { id } = routes.storefrontOrders.getPackPlan.params.parse(params);
      await delay();
      return reply(routes.storefrontOrders.getPackPlan, packPlanOf(data, id));
    }),
  ),

  mock(
    routes.storefrontOrders.packOrder,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.packOrder.permission);
      const { id } = routes.storefrontOrders.packOrder.params.parse(params);
      const body = await readBody(routes.storefrontOrders.packOrder.body, request);
      const { order, delivery, courier } = transaction(data, () => packShopOrder(data, id, body));
      record(data, 'delivery.created', 'delivery', delivery.id);
      record(data, 'delivery.posted', 'delivery', delivery.id);
      recordShopMove(data, 'storefront_order.packed', order, 'confirmed');
      if (courier !== null) recordShipmentBooked(data, order, courier.name, null);
      return reply(routes.storefrontOrders.packOrder, toShopOrder(data, order));
    }),
  ),

  mock(
    routes.storefrontOrders.shipOrder,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.shipOrder.permission);
      const { id } = routes.storefrontOrders.shipOrder.params.parse(params);
      const { version } = await readBody(routes.storefrontOrders.shipOrder.body, request);
      const order = shipShopOrder(data, id, version);
      recordShopMove(data, 'storefront_order.shipped', order, 'packed');
      return reply(routes.storefrontOrders.shipOrder, toShopOrder(data, order));
    }),
  ),

  // Step 34a: not in transaction(), like makeSalesOrder: the call stays whatever the sales order says
  mock(
    routes.storefrontOrderDeliveries.confirmByPhone,
    guarded(async ({ request, params }) => {
      const route = routes.storefrontOrderDeliveries.confirmByPhone;
      const data = shopOrderData(route.permission);
      const { id } = route.params.parse(params);
      const { version } = await readBody(route.body, request);
      const { order, made } = confirmShopOrderByPhone(data, id, version, OWNER.fullName);
      record(
        data,
        'storefront_order.called',
        'storefront_order',
        order.id,
        diff({}, { order: order.orderNo }),
      );
      if (made !== null) recordSalesOrderMade(data, order, made);
      return reply(route, toShopOrder(data, order));
    }),
  ),

  // Step 28b: the moves at the shopper's door have their own route group (the contract's TS7056
  // note). Delivered makes the rider's COD receipt too, when the parcel's account has a COD account
  mock(
    routes.storefrontOrderDeliveries.deliverOrder,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrderDeliveries.deliverOrder.permission);
      const { id } = routes.storefrontOrderDeliveries.deliverOrder.params.parse(params);
      const body = await readBody(routes.storefrontOrderDeliveries.deliverOrder.body, request);
      const { order, invoiceId, receiptId } = transaction(data, () =>
        deliverShopOrder(data, id, body),
      );
      recordDelivered(data, invoiceId, receiptId);
      recordShopMove(data, 'storefront_order.delivered', order, 'shipped');
      return reply(routes.storefrontOrderDeliveries.deliverOrder, toShopOrder(data, order));
    }),
  ),

  mock(
    routes.storefrontOrderDeliveries.getReturnPlan,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.storefrontOrderDeliveries.getReturnPlan.permission);
      const { id } = routes.storefrontOrderDeliveries.getReturnPlan.params.parse(params);
      await delay();
      return reply(routes.storefrontOrderDeliveries.getReturnPlan, returnPlanOf(data, id));
    }),
  ),

  mock(
    routes.storefrontOrderDeliveries.partlyDeliverOrder,
    guarded(async ({ request, params }) => {
      const route = routes.storefrontOrderDeliveries.partlyDeliverOrder;
      const data = shopOrderData(route.permission);
      const { id } = route.params.parse(params);
      const body = await readBody(route.body, request);
      const made = transaction(data, () => partlyDeliverShopOrder(data, id, body));
      record(data, 'sales_return.created', 'sales_return', made.salesReturnId);
      record(data, 'sales_return.posted', 'sales_return', made.salesReturnId);
      recordDelivered(data, made.invoiceId, made.receiptId);
      if (made.salesOrderId !== null) {
        record(data, 'sales_order.closed', 'sales_order', made.salesOrderId);
      }
      record(
        data,
        'storefront_order.partly_delivered',
        'storefront_order',
        made.order.id,
        diff(
          { order: made.order.orderNo, status: 'shipped' },
          {
            order: made.order.orderNo,
            status: 'delivered',
            cameBack: body.lines.length,
            reason: body.reason,
          },
        ),
      );
      return reply(route, toShopOrder(data, made.order));
    }),
  ),

  mock(
    routes.storefrontOrderDeliveries.returnOrder,
    guarded(async ({ request, params }) => {
      const route = routes.storefrontOrderDeliveries.returnOrder;
      const data = shopOrderData(route.permission);
      const { id } = route.params.parse(params);
      const body = await readBody(route.body, request);
      const made = transaction(data, () => returnShopOrder(data, id, body));
      record(data, 'sales_return.created', 'sales_return', made.salesReturnId);
      record(data, 'sales_return.posted', 'sales_return', made.salesReturnId);
      if (made.salesOrderId !== null) {
        record(data, 'sales_order.cancelled', 'sales_order', made.salesOrderId);
      }
      record(
        data,
        'storefront_order.returned',
        'storefront_order',
        made.order.id,
        diff(
          { order: made.order.orderNo, status: 'shipped' },
          { order: made.order.orderNo, status: 'returned', reason: body.reason },
        ),
      );
      return reply(route, toShopOrder(data, made.order));
    }),
  ),

  // Not in transaction(): a refusal is kept on the parcel (its receiptError) and still answered
  mock(
    routes.storefrontOrderDeliveries.makeCodReceipt,
    guarded(async ({ request, params }) => {
      const route = routes.storefrontOrderDeliveries.makeCodReceipt;
      const data = shopOrderData(route.permission);
      const { id, shipmentId } = route.params.parse(params);
      const { version } = await readBody(route.body, request);
      const { order, receiptId } = makeShopCodReceipt(data, id, shipmentId, version);
      record(data, 'receipt.created', 'receipt', receiptId);
      record(
        data,
        'storefront_order.cod_receipt_made',
        'storefront_order',
        order.id,
        diff({}, { order: order.orderNo }),
      );
      return reply(route, toShopOrder(data, order));
    }),
  ),

  mock(
    routes.storefrontOrders.cancelOrder,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.cancelOrder.permission);
      const { id } = routes.storefrontOrders.cancelOrder.params.parse(params);
      const body = await readBody(routes.storefrontOrders.cancelOrder.body, request);
      const before = findShopOrder(data, id).status;
      const { order, salesReturnId, salesOrderId } = transaction(data, () =>
        cancelShopOrder(data, id, body),
      );
      if (salesReturnId !== null) {
        record(data, 'sales_return.created', 'sales_return', salesReturnId);
        record(data, 'sales_return.posted', 'sales_return', salesReturnId);
      }
      if (salesOrderId !== null) record(data, 'sales_order.cancelled', 'sales_order', salesOrderId);
      recordShopMove(data, 'storefront_order.cancelled', order, before);
      return reply(routes.storefrontOrders.cancelOrder, toShopOrder(data, order));
    }),
  ),

  // Step 27d: "Make the receipt". Not in transaction(): a refusal is kept on the try (its
  // receiptError) and still answered, as for "Make the sales order"
  mock(
    routes.storefrontOrders.makePaymentReceipt,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.makePaymentReceipt.permission);
      const { id, paymentId } = routes.storefrontOrders.makePaymentReceipt.params.parse(params);
      const { version } = await readBody(routes.storefrontOrders.makePaymentReceipt.body, request);
      const { order, receiptId } = makeShopPaymentReceipt(data, id, paymentId, version);
      record(data, 'receipt.created', 'receipt', receiptId);
      return reply(routes.storefrontOrders.makePaymentReceipt, toShopOrder(data, order));
    }),
  ),

  // Step 28a: Book courier and Book again (storefront-shipping-data.ts). An API account's parcel
  // answers in `booking`; the pretend worker books it MOCK_BOOK_MS later
  mock(
    routes.storefrontOrders.bookShipment,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.bookShipment.permission);
      const { id } = routes.storefrontOrders.bookShipment.params.parse(params);
      const body = await readBody(routes.storefrontOrders.bookShipment.body, request);
      const { order, courier } = bookShopOrder(data, id, body);
      recordShipmentBooked(
        data,
        order,
        courier.name,
        courier.provider === 'manual' ? body.trackingCode : null,
      );
      return reply(routes.storefrontOrders.bookShipment, toShopOrder(data, order));
    }),
  ),

  mock(
    routes.storefrontOrders.retryShipment,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontOrders.retryShipment.permission);
      const { id, shipmentId } = routes.storefrontOrders.retryShipment.params.parse(params);
      const { version } = await readBody(routes.storefrontOrders.retryShipment.body, request);
      const { order, courier, invoice } = retryShopParcel(data, id, shipmentId, version);
      record(
        data,
        'storefront_order.shipment_retried',
        'storefront_order',
        order.id,
        diff({}, { order: order.orderNo, courier: courier.name, invoice }),
      );
      return reply(routes.storefrontOrders.retryShipment, toShopOrder(data, order));
    }),
  ),

  // --- Step 28a: Shop couriers (storefront-shipping-data.ts) -----------------------------------
  // storefront.manage, like the payment gateway. The audit rows never hold a key or a token: a new
  // one is written as "changed" (the API's snapshot)

  mock(
    routes.shipping.getCouriers,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.shipping.getCouriers, courierSetup(data));
    }),
  ),

  mock(
    routes.shipping.createCourier,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.shipping.createCourier.body, request);
      const { account, saved } = createCourier(data, body);
      record(
        data,
        'courier_account.created',
        'courier_account',
        account.id,
        diff(
          {},
          {
            ...courierSnapshot(data, account),
            ...(account.provider === 'manual' ? {} : { keys: 'changed', webhookToken: 'changed' }),
          },
        ),
      );
      return reply(routes.shipping.createCourier, saved);
    }),
  ),

  mock(
    routes.shipping.updateCourier,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.shipping.updateCourier.params.parse(params);
      const body = await readBody(routes.shipping.updateCourier.body, request);
      const { before, after, keysChanged } = updateCourier(data, id, body);
      record(data, 'courier_account.updated', 'courier_account', id, {
        ...diff(courierSnapshot(data, before), courierSnapshot(data, after)),
        ...(keysChanged ? { keys: { from: null, to: 'changed' } } : {}),
      });
      return reply(routes.shipping.updateCourier, toCourierAccount(data, after));
    }),
  ),

  mock(
    routes.shipping.testCourier,
    guarded(async ({ params }) => {
      const data = shopData();
      const { id } = routes.shipping.testCourier.params.parse(params);
      // A real test waits for the courier; the menu's "Testing…" shows for a moment
      await delay();
      const account = testCourier(data, id);
      record(
        data,
        'courier_account.tested',
        'courier_account',
        id,
        diff({}, { testResult: account.lastTest?.problem ?? 'ok' }),
      );
      return reply(routes.shipping.testCourier, toCourierAccount(data, account));
    }),
  ),

  mock(
    routes.shipping.renewCourierWebhookToken,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.shipping.renewCourierWebhookToken.params.parse(params);
      const { version } = await readBody(routes.shipping.renewCourierWebhookToken.body, request);
      const saved = renewCourierToken(data, id, version);
      record(data, 'courier_account.token_renewed', 'courier_account', id, {
        webhookToken: { from: null, to: 'changed' },
      });
      return reply(routes.shipping.renewCourierWebhookToken, saved);
    }),
  ),

  mock(
    routes.shipping.archiveCourier,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.shipping.archiveCourier.params.parse(params);
      const { version } = await readBody(routes.shipping.archiveCourier.body, request);
      const { before, after, changed } = setCourierArchived(data, id, version, true);
      if (changed) {
        record(
          data,
          'courier_account.archived',
          'courier_account',
          id,
          diff(courierSnapshot(data, before), courierSnapshot(data, after)),
        );
      }
      return reply(routes.shipping.archiveCourier, toCourierAccount(data, after));
    }),
  ),

  mock(
    routes.shipping.restoreCourier,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.shipping.restoreCourier.params.parse(params);
      const { version } = await readBody(routes.shipping.restoreCourier.body, request);
      const { before, after, changed } = setCourierArchived(data, id, version, false);
      if (changed) {
        record(
          data,
          'courier_account.restored',
          'courier_account',
          id,
          diff(courierSnapshot(data, before), courierSnapshot(data, after)),
        );
      }
      return reply(routes.shipping.restoreCourier, toCourierAccount(data, after));
    }),
  ),

  mock(
    routes.shipping.setDefaultCourier,
    guarded(async ({ request }) => {
      const data = shopData();
      const { accountId } = await readBody(routes.shipping.setDefaultCourier.body, request);
      const { setup, change } = setDefaultCourier(data, accountId);
      if (change !== null) {
        record(data, 'storefront.default_courier_set', 'storefront', workspace.tenantId, {
          defaultCourier: change,
        });
      }
      return reply(routes.shipping.setDefaultCourier, setup);
    }),
  ),

  // Step 28b: Steadfast's webhook, no login: the account's id in the address and its token in the
  // Authorization header (the mock keeps the token plain, storefront-seed.ts). A test posts the
  // courier's news here the way Steadfast posts them. Like the API, a body it cannot read or
  // about a parcel it does not know is "success" too. The courier's Delivered runs in a
  // transaction() of its own: refused, the order stays Shipped and the news are kept
  mock(
    routes.shipping.steadfastWebhook,
    guarded(async ({ request, params }) => {
      const data = current();
      const { id } = routes.shipping.steadfastWebhook.params.parse(params);
      const body: unknown = await request.json().catch(() => null);
      const news = shopCourierNews(data, id, request.headers.get('authorization'), body);
      if (news !== null) {
        const { order } = news;
        if (news.shipped) recordShopMove(data, 'storefront_order.shipped', order, 'packed');
        if (news.deliver) {
          try {
            const made = transaction(data, () => courierDeliver(data, order));
            recordDelivered(data, made.invoiceId, made.receiptId);
            recordShopMove(data, 'storefront_order.delivered', order, 'shipped');
          } catch (error) {
            if (!(error instanceof MockProblem)) throw error;
          }
        }
      }
      return reply(routes.shipping.steadfastWebhook, {
        status: 'success',
        message: 'Webhook received',
      });
    }),
  ),

  // --- Step 28c: Shop payouts (storefront-payout-data.ts) --------------------------------------
  // storefront.payout.manage on every route (decision 9), never storefront.manage: an accountant
  // records payouts without the shop's settings. Saving and voiding run in a transaction(), so a
  // refused entry (a closed period) puts the journal back as it was

  mock(
    routes.storefrontPayouts.setup,
    guarded(async () => {
      const data = shopOrderData(routes.storefrontPayouts.setup.permission);
      await delay();
      return reply(routes.storefrontPayouts.setup, payoutSetupOf(data));
    }),
  ),

  mock(
    routes.storefrontPayouts.list,
    guarded(({ request }) => {
      const data = shopOrderData(routes.storefrontPayouts.list.permission);
      const query = readQuery(routes.storefrontPayouts.list.query, request);
      return reply(routes.storefrontPayouts.list, pageOf(listPayouts(data, query), query));
    }),
  ),

  mock(
    routes.storefrontPayouts.get,
    guarded(({ params }) => {
      const data = shopOrderData(routes.storefrontPayouts.get.permission);
      const { id } = routes.storefrontPayouts.get.params.parse(params);
      return reply(routes.storefrontPayouts.get, getPayout(data, id));
    }),
  ),

  mock(
    routes.storefrontPayouts.parcels,
    guarded(async ({ params }) => {
      const data = shopOrderData(routes.storefrontPayouts.parcels.permission);
      const { id } = routes.storefrontPayouts.parcels.params.parse(params);
      await delay();
      return reply(routes.storefrontPayouts.parcels, payoutParcelsOf(data, id));
    }),
  ),

  // No audit row: the saved map moves no money (mine 21)
  mock(
    routes.storefrontPayouts.match,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontPayouts.match.permission);
      const { id } = routes.storefrontPayouts.match.params.parse(params);
      const body = await readBody(routes.storefrontPayouts.match.body, request);
      await delay();
      return reply(routes.storefrontPayouts.match, matchPayoutFile(data, id, body));
    }),
  ),

  mock(
    routes.storefrontPayouts.create,
    guarded(async ({ request }) => {
      const data = shopOrderData(routes.storefrontPayouts.create.permission);
      const body = await readBody(routes.storefrontPayouts.create.body, request);
      const payout = transaction(data, () => {
        const made = createPayout(data, body);
        const view = toPayout(data, made);
        record(
          data,
          'storefront_payout.created',
          'storefront_payout',
          made.id,
          diff(
            {},
            {
              number: made.number,
              date: made.date,
              courierAccount: view.account.name,
              bankAccount: codeOf(data.accounts, made.bankAccountId),
              reference: made.reference,
              parcels: made.lines.length,
              collected: made.collected,
              charges: made.charges,
              net: made.net,
              entry: view.entry.number,
            },
          ),
        );
        return view;
      });
      return reply(routes.storefrontPayouts.create, payout);
    }),
  ),

  mock(
    routes.storefrontPayouts.void,
    guarded(async ({ request, params }) => {
      const data = shopOrderData(routes.storefrontPayouts.void.permission);
      const { id } = routes.storefrontPayouts.void.params.parse(params);
      const body = await readBody(routes.storefrontPayouts.void.body, request);
      const payout = transaction(data, () => {
        const { payout: voided, reversal } = voidPayout(data, id, body);
        record(
          data,
          'storefront_payout.voided',
          'storefront_payout',
          id,
          diff({}, { date: body.date, reason: body.reason, reversal: reversal.number }),
        );
        return toPayout(data, voided);
      });
      await delay();
      return reply(routes.storefrontPayouts.void, payout);
    }),
  ),

  // --- Step 27d: the Online payment card (storefront-payment-data.ts) ---------------------------
  // storefront.manage, like the shop's settings. The audit rows never hold the password: a new
  // one is written as "changed" (the API's snapshot)

  mock(
    routes.storefrontPayments.getPaymentGateway,
    guarded(async () => {
      const data = shopData();
      await delay();
      return reply(routes.storefrontPayments.getPaymentGateway, gatewaySetup(data));
    }),
  ),

  mock(
    routes.storefrontPayments.createPaymentGateway,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontPayments.createPaymentGateway.body, request);
      const gateway = createGateway(data, body);
      record(
        data,
        'storefront_payment_gateway.created',
        'storefront_payment_gateway',
        workspace.tenantId,
        diff({}, { ...gatewaySnapshot(gateway), password: 'changed' }),
      );
      return reply(routes.storefrontPayments.createPaymentGateway, toGateway(data, gateway));
    }),
  ),

  mock(
    routes.storefrontPayments.updatePaymentGateway,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontPayments.updatePaymentGateway.body, request);
      const { before, after, passwordChanged } = updateGateway(data, body);
      record(
        data,
        'storefront_payment_gateway.updated',
        'storefront_payment_gateway',
        workspace.tenantId,
        {
          ...diff(gatewaySnapshot(before), gatewaySnapshot(after)),
          ...(passwordChanged ? { password: { from: null, to: 'changed' } } : {}),
        },
      );
      return reply(routes.storefrontPayments.updatePaymentGateway, toGateway(data, after));
    }),
  ),

  mock(
    routes.storefrontPayments.testPaymentGateway,
    guarded(async () => {
      const data = shopData();
      // A real test waits for SSLCommerz; the button's "Testing…" shows for a moment
      await delay();
      const gateway = testGateway(data);
      record(
        data,
        'storefront_payment_gateway.tested',
        'storefront_payment_gateway',
        workspace.tenantId,
        diff({}, { testResult: gateway.lastTest?.problem ?? 'ok' }),
      );
      return reply(routes.storefrontPayments.testPaymentGateway, toGateway(data, gateway));
    }),
  ),

  // --- Step 27c: Shop coupons (storefront-coupon-data.ts) --------------------------------------
  // storefront.manage, like every Storefront route but Shop orders (shopData())

  mock(
    routes.storefrontCoupons.listCoupons,
    guarded(async ({ request }) => {
      const data = shopData();
      const query = readQuery(routes.storefrontCoupons.listCoupons.query, request);
      await delay();
      return reply(routes.storefrontCoupons.listCoupons, couponPage(data, query));
    }),
  ),

  mock(
    routes.storefrontCoupons.getCoupon,
    guarded(async ({ params }) => {
      const data = shopData();
      const { id } = routes.storefrontCoupons.getCoupon.params.parse(params);
      await delay();
      return reply(routes.storefrontCoupons.getCoupon, couponOf(data, id));
    }),
  ),

  mock(
    routes.storefrontCoupons.createCoupon,
    guarded(async ({ request }) => {
      const data = shopData();
      const body = await readBody(routes.storefrontCoupons.createCoupon.body, request);
      const coupon = createCoupon(data, body);
      record(
        data,
        'storefront_coupon.created',
        'storefront_coupon',
        coupon.id,
        diff({}, couponSnapshot(coupon)),
      );
      return reply(routes.storefrontCoupons.createCoupon, toCoupon(data, coupon));
    }),
  ),

  mock(
    routes.storefrontCoupons.updateCoupon,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontCoupons.updateCoupon.params.parse(params);
      const body = await readBody(routes.storefrontCoupons.updateCoupon.body, request);
      const { coupon, before } = updateCoupon(data, id, body);
      record(
        data,
        'storefront_coupon.updated',
        'storefront_coupon',
        id,
        diff(couponSnapshot(before), couponSnapshot(coupon)),
      );
      return reply(routes.storefrontCoupons.updateCoupon, toCoupon(data, coupon));
    }),
  ),

  mock(
    routes.storefrontCoupons.archiveCoupon,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontCoupons.archiveCoupon.params.parse(params);
      const { version } = await readBody(routes.storefrontCoupons.archiveCoupon.body, request);
      const { coupon, changed } = setCouponArchived(data, id, version, true);
      if (changed) record(data, 'storefront_coupon.archived', 'storefront_coupon', id);
      return reply(routes.storefrontCoupons.archiveCoupon, toCoupon(data, coupon));
    }),
  ),

  mock(
    routes.storefrontCoupons.restoreCoupon,
    guarded(async ({ request, params }) => {
      const data = shopData();
      const { id } = routes.storefrontCoupons.restoreCoupon.params.parse(params);
      const { version } = await readBody(routes.storefrontCoupons.restoreCoupon.body, request);
      const { coupon, changed } = setCouponArchived(data, id, version, false);
      if (changed) record(data, 'storefront_coupon.restored', 'storefront_coupon', id);
      return reply(routes.storefrontCoupons.restoreCoupon, toCoupon(data, coupon));
    }),
  ),

  // --- Step 24c: the plan and paying for it (subscription-data.ts) --------------------------------

  mock(routes.billing.plan, () =>
    reply(routes.billing.plan, workspacePlanOf(subscriptionOf(workspace.tenantId), new Date())),
  ),

  mock(
    routes.billing.usage,
    guarded(async () => {
      const subscription = billingSubscription();
      await delay();
      return reply(routes.billing.usage, usageOf(current(), subscription, new Date()));
    }),
  ),

  // The website's plans: public, the same answer for everyone
  mock(routes.publicPlans.plans, async () => {
    await delay();
    return reply(routes.publicPlans.plans, publicCatalog());
  }),

  mock(
    routes.billingPayments.quote,
    guarded(async ({ request }) => {
      const subscription = billingSubscription();
      const body = await readBody(routes.billingPayments.quote.body, request);
      await delay();
      return reply(routes.billingPayments.quote, quoteFor(subscription, body));
    }),
  ),

  // The member's payment goes to the workspace's own audit log, like the API's: started, and paid
  // at once when nothing was to pay
  mock(
    routes.billingPayments.checkout,
    guarded(async ({ request }) => {
      const subscription = billingSubscription();
      const body = await readBody(routes.billingPayments.checkout.body, request);
      await delay();
      const made = checkout(subscription, body);
      const { payment } = made;
      const data = current();
      record(
        data,
        'subscription_payment.started',
        'subscription_payment',
        payment.id,
        diff(
          {},
          {
            plan: payment.plan.code,
            interval: payment.interval,
            kind: payment.kind,
            total: payment.total,
          },
        ),
      );
      if (payment.status === 'paid') {
        record(
          data,
          'subscription_payment.paid',
          'subscription_payment',
          payment.id,
          diff(
            {},
            {
              receiptNo: payment.receipt?.number ?? null,
              total: payment.total,
              method: payment.method,
            },
          ),
        );
      }
      return reply(routes.billingPayments.checkout, made);
    }),
  ),

  mock(
    routes.billingPayments.list,
    guarded(({ request }) => {
      const subscription = billingSubscription();
      const query = readQuery(routes.billingPayments.list.query, request);
      return reply(routes.billingPayments.list, pageOf(paymentsOf(subscription), query));
    }),
  ),

  mock(
    routes.billingPayments.get,
    guarded(({ params }) => {
      const subscription = billingSubscription();
      const { paymentId } = routes.billingPayments.get.params.parse(params);
      return reply(routes.billingPayments.get, paymentOf(subscription, paymentId));
    }),
  ),

  mock(
    routes.billingPayments.check,
    guarded(async ({ params }) => {
      const subscription = billingSubscription();
      const { paymentId } = routes.billingPayments.check.params.parse(params);
      await delay();
      return reply(routes.billingPayments.check, checkPayment(subscription, paymentId));
    }),
  ),
];
