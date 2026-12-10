import { atom } from 'nanostores';

import { cookieValue } from './cookie-value';

// Step 29d.7 (delivery_area, the guide's § 10.5): the delivery area the shopper picked in the
// header. A cookie, not localStorage, because the server reads it too: the checkout starts with
// that zone picked. A script writes it (the header's menu), so it is not httpOnly; it holds only a
// zone id, which is no secret. Never trusted as it is: every reader checks it against the shop's
// zones (zoneOf), so a zone the tenant deleted, or an edited cookie, is "nothing picked" (E9).

export const ZONE_COOKIE = 'omnivo_shop_zone';

// A year: the shopper's area does not change from week to week
const ZONE_MAX_AGE = 365 * 24 * 60 * 60;

// The cookie's value from a Cookie header ("a=1; omnivo_shop_zone=inside-dhaka"), decoded, or null.
// The server passes the request's header, a script document.cookie: the same format
export function zoneCookieValue(cookieHeader: string | null): string | null {
  return cookieValue(cookieHeader, ZONE_COOKIE);
}

// The picked zone among the shop's own, or null
export function zoneOf<Z extends { id: string }>(
  cookieHeader: string | null,
  zones: readonly Z[],
): Z | null {
  const id = zoneCookieValue(cookieHeader);
  return id === null ? null : (zones.find((zone) => zone.id === id) ?? null);
}

// The cookie a script writes. Encoded: a zone id is the tenant's text (up to 32 characters), and a
// ; or a space in it would cut the cookie short. Secure on https only, so `astro dev` on plain http
// still keeps it
export function zoneCookie(zoneId: string, secure: boolean): string {
  const parts = [
    `${ZONE_COOKIE}=${encodeURIComponent(zoneId)}`,
    'Path=/',
    `Max-Age=${String(ZONE_MAX_AGE)}`,
    'SameSite=Lax',
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

// The zone in the browser, for the cart bar's price. The header sets it once it knows the shop's
// zones (it draws them), and again on each pick; null until then and when nothing is picked
export const $deliveryZone = atom<string | null>(null);
