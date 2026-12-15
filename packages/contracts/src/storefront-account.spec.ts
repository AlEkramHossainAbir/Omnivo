import { describe, expect, it } from 'vitest';

import { ERROR_CODES } from './errors.js';
import { SHOP_SAVED_MAX } from './storefront.js';
import {
  publicShopAccountRoutes,
  SHOP_ACCOUNT_LINK_ORDERS_MAX,
  shopAccountCodeRequestSchema,
  shopAccountCodeSchema,
  shopAccountSavedChangeSchema,
  shopAccountSignInRequestSchema,
  shopAccountUpdateSchema,
} from './storefront-account.js';

const TOKEN = 'A'.repeat(22);

describe('the sign-in code', () => {
  it('is six digits, in any digits and with the space people type', () => {
    for (const typed of ['654321', '654 321', '654-321', '৬৫৪৩২১', ' ৬৫৪ ৩২১ ']) {
      expect(shopAccountCodeSchema.parse(typed)).toBe('654321');
    }
  });

  it('has its own error: the code came by email, not by SMS', () => {
    for (const typed of ['', '65432', '6543210', 'abcdef']) {
      expect(shopAccountCodeSchema.safeParse(typed).error?.issues[0]?.message).toBe(
        'shop_account_code_format',
      );
    }
    expect(ERROR_CODES).toContain('shop_account_code_format');
  });
});

describe('the email', () => {
  it('is one account however it is typed', () => {
    expect(shopAccountCodeRequestSchema.parse({ email: ' Farhana@Example.COM ' }).email).toBe(
      'farhana@example.com',
    );
  });

  it('is never longer than the column', () => {
    const email = `${'a'.repeat(60)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.example.com.bd`;
    expect(email.length).toBeLessThan(260);
    expect(
      shopAccountCodeRequestSchema.safeParse({ email: `${'x'.repeat(20)}${email}` }).success,
    ).toBe(false);
  });
});

describe('the requests', () => {
  it("takes a browser's orders, at most the cookie's twenty", () => {
    const order = { orderNo: 'W-000123', token: TOKEN };
    const request = (count: number) => ({
      token: TOKEN,
      code: '654321',
      orders: Array.from({ length: count }, () => order),
    });
    expect(
      shopAccountSignInRequestSchema.safeParse(request(SHOP_ACCOUNT_LINK_ORDERS_MAX)).success,
    ).toBe(true);
    expect(
      shopAccountSignInRequestSchema.safeParse(request(SHOP_ACCOUNT_LINK_ORDERS_MAX + 1)).success,
    ).toBe(false);
    expect(shopAccountSignInRequestSchema.parse({ token: TOKEN, code: '654321' }).orders).toEqual(
      [],
    );
  });

  it('lets the name and the phone be empty, but never a wrong phone', () => {
    const update = { name: '', phone: '', marketing: false };
    expect(shopAccountUpdateSchema.parse(update)).toEqual(update);
    expect(shopAccountUpdateSchema.parse({ ...update, phone: '+880 1812-345678' }).phone).toBe(
      '01812345678',
    );
    expect(shopAccountUpdateSchema.safeParse({ ...update, phone: '123' }).success).toBe(false);
  });

  it('takes any short id for a saved item, up to the limit', () => {
    expect(shopAccountSavedChangeSchema.parse({ add: ['lst-neem'] })).toEqual({
      add: ['lst-neem'],
      remove: [],
    });
    const many = Array.from({ length: SHOP_SAVED_MAX + 1 }, (_, index) => `lst-${String(index)}`);
    expect(shopAccountSavedChangeSchema.safeParse({ add: many }).success).toBe(false);
  });
});

describe('the routes', () => {
  // A session opens a person's orders: only the shop's server may send one, and never in an address
  it('are all POST, for the shop server only, with no path parameter', () => {
    for (const route of Object.values(publicShopAccountRoutes)) {
      expect(route.method).toBe('POST');
      expect(route.auth).toBe('shop');
      expect(route.path).toMatch(/^\/public\/v1\/account\/[a-z/-]+$/);
    }
  });
});
