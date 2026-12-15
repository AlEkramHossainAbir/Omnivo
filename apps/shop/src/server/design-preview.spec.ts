import { describe, expect, it } from 'vitest';

import { MOCK_PREVIEW_TOKENS } from '../data/mock/design-preview';
import { createMockSource } from '../data/mock/mock-source';
import {
  answerPreviewLink,
  clearPreviewCookie,
  leavePreview,
  previewAnswer,
  previewBlock,
  previewCookie,
  previewEnded,
  previewLinkToken,
  previewToken,
  withoutPreviewLink,
} from './design-preview';

const SECURE = { secure: true };
const BENTO = MOCK_PREVIEW_TOKENS.bento;

function withCookie(cookie: string, init: RequestInit = {}): Request {
  return new Request('http://shop.test/', { ...init, headers: { Cookie: cookie } });
}

describe('the preview cookie', () => {
  it('lives exactly as long as the token, and holds nothing else', () => {
    const now = new Date('2026-12-09T10:00:00Z');
    expect(previewCookie(BENTO, '2026-12-09T10:30:00.000Z', now, SECURE)).toBe(
      `shop_design_preview=${BENTO}; Path=/; Max-Age=1800; HttpOnly; SameSite=Lax; Secure`,
    );
    // An answer that is already at its end still sets a cookie for a second, never Max-Age=0
    expect(previewCookie(BENTO, '2026-12-09T09:00:00.000Z', now, { secure: false })).toContain(
      'Max-Age=1;',
    );
    expect(clearPreviewCookie(SECURE)).toContain('shop_design_preview=; Path=/; Max-Age=0;');
  });

  it('is read only when it has a token’s shape', () => {
    expect(previewToken(withCookie(`a=1; shop_design_preview=${BENTO}`))).toBe(BENTO);
    expect(previewToken(withCookie('shop_design_preview=short'))).toBeNull();
    // A header could be smuggled in a cookie edited by hand; it never reaches the API's header
    expect(previewToken(withCookie('shop_design_preview=abc%0D%0Ax-evil:1abcdefgh'))).toBeNull();
    expect(previewToken(new Request('http://shop.test/'))).toBeNull();
    // A form's post carries it like a page's GET
    expect(previewToken(withCookie(`shop_design_preview=${BENTO}`, { method: 'POST' }))).toBe(
      BENTO,
    );
  });
});

describe('a preview link', () => {
  it('finds the token in the address, whatever its shape', () => {
    expect(previewLinkToken(new URL(`http://shop.test/?design-preview=${BENTO}`))).toBe(BENTO);
    expect(previewLinkToken(new URL('http://shop.test/?design-preview='))).toBe('');
    expect(previewLinkToken(new URL('http://shop.test/c/all'))).toBeNull();
  });

  it('goes on to the same page without the token, keeping the rest of the address', () => {
    expect(withoutPreviewLink(new URL(`http://shop.test/?design-preview=${BENTO}`))).toBe('/');
    expect(
      withoutPreviewLink(
        new URL(`http://shop.test/c/all?sort=price_asc&design-preview=${BENTO}&stock=1`),
      ),
    ).toBe('/c/all?sort=price_asc&stock=1');
  });

  it('sets the cookie for a token the source takes, with no page drawn', async () => {
    const url = new URL(`http://shop.test/p/neem?design-preview=${BENTO}`);
    const answer = await answerPreviewLink(url, BENTO, createMockSource(), SECURE);
    expect(answer.status).toBe(303);
    expect(answer.headers.get('Location')).toBe('/p/neem');
    expect(answer.headers.get('Set-Cookie')).toContain(`shop_design_preview=${BENTO};`);
    expect(answer.headers.get('Cache-Control')).toBe('no-store');
    expect(answer.headers.get('Referrer-Policy')).toBe('no-referrer');
  });

  it('clears the cookie for a token it does not take, and still drops it from the address', async () => {
    for (const token of ['A'.repeat(22), 'not a token']) {
      const url = new URL(`http://shop.test/?design-preview=${encodeURIComponent(token)}`);
      const answer = await answerPreviewLink(url, token, createMockSource(), SECURE);
      expect(answer.status).toBe(303);
      expect(answer.headers.get('Location')).toBe('/');
      expect(answer.headers.get('Set-Cookie')).toContain('shop_design_preview=; Path=/; Max-Age=0');
    }
  });
});

describe('an ended preview', () => {
  it('asks for a page again as the real shop, without the cookie', () => {
    const url = new URL('http://shop.test/c/all?sort=price_asc');
    const answer = previewEnded(new Request(url), url, SECURE);
    expect(answer.status).toBe(303);
    expect(answer.headers.get('Location')).toBe('/c/all?sort=price_asc');
    expect(answer.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });

  it('answers a script with the code, and a form’s post too', async () => {
    for (const [path, method] of [
      ['/api/cart/quote', 'POST'],
      ['/api/cart/quote', 'GET'],
      ['/track', 'POST'],
    ] as const) {
      const url = new URL(`http://shop.test${path}`);
      const answer = previewEnded(new Request(url, { method }), url, SECURE);
      expect(answer.status).toBe(404);
      expect(answer.headers.get('Set-Cookie')).toContain('Max-Age=0');
      expect(await answer.json()).toMatchObject({ code: 'shop_preview_invalid' });
    }
  });
});

describe('what a preview may not do', () => {
  it('refuses every route that starts or moves an order (decision F3)', () => {
    for (const path of [
      '/api/orders',
      '/api/orders/verify',
      '/api/orders/resend',
      '/api/payments/retry',
      '/api/payments/cod',
      '/api/account/reorder',
      '/api/account/saved',
    ]) {
      expect(previewBlock(path)).toBe('route');
    }
  });

  it('has no order pages', () => {
    for (const path of [
      '/checkout/verify',
      '/checkout/paid',
      '/checkout/fake-gateway',
      '/order/W-000123',
      '/t/abcdefghijklmnopqrstuv',
      '/track',
      '/account',
      '/account/sign-in',
      '/account/orders/W-000123',
    ]) {
      expect(previewBlock(path)).toBe('page');
    }
  });

  it('browses, quotes and shows the checkout, and lets the gateway settle real money', () => {
    for (const path of [
      '/',
      '/c/all',
      '/c/all/more',
      '/p/neem',
      '/search',
      '/pages/terms',
      '/saved',
      '/checkout',
      '/api/cart/quote',
      '/api/language',
      '/api/design-preview/leave',
      '/api/payments/notice',
      '/checkout/pay/return',
      '/trackers',
    ]) {
      expect(previewBlock(path)).toBeNull();
    }
  });
});

describe('a preview’s answers', () => {
  it('are kept by no cache and indexed by no search engine, even a redirect', () => {
    const answer = previewAnswer(Response.redirect('http://shop.test/checkout', 302));
    expect(answer.status).toBe(302);
    expect(answer.headers.get('Location')).toBe('http://shop.test/checkout');
    expect(answer.headers.get('Cache-Control')).toBe('no-store');
    expect(answer.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('end with Leave preview: the cookie goes, and the page comes back as the real shop', () => {
    const answer = leavePreview('/p/neem', SECURE);
    expect(answer.status).toBe(303);
    expect(answer.headers.get('Location')).toBe('/p/neem');
    expect(answer.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });
});
