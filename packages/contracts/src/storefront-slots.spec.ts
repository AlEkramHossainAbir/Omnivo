import { describe, expect, it } from 'vitest';

import type { ShopDeliverySlot } from './storefront.js';
import { openSlots, slotChoicesOf, slotClosesAt, slotKey } from './storefront-slots.js';

const DHAKA = 'Asia/Dhaka'; // UTC+6, no clock change

function slot(over: Partial<ShopDeliverySlot> = {}): ShopDeliverySlot {
  return {
    id: 'evening',
    from: '18:00',
    to: '20:00',
    zoneIds: ['inside-dhaka'],
    cutoffMinutes: 120,
    capacity: null,
    ...over,
  };
}

describe('slotClosesAt', () => {
  it('is the start in the shop time zone less the cut-off', () => {
    // 18:00 in Dhaka is 12:00 UTC; two hours before is 10:00 UTC
    expect(slotClosesAt('2026-12-08', slot(), DHAKA).toISOString()).toBe(
      '2026-12-08T10:00:00.000Z',
    );
  });
});

describe('openSlots', () => {
  it('lists today and tomorrow by day, then by start time', () => {
    const morning = slot({ id: 'morning', from: '10:00', to: '12:00', cutoffMinutes: 0 });
    // 08:00 in Dhaka: both of today's slots are still open
    const open = openSlots([slot(), morning], 2, DHAKA, new Date('2026-12-08T02:00:00Z'));
    expect(open.map((o) => `${String(o.dayOffset)} ${o.date} ${o.slot.id}`)).toEqual([
      '0 2026-12-08 morning',
      '0 2026-12-08 evening',
      '1 2026-12-09 morning',
      '1 2026-12-09 evening',
    ]);
  });

  it('leaves out a slot at the moment it closes', () => {
    // 16:00 in Dhaka is the evening slot's cut-off: closed, so only tomorrow's is left
    const open = openSlots([slot()], 2, DHAKA, new Date('2026-12-08T10:00:00Z'));
    expect(open.map((o) => o.date)).toEqual(['2026-12-09']);
    // A minute earlier it is open
    const before = openSlots([slot()], 2, DHAKA, new Date('2026-12-08T09:59:00Z'));
    expect(before.map((o) => o.date)).toEqual(['2026-12-08', '2026-12-09']);
  });

  it("counts today in the shop's time zone, not UTC", () => {
    // 19:30 UTC on the 7th is 01:30 on the 8th in Dhaka: today is the 8th there
    const open = openSlots([slot()], 1, DHAKA, new Date('2026-12-07T19:30:00Z'));
    expect(open.map((o) => `${String(o.dayOffset)} ${o.date}`)).toEqual(['0 2026-12-08']);
  });
});

describe('slotChoicesOf', () => {
  it('marks a slot full once its orders reach the capacity, and never one with no limit', () => {
    const limited = slot({ capacity: 2 });
    const open = openSlots(
      [limited, slot({ id: 'free', from: '20:00', to: '22:00' })],
      1,
      DHAKA,
      new Date('2026-12-08T02:00:00Z'),
    );
    const taken = new Map([
      [slotKey('2026-12-08', '18:00', '20:00'), 2],
      [slotKey('2026-12-08', '20:00', '22:00'), 40],
    ]);
    expect(slotChoicesOf(open, taken).map((c) => [c.slotId, c.full])).toEqual([
      ['evening', true],
      ['free', false],
    ]);
    // One place left
    expect(
      slotChoicesOf(open, new Map([[slotKey('2026-12-08', '18:00', '20:00'), 1]]))[0]?.full,
    ).toBe(false);
  });
});
