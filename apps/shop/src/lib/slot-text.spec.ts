import type { ShopSlotChoice } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { shopLocale } from './locale';
import { orderSlotText, slotChoiceDay, slotHours } from './slot-text';

// Step 29d.6: a delivery time in the shop's words, in both languages
const en = await shopLocale('en');
const bn = await shopLocale('bn');

function choice(over: Partial<ShopSlotChoice>): ShopSlotChoice {
  return {
    date: '2026-12-10',
    dayOffset: 2,
    slotId: 'slot-evening',
    from: '18:00',
    to: '20:00',
    zoneIds: ['inside_dhaka'],
    full: false,
    ...over,
  };
}

describe('slot text', () => {
  it('writes the hours in 24 hours, in the shop digits', () => {
    expect(slotHours(en, { from: '08:00', to: '10:00' })).toBe('08:00 – 10:00');
    expect(slotHours(bn, { from: '18:00', to: '20:00' })).toBe('১৮:০০ – ২০:০০');
  });

  it('says Today and Tomorrow from the API offset, then the weekday and date', () => {
    expect(slotChoiceDay(en, choice({ dayOffset: 0 }))).toBe('Today');
    expect(slotChoiceDay(bn, choice({ dayOffset: 1 }))).toBe('আগামীকাল');
    // 10 Dec 2026 is a Thursday
    expect(slotChoiceDay(en, choice({}))).toBe('Thu 10 Dec');
  });

  it("writes an order's time with its day, never Today", () => {
    expect(orderSlotText(en, { date: '2026-12-10', from: '18:00', to: '20:00' })).toBe(
      'Thu 10 Dec, 18:00 – 20:00',
    );
  });
});
