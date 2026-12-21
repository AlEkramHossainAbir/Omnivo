import { describe, expect, it } from 'vitest';

import { addBrowserCache, BROWSER_KEEP_SECONDS, keepsInBrowser } from './browser-cache';

// Step 29c.8: the browser keeps a browsing page of a fast-navigation shop for a few seconds, so the
// router uses what its prefetch fetched; nothing else is kept

function page(init: ResponseInit = {}): Response {
  return new Response('<!doctype html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
    ...init,
  });
}

function get(path: string): Request {
  return new Request(`http://shop.test${path}`);
}

describe('keepsInBrowser', () => {
  it('keeps the pages a shopper browses and the Load more partials', () => {
    for (const path of [
      '/',
      '/c/all',
      '/c/skin-care/more',
      '/search',
      '/search/more',
      '/search/suggest',
      '/p/neem-face-wash-150ml',
      '/pages/terms',
    ]) {
      expect(keepsInBrowser('bento', 'GET', path), path).toBe(true);
    }
  });

  it('never keeps the shopper’s own pages or the API', () => {
    for (const path of [
      '/checkout',
      '/checkout/verify',
      '/checkout/paid',
      '/order/W-000123',
      '/t/C2etI9zQb8E5ZugpwzVWyA',
      '/track',
      '/api/cart/quote',
      '/p/a/b',
    ]) {
      expect(keepsInBrowser('bento', 'GET', path), path).toBe(false);
    }
  });

  it('keeps nothing of a post', () => {
    expect(keepsInBrowser('bento', 'POST', '/c/all')).toBe(false);
    expect(keepsInBrowser('classic', 'POST', '/c/all')).toBe(false);
  });

  // Step 38: Classic has the router too
  it('keeps a Classic shop’s browsing page too', () => {
    expect(keepsInBrowser('classic', 'GET', '/c/all')).toBe(true);
  });
});

describe('addBrowserCache', () => {
  it('lets only this browser keep the page, for the same cookies', () => {
    const response = page();
    addBrowserCache('bento', get('/c/all'), '/c/all', response);
    expect(response.headers.get('Cache-Control')).toBe(
      `private, max-age=${String(BROWSER_KEEP_SECONDS)}`,
    );
    expect(response.headers.get('Vary')).toBe('Cookie');
  });

  it('adds to a Vary that is there, and leaves a page’s own Cache-Control alone', () => {
    const varied = page({ headers: { 'Content-Type': 'text/html', Vary: 'Accept-Encoding' } });
    addBrowserCache('bento', get('/'), '/', varied);
    expect(varied.headers.get('Vary')).toBe('Accept-Encoding, Cookie');

    const own = page({ headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' } });
    addBrowserCache('bento', get('/'), '/', own);
    expect(own.headers.get('Cache-Control')).toBe('no-store');
  });

  it('keeps no page not found, redirect or JSON', () => {
    for (const response of [
      page({ status: 404 }),
      new Response(null, { status: 303, headers: { Location: '/' } }),
      Response.json({ cards: [] }),
    ]) {
      addBrowserCache('bento', get('/c/all'), '/c/all', response);
      expect(response.headers.get('Cache-Control')).toBeNull();
    }
  });

  it('keeps a Classic shop’s product page like a Bento shop’s', () => {
    const response = page();
    addBrowserCache('classic', get('/p/neem'), '/p/neem', response);
    expect(response.headers.get('Cache-Control')).toBe(
      `private, max-age=${String(BROWSER_KEEP_SECONDS)}`,
    );
    expect(response.headers.get('Vary')).toBe('Cookie');
  });
});
