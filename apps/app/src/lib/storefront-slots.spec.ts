import { formatDate, formatTime } from '@omnivo/i18n/format';
import { describe, expect, it } from 'vitest';

import { cutoffChoices, SLOT_HOURS, slotHours, slotText } from './storefront-slots';

// The same formatters useLocale() hands a page, in each language
const en = {
  date: (date: Date) => formatDate(date, 'en'),
  time: (date: Date, timeZone: string) => formatTime(date, 'en', timeZone),
};
const bn = {
  date: (date: Date) => formatDate(date, 'bn'),
  time: (date: Date, timeZone: string) => formatTime(date, 'bn', timeZone),
};

describe('storefront slots', () => {
  it('lists every whole hour of the day, as the API keeps them', () => {
    expect(SLOT_HOURS).toHaveLength(24);
    expect(SLOT_HOURS[0]).toBe('00:00');
    expect(SLOT_HOURS[18]).toBe('18:00');
    expect(SLOT_HOURS[23]).toBe('23:00');
  });

  it('writes the hours with 24 hours, in the page digits', () => {
    expect(slotHours({ from: '18:00', to: '20:00' }, en)).toBe('18:00–20:00');
    expect(slotHours({ from: '09:00', to: '11:00' }, bn)).toBe('০৯:০০–১১:০০');
  });

  it('writes the day as the app writes a date, whatever the browser zone', () => {
    const slot = { date: '2026-12-08', from: '18:00', to: '20:00' };
    expect(slotText(slot, en)).toBe('8 Dec 2026, 18:00–20:00');
  });

  it('offers the usual cut-offs, plus a saved one that is not among them', () => {
    expect(cutoffChoices(60)).toEqual([0, 30, 60, 120, 180, 240, 360, 720]);
    expect(cutoffChoices(45)).toEqual([0, 30, 45, 60, 120, 180, 240, 360, 720]);
  });
});
