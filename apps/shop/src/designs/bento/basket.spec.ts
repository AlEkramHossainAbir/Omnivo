import type { ShopCartQuote } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { basketBarShows, cartKey, freeDeliveryProgress } from './basket';

// A quote with no lines: only the free-delivery fields matter here
function quote(fields: Partial<ShopCartQuote>): ShopCartQuote {
  return {
    lines: [],
    itemCount: 3,
    subtotal: '740.0000',
    discount: '0.0000',
    coupon: { status: 'none' },
    deliveryCharge: null,
    freeDelivery: false,
    total: '740.0000',
    belowMinimum: false,
    freeDeliveryFrom: '1000.0000',
    freeDeliveryLeft: '260.0000',
    ...fields,
  };
}

describe('basketBarShows', () => {
  it('shows on the pages a shopper browses', () => {
    for (const path of ['/', '/c/all', '/c/honey', '/search', '/p/neem-honey', '/pages/about']) {
      expect(basketBarShows(path)).toBe(true);
    }
  });

  it('stays off the checkout and the order pages', () => {
    for (const path of [
      '/checkout',
      '/checkout/',
      '/checkout/verify',
      '/checkout/paid',
      '/order/W-000123',
      '/t/abcdefghijklmnopqrstuv',
      '/track',
    ]) {
      expect(basketBarShows(path)).toBe(false);
    }
  });

  it('matches whole parts of the path only', () => {
    // A product whose slug starts like a flow page is still a product
    expect(basketBarShows('/p/checkout-basket')).toBe(true);
    expect(basketBarShows('/checkout-help')).toBe(true);
    expect(basketBarShows('/tracker')).toBe(true);
  });
});

describe('cartKey', () => {
  it('is the same for the same cart and different for another count', () => {
    const lines = [{ listingId: 'a', quantity: 1 }];
    expect(cartKey(lines)).toBe(cartKey([{ listingId: 'a', quantity: 1 }]));
    expect(cartKey(lines)).not.toBe(cartKey([{ listingId: 'a', quantity: 2 }]));
  });
});

describe('freeDeliveryProgress', () => {
  it('fills the bar by the share already in the cart, with the quote’s own amount', () => {
    expect(freeDeliveryProgress(quote({}))).toEqual({
      free: false,
      left: '260.0000',
      percent: 74,
    });
  });

  it('is full once the order is free', () => {
    const free = quote({ freeDelivery: true, freeDeliveryLeft: '0.0000' });
    expect(freeDeliveryProgress(free)).toEqual({ free: true, left: '0.0000', percent: 100 });
  });

  it('never shows a full bar before it is free', () => {
    const almost = quote({ freeDeliveryLeft: '0.5000' });
    expect(freeDeliveryProgress(almost)).toMatchObject({ free: false, percent: 99 });
  });

  it('draws no bar for a shop with no free delivery', () => {
    expect(freeDeliveryProgress(quote({ freeDeliveryFrom: null, freeDeliveryLeft: null }))).toBe(
      null,
    );
  });
});
