import type { ShopDeliverySlot, ShopSlotChoice } from './storefront.js';
import { shiftIsoDate } from './journal.js';
import { todayIn } from './numbering.js';
import { atHourIn } from './report-schedules.js';

// Step 29d.3, moved here in 29d.6: which delivery slots are still open, worked out from the shop's
// saved slots, its time zone and one clock. Pure, so the API (the checkout's answer, placing an
// order) and the shop's mock source use the very same rule: the mock's Bento checkout offers what
// the API would offer, and a test against the mock proves the rule the API runs. The database half
// (counting the orders a slot took, its lock) stays in apps/api/src/storefront/slots.ts.

// One slot on one day that has not closed yet
export interface OpenSlot {
  slot: ShopDeliverySlot;
  // The shop's local day ("2026-12-08") and how far it is from today (0 today, 1 tomorrow)
  date: string;
  dayOffset: number;
  // The moment it stops taking orders: its start in the shop's time zone, less its cut-off
  closesAt: Date;
}

// The order the checkout lists them in: by start, then by end. "HH:00" strings sort in time order
export function bySlotTime(a: ShopDeliverySlot, b: ShopDeliverySlot): number {
  if (a.from !== b.from) return a.from < b.from ? -1 : 1;
  if (a.to !== b.to) return a.to < b.to ? -1 : 1;
  return 0;
}

// When a slot on one day closes. atHourIn turns the wall clock of the shop's zone into a moment,
// so a server in UTC and a shop in Dhaka agree on "6 pm"
export function slotClosesAt(date: string, slot: ShopDeliverySlot, timeZone: string): Date {
  const start = atHourIn(date, Number(slot.from.slice(0, 2)), timeZone);
  return new Date(start.getTime() - slot.cutoffMinutes * 60_000);
}

// Every slot of the next `slotDays` days (today first) that `now` has not closed. A closed slot is
// left out, never shown disabled: a shopper cannot do anything about the past. "Today" is the
// shop's today (todayIn), so at 1 am in Dhaka (7 pm UTC the day before) today is already the new
// day, as the shopper sees it
export function openSlots(
  slots: readonly ShopDeliverySlot[],
  slotDays: number,
  timeZone: string,
  now: Date,
): OpenSlot[] {
  const today = todayIn(timeZone, now);
  const sorted = [...slots].sort(bySlotTime);
  const open: OpenSlot[] = [];
  for (let dayOffset = 0; dayOffset < slotDays; dayOffset += 1) {
    const date = shiftIsoDate(today, dayOffset);
    for (const slot of sorted) {
      const closesAt = slotClosesAt(date, slot, timeZone);
      // At the very moment it closes it is closed: "orders until 4 pm" takes none at 4 pm
      if (now < closesAt) open.push({ slot, date, dayOffset, closesAt });
    }
  }
  return open;
}

// The key a count is filed under: the day and both hours, like the order keeps them
export function slotKey(date: string, from: string, to: string): string {
  return `${date} ${from}-${to}`;
}

// Whether a slot has no place left. null capacity = no limit
export function slotFull(slot: ShopDeliverySlot, taken: number): boolean {
  return slot.capacity !== null && taken >= slot.capacity;
}

// The checkout's choices: the open slots with whether each is full
export function slotChoicesOf(
  open: readonly OpenSlot[],
  taken: ReadonlyMap<string, number>,
): ShopSlotChoice[] {
  return open.map(({ slot, date, dayOffset }) => ({
    date,
    dayOffset,
    slotId: slot.id,
    from: slot.from,
    to: slot.to,
    zoneIds: slot.zoneIds,
    full: slotFull(slot, taken.get(slotKey(date, slot.from, slot.to)) ?? 0),
  }));
}
