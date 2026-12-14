import {
  designHas,
  openSlots,
  SHOP_ONLINE_CHANNELS,
  SHOP_SLOT_DAYS_DEFAULT,
  type ShopCheckoutSettings,
  type ShopCodCheck,
  type ShopCouponRule,
  type ShopDeliverySlot,
  type ShopDesignId,
  slotChoicesOf,
} from '@omnivo/contracts';

import { mockShop } from './shop';

// Step 26c: what the mock shop offers at checkout. The zones and charges are Figma's
// (checkout_process: Inside Dhaka ৳80, Outside Dhaka ৳120); the amounts are the ones CLAUDE.md's
// storefront section uses in its examples ("Free delivery on orders over ৳1,000").
export const mockCheckoutSettings = {
  zones: [
    { id: 'inside_dhaka', name: 'Inside Dhaka', charge: '80' },
    { id: 'outside_dhaka', name: 'Outside Dhaka', charge: '120' },
  ],
  paymentMethods: ['cod', 'online'],
  freeDeliveryFrom: '1000',
  // Low enough that one face wash and a tea pack reach it, high enough that a test can go under it
  minimumOrder: '300',
  // Step 29d.6: Classic's answer, which has neither (decision E2). mockCheckoutFor() below gives a
  // design with the features its buttons and open slots
  onlineChannels: [],
  slots: [],
} satisfies ShopCheckoutSettings;

// Step 29d.6: the slots the mock shop saved, as the ERP's Delivery times card saves them. Inside
// Dhaka only: Outside Dhaka goes with a courier, and couriers do not promise a time (10.2). No
// capacity: every e2e test places its orders on one shared server, so a capacity would fill up
// for the tests that come later (the reason EID100 starts used up). A test of a full slot makes
// its own source with its own slots (orders.spec.ts). The morning slot closes an hour before it
// starts, so tomorrow's morning is always open: a test never finds no slot to pick, whatever the
// time it runs
export const mockSavedSlots: ShopDeliverySlot[] = [
  {
    id: 'slot-morning',
    from: '10:00',
    to: '12:00',
    zoneIds: ['inside_dhaka'],
    cutoffMinutes: 60,
    capacity: null,
  },
  {
    id: 'slot-evening',
    from: '18:00',
    to: '20:00',
    zoneIds: ['inside_dhaka'],
    cutoffMinutes: 120,
    capacity: null,
  },
];

// Step 29d.6: what the mock's checkout and its order book read, in the shape of the API's
// CheckoutRules (apps/api/src/storefront/public-storefront.service.ts): the answer's fixed part,
// plus the saved slots and what turns them into choices. The choices depend on the clock and on
// the orders already in each slot, so they are worked out on every read (mockCheckoutAnswer)
export interface MockCheckout {
  settings: ShopCheckoutSettings;
  deliverySlots: ShopDeliverySlot[];
  slotDays: number;
  timeZone: string;
  // Step 34a: how a Cash on Delivery order is checked. Not in the answer: the checkout learns it
  // from what Confirm Order answers
  codCheck: ShopCodCheck;
}

// The mock shop has saved all three buttons and both slots, whatever its design. Like the API, a
// design gets them only with the feature (decision E2): Classic's answer stays the one above, so
// its checkout and its tests see no change
export function mockCheckoutFor(
  design: ShopDesignId,
  deliverySlots: ShopDeliverySlot[] = mockSavedSlots,
  codCheck: ShopCodCheck = 'sms_code',
): MockCheckout {
  const online = mockCheckoutSettings.paymentMethods.includes('online');
  return {
    settings: {
      ...mockCheckoutSettings,
      // The buttons only while Pay online is offered: they are Pay online, split
      onlineChannels:
        designHas(design, 'online_channels') && online ? [...SHOP_ONLINE_CHANNELS] : [],
    },
    deliverySlots: designHas(design, 'delivery_slots') ? deliverySlots : [],
    slotDays: SHOP_SLOT_DAYS_DEFAULT,
    timeZone: mockShop.timeZone,
    codCheck,
  };
}

// The checkout settings answer at `now`: the open slots, each marked full once `taken` (the
// orders in it, by slotKey) reaches its capacity. The same two functions as the API's answer
// (contracts' storefront-slots.ts), so the mock offers what the API would
export function mockCheckoutAnswer(
  checkout: MockCheckout,
  now: Date,
  taken: ReadonlyMap<string, number>,
): ShopCheckoutSettings {
  if (checkout.deliverySlots.length === 0) return checkout.settings;
  const open = openSlots(checkout.deliverySlots, checkout.slotDays, checkout.timeZone, now);
  return { ...checkout.settings, slots: slotChoicesOf(open, taken) };
}

// Step 27c: the mock's coupons, as the API's quote reads them (ShopCouponRule in the contracts),
// judged with the same judgeShopCoupon(). How many orders have each one is not kept here: the mock
// counts its own order book (orders.ts → couponUses), like the API counts its orders table.
// One of each case the promo box has words for:
// - WELCOME10: a percent with a most it takes off, once per mobile number (the ERP mockup's)
// - FLAT50: a fixed amount from a minimum
// - OLD2025: ended (its last day has passed)
// - EID100: used up from the start, by the demo order W-000121 (demo-orders.ts). A coupon a test
//   uses up would be used up for every later test: the shop's server is shared by all of them
// - SOON: not started, which the shopper is told is unknown (27c's decision 3)
// Any other code is unknown
export const mockCoupons: ShopCouponRule[] = [
  {
    code: 'WELCOME10',
    discount: { kind: 'percent', value: 10 },
    upTo: '200',
    minimum: null,
    startsOn: null,
    lastDay: null,
    usageLimit: null,
    onePerPhone: true,
  },
  {
    code: 'FLAT50',
    discount: { kind: 'amount', value: '50' },
    upTo: null,
    minimum: '500',
    startsOn: null,
    lastDay: null,
    usageLimit: null,
    onePerPhone: false,
  },
  {
    code: 'OLD2025',
    discount: { kind: 'percent', value: 20 },
    upTo: null,
    minimum: null,
    startsOn: null,
    lastDay: '2025-12-31',
    usageLimit: null,
    onePerPhone: false,
  },
  {
    code: 'EID100',
    discount: { kind: 'amount', value: '100' },
    upTo: null,
    minimum: null,
    startsOn: null,
    lastDay: null,
    usageLimit: 1,
    onePerPhone: false,
  },
  {
    code: 'SOON',
    discount: { kind: 'percent', value: 15 },
    upTo: null,
    minimum: null,
    startsOn: '2099-01-01',
    lastDay: null,
    usageLimit: null,
    onePerPhone: false,
  },
];
