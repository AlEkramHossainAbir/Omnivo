import { describe, expect, it } from 'vitest';

import { isOurName } from './own-domain.js';

const OURS = { baseDomain: 'omnivosoft.com', fallbackOrigin: 'shops.omnivosoft.com' };

// Step 29f: storefront_domain_ours
describe('isOurName', () => {
  it("refuses the base domain, another shop's address and the platform's names", () => {
    expect(isOurName('omnivosoft.com', OURS)).toBe(true);
    expect(isOurName('nirvor.omnivosoft.com', OURS)).toBe(true);
    expect(isOurName('api.omnivosoft.com', OURS)).toBe(true);
    expect(isOurName('shops.omnivosoft.com', OURS)).toBe(true);
  });

  it("takes a workspace's own names, even ones ending with the same letters", () => {
    expect(isOurName('www.sunanshop.com', OURS)).toBe(false);
    expect(isOurName('www.myomnivosoft.com', OURS)).toBe(false);
  });

  // The demo's shops sit under demo-shop.omnivosoft.com; the platform's zone is still refused
  it('refuses both when the base domain is not the zone', () => {
    const demo = { baseDomain: 'demo-shop.omnivosoft.com', fallbackOrigin: 'shops.omnivosoft.com' };
    expect(isOurName('nirvor.demo-shop.omnivosoft.com', demo)).toBe(true);
    expect(isOurName('demo.omnivosoft.com', demo)).toBe(true);
  });
});
