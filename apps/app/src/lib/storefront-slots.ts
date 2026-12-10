import type { ShopOrderSlot } from '@omnivo/contracts';

// Step 29d.5: how the ERP writes a delivery slot. The shop says "Today, 6 – 8 pm" to a shopper;
// the ERP is a business screen that writes every time with 24 hours ("10:42", formatTime), so a
// slot is "18:00–20:00" here, in the page's digits.

// The hours a slot may start or end at, as the API keeps them ("00:00" … "23:00")
export const SLOT_HOURS = Array.from(
  { length: 24 },
  (_, hour) => `${String(hour).padStart(2, '0')}:00`,
);

// How long before its start a slot closes, as the editor offers it. The API takes any whole minute
// from 0 to 720; these are the ones a shop asks for. A saved value not in the list (typed into the
// API by hand) is added to the select, so the box never shows a value it has no choice for
export const SLOT_CUTOFFS = [0, 30, 60, 120, 180, 240, 360, 720] as const;

export function cutoffChoices(saved: number): number[] {
  const choices: number[] = [...SLOT_CUTOFFS];
  if (!choices.includes(saved)) choices.push(saved);
  return choices.sort((a, b) => a - b);
}

interface SlotFormat {
  date: (date: Date) => string;
  time: (date: Date, timeZone: string) => string;
}

// "18:00" in the page's digits ("১৮:০০"). The hour is a wall-clock time with no day, so it is read
// and written in UTC: the browser's own zone could move it (a laptop in another zone)
export function slotHour(hour: string, format: SlotFormat): string {
  return format.time(new Date(`2000-01-01T${hour}:00Z`), 'UTC');
}

// "18:00–20:00"
export function slotHours(slot: Pick<ShopOrderSlot, 'from' | 'to'>, format: SlotFormat): string {
  return `${slotHour(slot.from, format)}–${slotHour(slot.to, format)}`;
}

// "8 Dec 2026, 18:00–20:00". The date is the shop's own day (the API copied it), so it is read as a
// local date with no time zone, the way the app reads every ISO date
export function slotText(slot: ShopOrderSlot, format: SlotFormat): string {
  return `${format.date(new Date(`${slot.date}T00:00:00`))}, ${slotHours(slot, format)}`;
}
