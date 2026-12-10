import type { ShopOrderSlot, ShopSlotChoice } from '@omnivo/contracts';
import { formatDayMonth, formatTime, type Language } from '@omnivo/i18n';

import type { ShopLocale } from './locale';

// Step 29d.6: a delivery time in the shop's words, worked out on the server (the pages' frontmatter)
// and handed to the browser as text, like every other word of the shop. In 24 hours ("18:00 –
// 20:00"), like every time the shop already shows (formatDateTime on the order and tracking pages)
// and the ERP's order page: the shopper and the shop's staff read the same hours. No time-zone math
// here: a slot's hours are already the shop's wall clock ("HH:00"), and its date is the shop's day.

// An ISO day at an hour, in UTC. formatTime is asked for UTC below, so the hour comes back as it was
// written, whatever the server's own zone
function at(isoDate: string, hour: number): Date {
  return new Date(`${isoDate}T${String(hour).padStart(2, '0')}:00:00Z`);
}

// "Thu", "বৃহস্পতি". In UTC, for the same reason
const WEEKDAY = {
  en: new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }),
  bn: new Intl.DateTimeFormat('bn-BD', { weekday: 'short', timeZone: 'UTC' }),
} satisfies Record<Language, Intl.DateTimeFormat>;

// "18:00", "১৮:০০"
function hourText(hour: string, language: Language): string {
  return formatTime(at('2026-01-01', Number(hour.slice(0, 2))), language, 'UTC');
}

// "18:00 – 20:00"
export function slotHours({ t, language }: ShopLocale, slot: Pick<ShopOrderSlot, 'from' | 'to'>) {
  return t('shop.slots.hours', {
    from: hourText(slot.from, language),
    to: hourText(slot.to, language),
  });
}

// "Thu 10 Dec". Noon, not midnight: formatDayMonth reads the server's own zone, and noon UTC is the
// same day in every zone from UTC−11 to UTC+11
export function slotDay({ t, language }: ShopLocale, isoDate: string): string {
  const noon = at(isoDate, 12);
  return t('shop.slots.day', {
    weekday: WEEKDAY[language].format(noon),
    date: formatDayMonth(noon, language),
  });
}

// A choice at checkout: "Today" and "Tomorrow" from the API's dayOffset (the shop's today, never the
// server's), then the weekday and the date
export function slotChoiceDay(locale: ShopLocale, choice: ShopSlotChoice): string {
  if (choice.dayOffset === 0) return locale.t('shop.slots.today');
  if (choice.dayOffset === 1) return locale.t('shop.slots.tomorrow');
  return slotDay(locale, choice.date);
}

// An order's time on its pages: "Thu 10 Dec, 18:00 – 20:00". Never "Today": the page is read on
// other days too
export function orderSlotText(locale: ShopLocale, slot: ShopOrderSlot): string {
  return locale.t('shop.slots.when', {
    day: slotDay(locale, slot.date),
    hours: slotHours(locale, slot),
  });
}
