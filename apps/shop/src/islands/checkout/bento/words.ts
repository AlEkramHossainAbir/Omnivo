import type { ShopCheckoutSettings } from '@omnivo/contracts';

import type { ShopLocale } from '../../../lib/locale';
import { slotChoiceDay, slotHours } from '../../../lib/slot-text';
import { type PaymentChoice, paymentChoices, slotValue } from '../checkout';

// Step 29c.6: the words only Bento's checkout sheet uses, translated on the server by the page and
// handed to the island as one prop, like Classic's (islands/checkout/words.ts). The form's checks,
// its errors and the coupon's lines stay Classic's words: the same rules say the same things in
// every design. Only this file's types reach the browser.
export function bentoCheckoutWords({ t }: ShopLocale) {
  return {
    title: t('shop.bento.checkout.title'),
    basket: t('shop.bento.checkout.basket'),
    details: t('shop.bento.checkout.details'),
    name: t('shop.bento.checkout.name'),
    phone: t('shop.bento.checkout.phone'),
    phoneHint: t('shop.bento.checkout.phoneHint'),
    address: t('shop.bento.checkout.address'),
    addressPlaceholder: t('shop.bento.checkout.addressPlaceholder'),
    area: t('shop.bento.checkout.area'),
    payment: t('shop.bento.checkout.payment'),
    codLine: t('shop.bento.checkout.codLine'),
    onlineLine: t('shop.bento.checkout.onlineLine'),
    promoPlaceholder: t('shop.bento.checkout.promoPlaceholder'),
    apply: t('shop.bento.checkout.apply'),
    subtotal: t('shop.bento.basket.subtotal'),
    delivery: t('shop.bento.checkout.delivery'),
    outOfStock: t('shop.bento.basket.outOfStock'),
    less: t('shop.bento.card.less', { name: '{{name}}' }),
    more: t('shop.bento.card.more', { name: '{{name}}' }),
    placeOrder: t('shop.bento.checkout.placeOrder', { amount: '{{amount}}' }),
    placeOrderPlain: t('shop.bento.checkout.placeOrderPlain'),
    emptyTitle: t('shop.bento.basket.emptyTitle'),
    emptyText: t('shop.bento.basket.emptyText'),
    // Step 29d.6
    time: t('shop.bento.checkout.time'),
    full: t('shop.bento.checkout.full'),
  };
}

export type BentoCheckoutWords = ReturnType<typeof bentoCheckoutWords>;

// A delivery area as one of Option C's slot rows: the name on the left, the charge on the right.
// Classic's cards put both in one label ("Inside Dhaka — ৳80"); the row needs them apart
export interface BentoZoneRow {
  id: string;
  name: string;
  charge: string;
}

export function bentoZoneRows({ money }: ShopLocale, settings: ShopCheckoutSettings) {
  return settings.zones.map((zone): BentoZoneRow => ({
    id: zone.id,
    name: zone.name,
    charge: money(zone.charge),
  }));
}

// Step 29d.6: one payment row: Cash on Delivery, one Pay online, or one of the shop's buttons for it
// (bKash, Nagad, Card), with its name and the line under it
export interface BentoPaymentRow {
  id: PaymentChoice;
  label: string;
  line: string;
}

export function bentoPaymentRows({ t }: ShopLocale, settings: ShopCheckoutSettings) {
  return paymentChoices(settings.paymentMethods, settings.onlineChannels).map(
    (choice): BentoPaymentRow => {
      switch (choice) {
        case 'cod':
          return {
            id: choice,
            label: t('shop.checkout.cod'),
            line: t('shop.bento.checkout.codLine'),
          };
        case 'online':
          return {
            id: choice,
            label: t('shop.checkout.online'),
            line: t('shop.bento.checkout.onlineLine'),
          };
        default:
          return {
            id: choice,
            label: t(`shop.checkout.channels.${choice}`),
            line: t(`shop.bento.checkout.channelLines.${choice}`),
          };
      }
    },
  );
}

// Step 29d.6: each open time's words, by its radio's value (slotValue): the day ("Today") and the
// hours ("18:00 – 20:00"). The island keeps the answer's choices themselves (which zone, full) and
// looks their words up here: the hook filters and marks the choices, the page only says them
export interface BentoSlotWords {
  day: string;
  hours: string;
}

export function bentoSlotWords(
  locale: ShopLocale,
  settings: ShopCheckoutSettings,
): Record<string, BentoSlotWords> {
  return Object.fromEntries(
    settings.slots.map((slot) => [
      slotValue(slot),
      { day: slotChoiceDay(locale, slot), hours: slotHours(locale, slot) },
    ]),
  );
}
