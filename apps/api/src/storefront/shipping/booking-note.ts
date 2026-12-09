import type { ShopOrderSlot } from '@omnivo/contracts';

import { formatIsoDate } from '../../reports/export/format.js';

// Step 29d.7 (decision E4): the line the courier's rider reads with the parcel (Steadfast's
// `note`). "3 items", and the delivery time the shopper picked when there is one:
// "3 items · Deliver on 8 Dec 2026, 18:00–20:00". English, whatever the shop's language: the
// courier's panel and its riders read the booking in English, as they read the CSV's columns.
// The time is the shop's own (whole hours in its time zone, as the order stores it), so nothing
// here converts a time zone.
export function bookingNote(count: number, slot: ShopOrderSlot | null): string {
  const items = `${String(count)} ${count === 1 ? 'item' : 'items'}`;
  if (slot === null) return items;
  // An en dash between the hours, as the ERP and the shop write a time range
  return `${items} · Deliver on ${formatIsoDate(slot.date, 'en')}, ${slot.from}–${slot.to}`;
}
