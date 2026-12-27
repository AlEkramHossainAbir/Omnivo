import { approvalRuleRoutes } from './approvals.js';
import { authRoutes } from './auth.js';
import { billingPaymentRoutes } from './billing-payments.js';
import { chatRoutes } from './chat.js';
import { deviceRoutes } from './devices.js';
import { documentOutputRoutes } from './document-output.js';
import type { RouteDef } from './http.js';
import { invitationRoutes } from './invitations.js';
import { memberRoutes } from './members.js';
import { notificationRoutes } from './notifications.js';
import { PLAN_FLAG_KEYS, type PlanFlagKey } from './plans.js';
import { posRoutes } from './pos.js';
import { posShiftRoutes } from './pos-shifts.js';
import { meRoutes } from './preferences.js';
import { purchaseAccountRoutes } from './purchase-accounts.js';
import { purchaseOrderRoutes } from './purchase-orders.js';
import { reportScheduleRoutes } from './report-schedules.js';
import { reportExportRoutes } from './reports.js';
import { requisitionRoutes } from './requisitions.js';
import { shippingRoutes } from './shipping.js';
import { storefrontRoutes } from './storefront-admin.js';
import { storefrontAppearanceRoutes } from './storefront-appearance.js';
import { storefrontBulkRoutes } from './storefront-bulk.js';
import { storefrontCouponRoutes } from './storefront-coupons.js';
import { storefrontPaymentRoutes } from './storefront-payments.js';
import { supplierGroupRoutes, supplierRoutes } from './suppliers.js';
import { syncRoutes } from './sync.js';

// Step 24: which routes a plan flag closes, and which writes still run while a workspace is read
// only. Both are read by the API's EntitlementGuard and written into the OpenAPI file, like a
// route's permission. They are lists of the route objects themselves, not of names, so a renamed
// or deleted route is a type error here, never a rule that quietly stops matching.

// A flag closes only the routes that START new work of its feature: a new supplier, a new purchase
// order, a new register, a new listing, a new schedule. It never closes reading, and never the
// routes that FINISH what was started (receive the goods of an ordered PO, pay a bill that is owed,
// close a shift, move a shop order on, approve a round that is waiting). A workspace that loses a
// feature (a downgrade, a trial that ended on the Free plan) must still be able to put its books
// and its stock right; closing those would strand money or goods half way (decision 5).
//
// The POS's sales, shifts and returns come through /sync/push and are never refused for the plan,
// like they are never refused for a permission: the money is in the drawer already. Step 24c's app
// stops a device from starting them when the flag is off.
export const PLAN_GATED_ROUTES = {
  'feature.purchase': [
    supplierRoutes.create,
    supplierRoutes.fromCustomer,
    supplierGroupRoutes.create,
    requisitionRoutes.create,
    purchaseOrderRoutes.create,
    purchaseAccountRoutes.update,
  ],
  'feature.pos': [
    posRoutes.createRegister,
    posRoutes.restoreRegister,
    // A device takes a register to start selling at it; giving it back stays open
    posRoutes.claimRegister,
    posShiftRoutes.createCashReason,
    posShiftRoutes.restoreCashReason,
  ],
  // Only the levels. Approve and reject stay open, so a round that waits is never stuck, and with
  // the flag off a submitted document needs no approval (the API treats it as no levels)
  'feature.approvals': [approvalRuleRoutes.update],
  'feature.storefront': [
    storefrontRoutes.createSettings,
    storefrontRoutes.launch,
    storefrontRoutes.createCategory,
    storefrontRoutes.createListing,
    storefrontRoutes.publishListing,
    // Step 32: the same two, for many at once. The dialog's preview changes nothing, so it is open
    storefrontBulkRoutes.createListings,
    storefrontBulkRoutes.publishListings,
    storefrontAppearanceRoutes.createBanner,
    storefrontAppearanceRoutes.createCollection,
    // Step 29b: a tile is one more block of the look, like a banner. The spotlight and the design
    // settings change what exists (saves of the settings row and its options), so they stay open
    storefrontAppearanceRoutes.createTile,
    storefrontCouponRoutes.createCoupon,
    storefrontCouponRoutes.restoreCoupon,
    storefrontPaymentRoutes.createPaymentGateway,
    shippingRoutes.createCourier,
    shippingRoutes.restoreCourier,
    // Step 44a: connecting a bot. Reading and answering stay open: a customer is waiting
    chatRoutes.createTelegram,
  ],
  // The worker also stops sending the schedules while the flag is off (they stay, paused in effect)
  'feature.scheduled_reports': [reportScheduleRoutes.create, reportScheduleRoutes.resume],
} as const satisfies Record<PlanFlagKey, readonly RouteDef[]>;

// The writes a read-only workspace may still make (decision 8). Every other write of a 'bearer'
// route is refused with workspace_read_only; reads (GET) always run. Each one is here for a reason:
// - switching to another workspace, the person's own language and theme, the bell
// - an export and a document's PDF: a workspace that does not pay still owns its data and must be
//   able to take it away (system-design §4.7)
// - taking a person or a device out: the owner of a closed workspace must still be able to stop
//   someone who left, or a lost phone, from reading the books
// - the sync push: it decides per command (the POS's commands are always taken, the rest wait)
// - paying (24b): the quote, the checkout and asking about a payment again, so a read-only
//   workspace can open itself again. The gateway's return and notice are 'public' routes, which
//   the guard never closes
export const READ_ONLY_ALLOWED_ROUTES: readonly RouteDef[] = [
  authRoutes.switchTenant,
  meRoutes.updatePreferences,
  notificationRoutes.markRead,
  notificationRoutes.markAllRead,
  reportExportRoutes.create,
  documentOutputRoutes.file,
  documentOutputRoutes.revokeShare,
  memberRoutes.remove,
  invitationRoutes.revoke,
  deviceRoutes.revoke,
  syncRoutes.registerDevice,
  syncRoutes.push,
  billingPaymentRoutes.quote,
  billingPaymentRoutes.checkout,
  billingPaymentRoutes.check,
];

// The flag a route needs, by the route object the API's @Endpoint holds
const FEATURE_OF = new Map<RouteDef, PlanFlagKey>();
for (const key of PLAN_FLAG_KEYS) {
  for (const route of PLAN_GATED_ROUTES[key]) FEATURE_OF.set(route, key);
}

export function planFeatureOf(route: RouteDef): PlanFlagKey | undefined {
  return FEATURE_OF.get(route);
}

const READ_ONLY_ALLOWED = new Set<RouteDef>(READ_ONLY_ALLOWED_ROUTES);

export function runsWhenReadOnly(route: RouteDef): boolean {
  return route.method === 'GET' || READ_ONLY_ALLOWED.has(route);
}
