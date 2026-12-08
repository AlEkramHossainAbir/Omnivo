import { CustomerSupportIcon, Location01Icon } from '@hugeicons/core-free-icons';
import { bentoSettingsSchema, type ShopCheckoutSettings } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { mockCheckoutSettings } from '../../data/mock/checkout';
import { shopLocale } from '../../lib/locale';
import { promiseCards } from './promises';

const locale = await shopLocale('en');
const shop = { hotline: '+880 1786 120356' };
const none = bentoSettingsSchema.parse({});

function titles(checkout: ShopCheckoutSettings): string[] {
  return promiseCards(none, checkout, shop, locale).map((card) => card.title);
}

describe('promiseCards', () => {
  it('draws the tenant’s cards as written, with their icons', () => {
    const settings = bentoSettingsSchema.parse({
      promises: [
        { icon: 'origin', title: 'From Sundarban', line: 'Honey from the forest' },
        { icon: 'support', title: 'We answer', line: '' },
      ],
    });
    // The tenant's cards need no checkout settings (designs/needs.ts loads none)
    expect(promiseCards(settings, null, shop, locale)).toEqual([
      { icon: Location01Icon, title: 'From Sundarban', line: 'Honey from the forest' },
      { icon: CustomerSupportIcon, title: 'We answer', line: '' },
    ]);
  });

  it('says the shop’s facts when the tenant wrote none', () => {
    const cards = promiseCards(none, mockCheckoutSettings, shop, locale);
    expect(cards.map(({ title, line }) => ({ title, line }))).toEqual([
      { title: 'Home delivery', line: 'Inside Dhaka ৳80 · Outside Dhaka ৳120' },
      { title: 'Free delivery', line: 'On orders from ৳1,000' },
      { title: 'Cash on Delivery', line: 'Or pay online when you order' },
      { title: 'Track your order', line: 'With the order number and your mobile number' },
    ]);
  });

  it('never promises free delivery the shop does not give; the hotline takes its place', () => {
    expect(titles({ ...mockCheckoutSettings, freeDeliveryFrom: null })).toEqual([
      'Home delivery',
      'Cash on Delivery',
      'Track your order',
      'Hotline',
    ]);
  });

  it('names only the ways to pay the shop takes', () => {
    const line = (methods: ShopCheckoutSettings['paymentMethods']) =>
      promiseCards(none, { ...mockCheckoutSettings, paymentMethods: methods }, shop, locale)[2];
    expect(line(['cod'])).toMatchObject({
      title: 'Cash on Delivery',
      line: 'Pay the rider when your order comes',
    });
    expect(line(['online'])).toMatchObject({ title: 'Pay online' });
  });

  it('draws nothing without the tenant’s cards or the checkout settings', () => {
    expect(promiseCards(none, null, shop, locale)).toEqual([]);
  });
});
