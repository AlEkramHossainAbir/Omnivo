import { describe, expect, it } from 'vitest';

import { bookingNote } from './booking-note.js';

describe('bookingNote', () => {
  it('says the item count alone when the order has no delivery time', () => {
    expect(bookingNote(1, null)).toBe('1 item');
    expect(bookingNote(3, null)).toBe('3 items');
  });

  it('adds the delivery time the shopper picked', () => {
    expect(bookingNote(3, { date: '2026-12-08', from: '18:00', to: '20:00' })).toBe(
      '3 items · Deliver on 8 Dec 2026, 18:00–20:00',
    );
  });
});
