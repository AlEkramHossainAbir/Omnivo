import { shopOrderSchema, shopTrackingSchema } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import {
  codAmountOf,
  historyOf,
  type OrderLineRow,
  orderOf,
  type OrderRow,
  trackingOf,
  waitsForCall,
} from './order-view.js';

const TENANT = '0193a000-0000-7000-8000-000000000001';
const ORDER = '0193a000-0000-7000-8000-000000000002';
const MEDIA = 'https://media.example.com';

const PLACED = new Date('2026-11-17T04:00:00.000Z');
const CONFIRMED = new Date('2026-11-17T04:02:10.000Z');

function order(overrides: Partial<OrderRow> = {}): OrderRow {
  return {
    id: ORDER,
    createdAt: PLACED,
    updatedAt: CONFIRMED,
    updatedBy: null,
    version: 2,
    tenantId: TENANT,
    orderNo: 'W-000123',
    status: 'confirmed',
    customerName: 'Nusrat Jahan',
    phone: '01786120356',
    address: 'House 12, Road 5, Mirpur 10, Dhaka',
    zoneId: 'inside_dhaka',
    zoneName: 'Inside Dhaka',
    paymentMethod: 'cod',
    subtotal: '498.0000',
    discount: '0.0000',
    couponId: null,
    couponCode: null,
    deliveryCharge: '80.0000',
    total: '578.0000',
    orderTokenHash: 'a'.repeat(64),
    trackingTokenHash: 'b'.repeat(64),
    codeHash: null,
    codeExpiresAt: null,
    codeSentAt: null,
    codeSends: null,
    codeTriesLeft: null,
    confirmedAt: CONFIRMED,
    packedAt: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    returnedAt: null,
    // Step 27b: the ERP documents and their notes; the shop's views read none of them
    salesOrderId: null,
    deliveryId: null,
    invoiceId: null,
    salesReturnId: null,
    documentError: null,
    cancelReason: null,
    // Step 29d: no delivery slot; 29d.3's tests pass one through overrides
    deliverySlotDate: null,
    deliverySlotFrom: null,
    deliverySlotTo: null,
    deliverySlotClosesAt: null,
    // Step 34a: placed with a phone code, so nobody has to call
    codCheck: 'sms_code',
    calledAt: null,
    calledBy: null,
    // Step 35a: a guest's order
    shopperId: null,
    shopperAdded: false,
    chatDraftId: null,
    ...overrides,
  };
}

function line(position: number, quantity: number, name: string): OrderLineRow {
  return {
    tenantId: TENANT,
    orderId: ORDER,
    position,
    listingId: `0193a000-0000-7000-8000-00000000010${String(position)}`,
    productId: '0193a000-0000-7000-8000-000000000201',
    variantId: '0193a000-0000-7000-8000-000000000301',
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    name,
    packSize: '150ml',
    originCountry: null,
    image: { id: '0193a000-0000-7000-8000-000000000401', alt: name },
    quantity,
    unitPrice: '229.0000',
    lineTotal: (229 * quantity).toFixed(4),
    // Step 43: sold by the base unit
    unitId: null,
    factor: '1.000000',
    unitName: null,
    baseUnitName: null,
  };
}

// Out of their order on purpose: the page lists them as the cart did
const LINES = [line(2, 1, 'Stevia'), line(1, 2, 'Neem face wash')];

