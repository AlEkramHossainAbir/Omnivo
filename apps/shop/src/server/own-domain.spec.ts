import { describe, expect, it } from 'vitest';

import { ownDomainRedirect, REDIRECT_KEEP_SECONDS } from './own-domain';

// Step 29f (G5): the subdomain of a shop with an active own domain sends a page on to that domain;
// the order's own pages, the API and every POST stay where they were asked

const SUBDOMAIN = 'https://sunanmart.omnivosoft.com';
const DOMAIN = 'www.sunanshop.com';

function ask(path: string, method = 'GET', base = SUBDOMAIN): { request: Request; url: URL } {
  const url = new URL(`${base}${path}`);
  return { request: new Request(url, { method }), url };
}

function redirectOf(path: string, method = 'GET', base = SUBDOMAIN): Response | null {
  const { request, url } = ask(path, method, base);
  return ownDomainRedirect(request, url, DOMAIN);
}

describe('ownDomainRedirect', () => {
  it('sends a browsing page on with a 301, keeping the path and the query', () => {
    const response = redirectOf('/c/skin-care?sort=price_asc&offer=1');
    expect(response?.status).toBe(301);
    expect(response?.headers.get('Location')).toBe(
      'https://www.sunanshop.com/c/skin-care?sort=price_asc&offer=1',
    );
  });

  it('sends the home page, a product, a tracking link and /track on', () => {
    for (const path of ['/', '/p/neem-face-wash-150ml', '/t/abcdefghijklmnopqrstuv', '/track']) {
      expect(redirectOf(path)?.status, path).toBe(301);
    }
  });

  it('answers HEAD like GET, so a search engine sees the move too', () => {
    expect(redirectOf('/', 'HEAD')?.status).toBe(301);
  });

  it('lets a browser keep the 301 for an hour only, and never Cloudflare', () => {
    expect(redirectOf('/')?.headers.get('Cache-Control')).toBe(
      `private, max-age=${String(REDIRECT_KEEP_SECONDS)}`,
    );
  });

  it('keeps the port in development', () => {
    const response = redirectOf('/', 'GET', 'http://sunanmart.localhost:4331');
    expect(response?.headers.get('Location')).toBe('http://www.sunanshop.com:4331/');
  });

  it('does nothing on the domain itself', () => {
    expect(redirectOf('/', 'GET', `https://${DOMAIN}`)).toBeNull();
  });

  it('does nothing while the shop has no active domain (pending, failed)', () => {
    const { request, url } = ask('/');
    expect(ownDomainRedirect(request, url, null)).toBeNull();
  });

  it('never moves a POST: the gateway’s return, the /track form', () => {
    for (const path of ['/checkout/pay/return', '/track', '/']) {
      expect(redirectOf(path, 'POST'), path).toBeNull();
    }
  });

  it('never moves the API, the gateway’s notice included', () => {
    for (const path of ['/api/cart/quote', '/api/payments/notice', '/api/language']) {
      expect(redirectOf(path), path).toBeNull();
    }
  });

  it('keeps the pages that read this host’s cookies or the cart on the device', () => {
    for (const path of [
      '/checkout',
      '/checkout/verify',
      '/checkout/paid',
      '/checkout/fake-gateway',
      '/order/W-000123',
      '/saved',
      '/saved/cards',
      '/account',
      '/account/sign-in',
      '/account/orders/W-000123',
    ]) {
      expect(redirectOf(path), path).toBeNull();
    }
  });

  it('moves a page whose name only starts like a kept one', () => {
    // "/checkouts" or "/savedx" are no page: the 404 is drawn on the domain
    expect(redirectOf('/checkouts')?.status).toBe(301);
    expect(redirectOf('/savedx')?.status).toBe(301);
  });
});
