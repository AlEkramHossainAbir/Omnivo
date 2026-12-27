import { describe, expect, it } from 'vitest';

import { chatRoutes } from './chat.js';
import { approvalRoutes } from './approvals.js';
import { billRoutes } from './bills.js';
import { debitNoteRoutes } from './debit-notes.js';
import {
  PLAN_GATED_ROUTES,
  planFeatureOf,
  READ_ONLY_ALLOWED_ROUTES,
  runsWhenReadOnly,
} from './gating.js';
import { goodsReceiptRoutes } from './goods-receipts.js';
import type { RouteDef } from './http.js';
import { PLAN_FLAG_KEYS, type PlanFlagKey } from './plans.js';
import { posRoutes } from './pos.js';
import { posShiftRoutes } from './pos-shifts.js';
import { purchaseAccountRoutes } from './purchase-accounts.js';
import { purchaseOrderRoutes } from './purchase-orders.js';
import { purchaseReturnRoutes } from './purchase-returns.js';
import { reportScheduleRoutes } from './report-schedules.js';
import { requisitionRoutes } from './requisitions.js';
import { routes } from './routes.js';
import { shippingRoutes } from './shipping.js';
import { storefrontRoutes } from './storefront-admin.js';
import { storefrontAppearanceRoutes } from './storefront-appearance.js';
import { storefrontBulkRoutes } from './storefront-bulk.js';
import { storefrontCouponRoutes } from './storefront-coupons.js';
import { storefrontPaymentRoutes } from './storefront-payments.js';
import { supplierPaymentRoutes } from './supplier-payments.js';
import { supplierRefundRoutes } from './supplier-refunds.js';
import { supplierGroupRoutes, supplierRoutes } from './suppliers.js';

// Every route the API serves, by object
// Typed per group: Object.values of the whole registry is a union of every group's own type, which
// Object.values can't read as one record
const ALL: RouteDef[] = Object.values(routes).flatMap((group: Readonly<Record<string, RouteDef>>) =>
  Object.values(group),
);

// The route groups of each feature. A route of these groups whose name starts new work (create…,
// restore…) must be either closed by the flag or named below as one that finishes work, so a new
// "create" route can't join a feature without someone deciding which it is
const FEATURE_GROUPS: Record<PlanFlagKey, Record<string, RouteDef>[]> = {
  'feature.purchase': [
    supplierRoutes,
    supplierGroupRoutes,
    requisitionRoutes,
    purchaseOrderRoutes,
    goodsReceiptRoutes,
    billRoutes,
    supplierPaymentRoutes,
    purchaseReturnRoutes,
    debitNoteRoutes,
    supplierRefundRoutes,
    purchaseAccountRoutes,
  ],
  'feature.pos': [posRoutes, posShiftRoutes],
  'feature.approvals': [approvalRoutes],
  'feature.storefront': [
    storefrontRoutes,
    storefrontBulkRoutes,
    storefrontAppearanceRoutes,
    storefrontCouponRoutes,
    storefrontPaymentRoutes,
    shippingRoutes,
    chatRoutes,
  ],
  'feature.scheduled_reports': [reportScheduleRoutes],
};

// They make a document out of one that exists (a receipt of an ordered PO, the bill of received
// goods, a payment of an owed bill, a return), bring back a supplier someone still owes, or add a
// photo to a listing that exists
const FINISHING: RouteDef[] = [
  goodsReceiptRoutes.create,
  billRoutes.create,
  supplierPaymentRoutes.create,
  purchaseReturnRoutes.create,
  debitNoteRoutes.create,
  supplierRefundRoutes.create,
  supplierRoutes.restore,
  storefrontRoutes.createUpload,
];

describe('plan gating', () => {
  it('closes only writes of a member', () => {
    for (const key of PLAN_FLAG_KEYS) {
      for (const route of PLAN_GATED_ROUTES[key]) {
        expect(route.auth).toBe('bearer');
        expect(route.method).not.toBe('GET');
        expect(planFeatureOf(route)).toBe(key);
      }
    }
  });

  it('decides every route that starts new work in a feature', () => {
    const undecided: string[] = [];
    for (const key of PLAN_FLAG_KEYS) {
      for (const group of FEATURE_GROUPS[key]) {
        for (const [name, route] of Object.entries(group)) {
          if (!/^(create|restore)/.test(name) || route.auth !== 'bearer') continue;
          if (planFeatureOf(route) === undefined && !FINISHING.includes(route)) {
            undecided.push(`${key} ${route.method} ${route.path}`);
          }
        }
      }
    }
    expect(undecided).toEqual([]);
  });

  it('never closes approving a waiting round', () => {
    expect(planFeatureOf(approvalRoutes.approve)).toBeUndefined();
    expect(planFeatureOf(approvalRoutes.reject)).toBeUndefined();
  });

  it('gates only routes the API serves', () => {
    for (const key of PLAN_FLAG_KEYS) {
      for (const route of PLAN_GATED_ROUTES[key]) expect(ALL).toContain(route);
    }
  });
});

describe('read only', () => {
  it('lets every read run', () => {
    for (const route of ALL.filter((each) => each.method === 'GET')) {
      expect(runsWhenReadOnly(route)).toBe(true);
    }
  });

  it('names only member writes the API serves, and none a plan flag closes', () => {
    for (const route of READ_ONLY_ALLOWED_ROUTES) {
      expect(ALL).toContain(route);
      expect(route.auth).toBe('bearer');
      expect(route.method).not.toBe('GET');
      expect(planFeatureOf(route)).toBeUndefined();
    }
  });

  it('refuses the writes it does not name', () => {
    expect(runsWhenReadOnly(purchaseOrderRoutes.create)).toBe(false);
    expect(runsWhenReadOnly(routes.invoices.post)).toBe(false);
    expect(runsWhenReadOnly(routes.sync.push)).toBe(true);
  });
});
