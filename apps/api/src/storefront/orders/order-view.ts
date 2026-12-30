import {
  compareMoney,
  plainQuantity,
  SHOP_ORDER_STATUSES,
  storefrontImageSchema,
  type ShopOrder,
  type ShopOrderSlot,
  type ShopOrderStatus,
  type ShopShipment,
  type ShopTracking,
  subtractMoney,
  sumMoney,
} from '@omnivo/contracts';
import type { storefrontOrderLines, storefrontOrders } from '@omnivo/db';

import { shopImage } from '../media.js';

// Step 27a: an order as the shop's pages show it, from its rows. Pure functions, so the unit test
// covers every case without a database.

export type OrderRow = typeof storefrontOrders.$inferSelect;
export type OrderLineRow = typeof storefrontOrderLines.$inferSelect;

// Step 29d.3: the order's slot as every screen gets it, or null. The four columns are set together
// or not at all (storefront_orders_slot_check); the test of all three keeps TypeScript sure
export function slotOf(order: OrderRow): ShopOrderSlot | null {
  const { deliverySlotDate: date, deliverySlotFrom: from, deliverySlotTo: to } = order;
  return date === null || from === null || to === null ? null : { date, from, to };
}

// Step 29d.3 (decision E6): the ERP's slot, with whether the order was confirmed after the slot
// closed (an online payment that came late, or a phone code typed late). It keeps its slot; the
// order page shows the line in warn, so the staff call the shopper. A pending order is not late
// yet: it is not an order the staff see
export function erpSlotOf(order: OrderRow): (ShopOrderSlot & { late: boolean }) | null {
  const slot = slotOf(order);
  if (slot === null) return null;
  const closesAt = order.deliverySlotClosesAt;
  const late = closesAt !== null && order.confirmedAt !== null && order.confirmedAt > closesAt;
  return { ...slot, late };
}

// Each status and the column that says when the order reached it. A Record over the statuses, so a
// status added to the contract without its column here does not compile
const STEP_AT = {
  pending: 'createdAt',
  confirmed: 'confirmedAt',
  packed: 'packedAt',
  shipped: 'shippedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
  returned: 'returnedAt',
} as const satisfies Record<ShopOrderStatus, keyof OrderRow>;

// The timeline, oldest first (shopOrderSchema.history): every step the order has a time for. Read
// from the columns, not kept as a list of events, so it can never disagree with them (27a.2). Two
// steps at the same moment keep the life's own order: sort() is stable, and the list starts in
// SHOP_ORDER_STATUSES' order
export function historyOf(order: OrderRow): ShopOrder['history'] {
  return SHOP_ORDER_STATUSES.flatMap((status) => {
    const at = order[STEP_AT[status]];
    return at === null ? [] : [{ status, at: at.toISOString() }];
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// Step 34a: a new Cash on Delivery order no member has called about yet. A cancelled one waits for
// nothing
export function waitsForCall(order: OrderRow): boolean {
  return order.codCheck === 'call' && order.calledAt === null && order.status === 'confirmed';
}

// Step 34a: the same order as its shopper sees it. To the database it is confirmed (it has its
// number), but the shopper was told "we'll call you to confirm": until the call it is only placed,
// and then it was confirmed at the call. A cancelled order nobody called about never was
export function shopView(order: OrderRow): Pick<ShopOrder, 'status' | 'history' | 'waitsForCall'> {
  const waits = waitsForCall(order);
  const history = historyOf(order);
  return {
    status: waits ? 'pending' : order.status,
    history:
      order.codCheck === 'call'
        ? history.flatMap((step) => {
            if (step.status !== 'confirmed') return [step];
            return order.calledAt === null ? [] : [{ ...step, at: order.calledAt.toISOString() }];
          })
        : history,
    waitsForCall: waits,
  };
}

// A confirmed order always has its number (storefront_orders_pending_check). The routes never show
// a pending order, so a missing number here is a bug, and a loud one is better than "W-null"
export function numberOf(order: OrderRow): string {
  if (order.orderNo === null) throw new Error(`Order ${order.id} has no number yet`);
  return order.orderNo;
}

// What /order/<no> shows: everything, for the browser that placed the order (decision 16). Lines in
// the cart's order. Each photo is the small one, the size a checkout line draws; the jsonb is
// checked like a banner's (public-storefront.service.ts), because the database checks only that
// it is an object
export function orderOf(
  order: OrderRow,
  lines: readonly OrderLineRow[],
  mediaUrl: string,
): ShopOrder {
  return {
    orderNo: numberOf(order),
    placedAt: order.createdAt.toISOString(),
    ...shopView(order),
    name: order.customerName,
    phone: order.phone,
    address: order.address,
    zoneName: order.zoneName,
    paymentMethod: order.paymentMethod,
    lines: [...lines]
      .sort((a, b) => a.position - b.position)
      .map((line) => ({
        listingId: line.listingId,
        slug: line.slug,
        name: line.name,
        packSize: line.packSize,
        originCountry: line.originCountry,
        image: shopImage(mediaUrl, storefrontImageSchema.parse(line.image), 'small'),
        quantity: line.quantity,
        pack:
          line.unitName === null || line.baseUnitName === null
            ? null
            : {
                unitName: line.unitName,
                baseUnitName: line.baseUnitName,
                quantity: plainQuantity(line.factor),
              },
        unitPrice: line.unitPrice,
        lineTotal: line.lineTotal,
      })),
    subtotal: order.subtotal,
    discount: order.discount,
    couponCode: order.couponCode,
    deliveryCharge: order.deliveryCharge,
    total: order.total,
    deliverySlot: slotOf(order),
  };
}

// Step 28a (decision 20): what the rider collects, the total less what the paid tries took, to the
// paisa and never below zero: a shopper who paid twice owes nothing at the door (the second
// payment is a refund, 27d). Four decimals, like every amount the API answers ("578.0000");
// "0.0000" for an order paid online
export function codAmountOf(total: string, paid: readonly string[]): string {
  const left = subtractMoney(total, sumMoney(paid));
  return compareMoney(left, '0') > 0 ? left : '0.0000';
}

// What a tracking link and the /track form show (26e's shopTrackingSchema): no name, phone,
// address or line, because the link gets forwarded. Each field picked by name, never `...order`.
// Step 28a: and its parcels, read by the caller (shop-orders.service.ts, as omnivo_shop)
export function trackingOf(
  order: OrderRow,
  lines: readonly OrderLineRow[],
  shipments: readonly ShopShipment[],
): ShopTracking {
  return {
    orderNo: numberOf(order),
    placedAt: order.createdAt.toISOString(),
    ...shopView(order),
    // Pieces, not lines: two face washes and a tea are 3 items
    itemCount: lines.reduce((count, line) => count + line.quantity, 0),
    total: order.total,
    paymentMethod: order.paymentMethod,
    shipments: [...shipments],
    // A day and hours name no person, so the forwarded link may show them
    deliverySlot: slotOf(order),
  };
}