describe('order view', () => {
  it('reads the timeline from the step columns, oldest first', () => {
    expect(historyOf(order())).toEqual([
      { status: 'pending', at: PLACED.toISOString() },
      { status: 'confirmed', at: CONFIRMED.toISOString() },
    ]);
    // A return before the delivery (a parcel refused at the door): by time, not by the list
    const returned = order({
      status: 'returned',
      shippedAt: new Date('2026-11-18T05:00:00.000Z'),
      returnedAt: new Date('2026-11-19T09:00:00.000Z'),
    });
    expect(historyOf(returned).map((step) => step.status)).toEqual([
      'pending',
      'confirmed',
      'shipped',
      'returned',
    ]);
  });

  it('gives the browser that placed it the whole order, lines in the cart order', () => {
    const answer = shopOrderSchema.parse(orderOf(order(), LINES, MEDIA));
    expect(answer).toMatchObject({ orderNo: 'W-000123', phone: '01786120356', total: '578.0000' });
    expect(answer.lines.map((item) => item.name)).toEqual(['Neem face wash', 'Stevia']);
    expect(answer.lines[0]?.image.url).toBe(
      `${MEDIA}/storefront/0193a000-0000-7000-8000-000000000401/small.webp`,
    );
  });

  it('gives a tracking link no name, phone, address or line', () => {
    const answer = shopTrackingSchema.parse(trackingOf(order(), LINES, []));
    expect(answer).toEqual({
      orderNo: 'W-000123',
      placedAt: PLACED.toISOString(),
      status: 'confirmed',
      history: historyOf(order()),
      itemCount: 3,
      total: '578.0000',
      paymentMethod: 'cod',
      shipments: [],
      // Step 29d: a day and hours, never a person's details
      deliverySlot: null,
      waitsForCall: false,
    });
  });

  // Step 34a: to the database the order is confirmed (it has its number); its shopper was told
  // "we'll call you"
  it('shows an order nobody has called about as placed, and as confirmed at the call', () => {
    const waiting = order({ codCheck: 'call' });
    expect(waitsForCall(waiting)).toBe(true);
    const view = shopOrderSchema.parse(orderOf(waiting, LINES, MEDIA));
    expect(view).toMatchObject({ status: 'pending', waitsForCall: true });
    expect(view.history).toEqual([{ status: 'pending', at: PLACED.toISOString() }]);

    const calledAt = new Date('2026-11-17T09:30:00.000Z');
    const after = trackingOf(order({ codCheck: 'call', calledAt }), LINES, []);
    expect(after).toMatchObject({ status: 'confirmed', waitsForCall: false });
    expect(after.history.at(-1)).toEqual({ status: 'confirmed', at: calledAt.toISOString() });
  });

  it('waits for no call once cancelled, nor in the other checks', () => {
    const cancelled = order({ codCheck: 'call', status: 'cancelled', cancelledAt: CONFIRMED });
    expect(waitsForCall(cancelled)).toBe(false);
    expect(orderOf(cancelled, LINES, MEDIA).history.map((step) => step.status)).toEqual([
      'pending',
      'cancelled',
    ]);
    for (const codCheck of ['none', 'sms_code', null] as const) {
      expect(waitsForCall(order({ codCheck }))).toBe(false);
    }
  });

  it('refuses to show an order without a number', () => {
    expect(() => trackingOf(order({ orderNo: null }), LINES, [])).toThrow(/no number/);
  });

  // Step 28a: the parcels the caller read, as they came
  it('gives a tracking link its parcels', () => {
    const parcel = {
      courier: 'steadfast' as const,
      trackingCode: 'SFR2611230042',
      trackingUrl: 'https://steadfast.com.bd/t/SFR2611230042',
      events: [{ status: 'booked' as const, at: PLACED.toISOString(), note: null }],
    };
    const answer = shopTrackingSchema.parse(trackingOf(order(), LINES, [parcel]));
    expect(answer.shipments).toEqual([parcel]);
  });
});

describe('what the rider collects (step 28a.3)', () => {
  it('is the total less what was paid, never below zero', () => {
    expect(codAmountOf('578.0000', [])).toBe('578.0000');
    expect(codAmountOf('578.0000', ['578.0000'])).toBe('0.0000');
    // Paid twice (a second tab): nothing at the door, the second payment is a refund
    expect(codAmountOf('578.0000', ['578.0000', '578.0000'])).toBe('0.0000');
    expect(codAmountOf('578.5000', ['100.0000'])).toBe('478.5000');
  });
});
