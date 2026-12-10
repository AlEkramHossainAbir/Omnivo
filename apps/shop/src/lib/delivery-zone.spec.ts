import { describe, expect, it } from 'vitest';

import { zoneCookie, zoneCookieValue, zoneOf } from './delivery-zone';

const ZONES = [
  { id: 'inside-dhaka', name: 'Inside Dhaka' },
  { id: 'outside dhaka;x', name: 'Outside Dhaka' },
];

describe('the delivery area cookie', () => {
  it('reads the picked zone among the shop’s own', () => {
    expect(zoneOf('a=1; omnivo_shop_zone=inside-dhaka', ZONES)?.name).toBe('Inside Dhaka');
  });

  it('is nothing picked without a cookie, with a deleted zone or a broken value', () => {
    expect(zoneOf(null, ZONES)).toBeNull();
    expect(zoneOf('omnivo_shop_zone=gone', ZONES)).toBeNull();
    expect(zoneCookieValue('omnivo_shop_zone=%E0%A4%A')).toBeNull();
  });

  it('keeps a zone id with a ; or a space whole, there and back', () => {
    const cookie = zoneCookie('outside dhaka;x', false);
    const [pair = ''] = cookie.split('; ');
    expect(pair).toBe('omnivo_shop_zone=outside%20dhaka%3Bx');
    expect(zoneOf(pair, ZONES)?.name).toBe('Outside Dhaka');
  });

  it('is Secure only on https', () => {
    expect(zoneCookie('inside-dhaka', true)).toContain('; Secure');
    expect(zoneCookie('inside-dhaka', false)).not.toContain('Secure');
    expect(zoneCookie('inside-dhaka', false)).toContain('SameSite=Lax');
  });
});
