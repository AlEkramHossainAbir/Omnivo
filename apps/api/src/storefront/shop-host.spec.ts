import { describe, expect, it } from 'vitest';

import { ownDomainOf, subdomainOf } from './shop-host.js';

describe('subdomainOf', () => {
  it('takes the label in front of the base domain', () => {
    expect(subdomainOf('acme.omnivo.shop', 'omnivo.shop')).toBe('acme');
    expect(subdomainOf('nirvor-pharma.localhost', 'localhost')).toBe('nirvor-pharma');
  });

  it('drops the port, a trailing dot and the case', () => {
    expect(subdomainOf('acme.localhost:4331', 'localhost')).toBe('acme');
    expect(subdomainOf('ACME.Omnivo.Shop.', 'omnivo.shop')).toBe('acme');
    expect(subdomainOf(' acme.omnivo.shop ', 'omnivo.shop')).toBe('acme');
  });

  it('answers null for a host that is not one shop of ours', () => {
    expect(subdomainOf(undefined, 'omnivo.shop')).toBeNull();
    expect(subdomainOf('', 'omnivo.shop')).toBeNull();
    // The base domain itself, another domain, and one that only ends with the same letters
    expect(subdomainOf('omnivo.shop', 'omnivo.shop')).toBeNull();
    expect(subdomainOf('acme.example.com', 'omnivo.shop')).toBeNull();
    expect(subdomainOf('acme.evilomnivo.shop', 'omnivo.shop')).toBeNull();
    // Two labels, an empty one, and labels the database's check refuses
    expect(subdomainOf('a.b.omnivo.shop', 'omnivo.shop')).toBeNull();
    expect(subdomainOf('.omnivo.shop', 'omnivo.shop')).toBeNull();
    expect(subdomainOf('-acme.omnivo.shop', 'omnivo.shop')).toBeNull();
    expect(subdomainOf('acme_shop.omnivo.shop', 'omnivo.shop')).toBeNull();
    expect(subdomainOf(`${'a'.repeat(64)}.omnivo.shop`, 'omnivo.shop')).toBeNull();
  });
});

// Step 29f: a host that may be a shop's own domain
describe('ownDomainOf', () => {
  it('takes a name outside the base domain, as a name', () => {
    expect(ownDomainOf('www.sunanshop.com', 'omnivosoft.com')).toBe('www.sunanshop.com');
    expect(ownDomainOf('WWW.SunanShop.com.', 'omnivosoft.com')).toBe('www.sunanshop.com');
    expect(ownDomainOf('www.sunanshop.com:443', 'omnivosoft.com')).toBe('www.sunanshop.com');
  });

  // A subdomain is never looked up as a domain, and the base domain is no shop
  it('answers null under the base domain', () => {
    expect(ownDomainOf('sunan.omnivosoft.com', 'omnivosoft.com')).toBeNull();
    expect(ownDomainOf('omnivosoft.com', 'omnivosoft.com')).toBeNull();
  });

  it('answers null for what is not a host name', () => {
    expect(ownDomainOf(undefined, 'omnivosoft.com')).toBeNull();
    expect(ownDomainOf('localhost', 'omnivosoft.com')).toBeNull();
    expect(ownDomainOf('127.0.0.1', 'omnivosoft.com')).toBeNull();
    expect(ownDomainOf('www.sunan_shop.com', 'omnivosoft.com')).toBeNull();
  });
});
