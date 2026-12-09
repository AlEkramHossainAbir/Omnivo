import { describe, expect, it } from 'vitest';

import { otherLanguage, pageLanguage } from '../lib/shop-language';
import { backPath, languageCookie } from './shop-language';

function request(cookie?: string): Request {
  return new Request('https://shop.example/', cookie ? { headers: { Cookie: cookie } } : {});
}

describe('the page’s language', () => {
  const withSwitch = { language: 'en' as const, languageSwitch: true };

  it('is the shopper’s choice when the shop has the switch', () => {
    expect(pageLanguage(withSwitch, request('omnivo_shop_lang=bn'))).toBe('bn');
  });

  it('is the shop’s own without the switch, without a cookie, or with a stray value', () => {
    expect(
      pageLanguage({ ...withSwitch, languageSwitch: false }, request('omnivo_shop_lang=bn')),
    ).toBe('en');
    expect(pageLanguage(withSwitch, request())).toBe('en');
    expect(pageLanguage(withSwitch, request('omnivo_shop_lang=fr'))).toBe('en');
  });

  it('offers the other language', () => {
    expect(otherLanguage('en')).toBe('bn');
    expect(otherLanguage('bn')).toBe('en');
  });
});

describe('the language cookie', () => {
  it('is httpOnly and lasts a year', () => {
    const cookie = languageCookie('bn', { secure: true });
    expect(cookie).toContain('omnivo_shop_lang=bn');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Max-Age=31536000');
    expect(cookie).toContain('Secure');
  });
});

describe('the way back after the switch', () => {
  it('keeps a path on this shop, with its query', () => {
    expect(backPath('/c/honey?sort=price_asc')).toBe('/c/honey?sort=price_asc');
  });

  it('never sends the shopper to another site', () => {
    for (const value of ['//evil.example', 'https://evil.example', '/\\evil.example', '', null]) {
      expect(backPath(value)).toBe('/');
    }
  });
});
