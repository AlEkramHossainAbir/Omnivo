import { describe, expect, it } from 'vitest';

import { publicShopSchema } from './storefront.js';
import {
  addStorefrontDomainInputSchema,
  removeStorefrontDomainQuerySchema,
  storefrontDomainCardSchema,
  storefrontDomainNameSchema,
} from './storefront-domain.js';

// Step 29f: a shop on its own domain (docs/step-29-storefront-designs.en.md § 15)

// The error code the name schema gives, or null when it passes
function codeOf(name: string): string | null {
  const result = storefrontDomainNameSchema.safeParse(name);
  return result.success ? null : (result.error.issues[0]?.message ?? 'no message');
}

describe('a domain name', () => {
  it('takes the names a shop uses', () => {
    for (const name of [
      'www.sunanshop.com',
      'shop.sunan.com.bd',
      'sunanshop.com',
      'a-b.example.org',
      // A name in Bangla letters, as the browser sends it (punycode)
      'www.xn--45bl4db.com',
    ]) {
      expect(codeOf(name), name).toBeNull();
    }
  });

  // What a person adds by habit: spaces, capitals, the final dot of a fully qualified name
  it('forgives spaces, capitals and a final dot', () => {
    expect(storefrontDomainNameSchema.parse('  WWW.SunanShop.com. ')).toBe('www.sunanshop.com');
  });

  // The API stores exactly what the person sees, so an address is an error, never cut quietly
  it('refuses an address, a path, a port and an IP address', () => {
    for (const name of [
      'https://www.sunanshop.com',
      'www.sunanshop.com/',
      'www.sunanshop.com:443',
      '192.168.0.1',
      'localhost',
      'www..sunanshop.com',
      '-www.sunanshop.com',
      'www-.sunanshop.com',
      'www.sunan_shop.com',
      'www.sunanshop.123',
    ]) {
      expect(codeOf(name), name).toBe('storefront_domain_format');
    }
  });

  it('says required when empty, and too long past 253 characters', () => {
    expect(codeOf('   ')).toBe('required');
    const long = `${'a'.repeat(60)}.`.repeat(5) + 'com';
    expect(long.length).toBeGreaterThan(253);
    expect(codeOf(long)).toBe('too_long');
  });

  // 63 is the longest label DNS allows
  it('refuses a label longer than 63 characters', () => {
    expect(codeOf(`${'a'.repeat(63)}.com`)).toBeNull();
    expect(codeOf(`${'a'.repeat(64)}.com`)).toBe('storefront_domain_format');
  });

  it('is what the add form sends', () => {
    expect(addStorefrontDomainInputSchema.parse({ hostname: 'WWW.sunanshop.com' })).toEqual({
      hostname: 'www.sunanshop.com',
    });
  });
});

describe('the card', () => {
  it('reads a card with no domain, and one with a failed domain', () => {
    expect(
      storefrontDomainCardSchema.parse({ available: false, cnameTarget: null, domain: null }),
    ).toEqual({ available: false, cnameTarget: null, domain: null });

    const failed = {
      hostname: 'www.sunanshop.com',
      status: 'failed',
      failure: 'timed_out',
      detail: null,
      checkedAt: '2026-12-16T10:00:00.000Z',
      activeAt: null,
      createdAt: '2026-12-09T10:00:00.000Z',
      version: 3,
    };
    expect(
      storefrontDomainCardSchema.parse({
        available: true,
        cnameTarget: 'shops.omnivosoft.com',
        domain: failed,
      }).domain,
    ).toEqual(failed);
  });

  // The version comes in the query, as a string
  it('reads the remove query', () => {
    expect(removeStorefrontDomainQuerySchema.parse({ version: '4' })).toEqual({ version: 4 });
    expect(removeStorefrontDomainQuerySchema.safeParse({ version: '0' }).success).toBe(false);
  });
});

describe("the shop's own domain in the public answer", () => {
  const SHOP = {
    name: 'Sunan Mart',
    logo: null,
    language: 'bn',
    theme: { brand: '#0b3b24', accent: '#2bb24c' },
    hotline: '+880 1786 120356',
    timeZone: 'Asia/Dhaka',
    address: 'Zindabazar, Sylhet 3100',
    social: { facebook: null, instagram: null, x: null, linkedin: null },
    pages: [],
    design: { id: 'bento', settings: {} },
  };

  // An API from before 29f sends none: the shop then never redirects
  it('is null when the API does not send it', () => {
    expect(publicShopSchema.parse(SHOP).ownDomain).toBeNull();
  });

  it('keeps the domain the API sends', () => {
    expect(publicShopSchema.parse({ ...SHOP, ownDomain: 'www.sunanshop.com' }).ownDomain).toBe(
      'www.sunanshop.com',
    );
  });
});
