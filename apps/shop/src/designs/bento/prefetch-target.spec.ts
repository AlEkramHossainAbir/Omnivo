import { describe, expect, it } from 'vitest';

import { prefetchTarget } from './prefetch-target';

const here = new URL('https://sunanmart.omnivosoft.com/c/honey?sort=price_asc');

describe('prefetchTarget', () => {
  it('gives the whole address of a page in the same shop', () => {
    expect(prefetchTarget('/p/sundarban-honey-500g', here)).toBe(
      'https://sunanmart.omnivosoft.com/p/sundarban-honey-500g',
    );
    // A relative link is read against the page on screen
    expect(prefetchTarget('ghee', here)).toBe('https://sunanmart.omnivosoft.com/c/ghee');
  });

  it('drops the #part, so one page is fetched once', () => {
    expect(prefetchTarget('/p/dates#photos', here)).toBe(
      'https://sunanmart.omnivosoft.com/p/dates',
    );
  });

  it('never fetches the page on screen', () => {
    expect(prefetchTarget('/c/honey?sort=price_asc', here)).toBeNull();
    expect(prefetchTarget('#main', here)).toBeNull();
    // The same list in another order is another page
    expect(prefetchTarget('/c/honey?sort=name', here)).toBe(
      'https://sunanmart.omnivosoft.com/c/honey?sort=name',
    );
  });

  it('never fetches another site', () => {
    expect(prefetchTarget('https://facebook.com/sunanmart', here)).toBeNull();
    // Another shop on the same base domain is another site for the router too
    expect(prefetchTarget('https://nirvorshop.omnivosoft.com/', here)).toBeNull();
  });

  it('never fetches the API, the checkout or an order', () => {
    for (const href of [
      '/api/cart/quote',
      '/checkout',
      '/checkout/verify',
      '/checkout/pay/return',
      '/order/W-000123',
    ]) {
      expect(prefetchTarget(href, here)).toBeNull();
    }
    // Only whole parts of the path: an address that only starts with the same letters is fetched
    expect(prefetchTarget('/apiary', here)).not.toBeNull();
    expect(prefetchTarget('/orders-of-the-day', here)).not.toBeNull();
  });

  it('refuses an address it cannot read', () => {
    expect(prefetchTarget('http://[::1', here)).toBeNull();
  });
});
