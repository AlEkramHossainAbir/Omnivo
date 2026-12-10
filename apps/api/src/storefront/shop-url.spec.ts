import { describe, expect, it } from 'vitest';

import { checkoutAddress, shopUrl } from './shop-url.js';

// Only the three fields shopUrl reads
type UrlConfig = Parameters<typeof shopUrl>[0];
const PRODUCTION: UrlConfig = { baseDomain: 'omnivosoft.com', shopScheme: 'https', shopPort: null };
const DEV: UrlConfig = { baseDomain: 'localhost', shopScheme: 'http', shopPort: 4321 };

describe('shopUrl (step 29f)', () => {
  it('uses the subdomain until the shop has an active own domain', () => {
    const shop = { subdomain: 'sunan', ownDomain: null };
    expect(shopUrl(PRODUCTION, shop, '/p/dates')).toBe('https://sunan.omnivosoft.com/p/dates');
    expect(shopUrl(DEV, shop)).toBe('http://sunan.localhost:4321');
  });

  it('uses the own domain once it is active', () => {
    const shop = { subdomain: 'sunan', ownDomain: 'www.sunanshop.com' };
    expect(shopUrl(PRODUCTION, shop, '/t/abc')).toBe('https://www.sunanshop.com/t/abc');
  });

  // The payment page comes back to the host the checkout ran on (its cookie is there)
  it('sends the gateway back to the host of the checkout', () => {
    const shop = { subdomain: 'sunan', ownDomain: 'www.sunanshop.com' };
    expect(checkoutAddress({ ...shop, onOwnDomain: false })).toEqual({
      subdomain: 'sunan',
      ownDomain: null,
    });
    expect(checkoutAddress({ ...shop, onOwnDomain: true })).toEqual(shop);
  });
});
