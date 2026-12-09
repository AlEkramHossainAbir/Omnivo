import type { Language } from '@omnivo/i18n';

import { LANGUAGE_COOKIE } from '../lib/shop-language';
import type { CookieOptions } from './cookies';

// Step 29d.7 (decision E7): the language route's half (pages/api/language.ts): the cookie it sets
// and where it sends the shopper back. Reading the cookie is lib/shop-language.ts.

// A year, like the delivery area: a shopper who reads Bangla keeps reading it
const LANGUAGE_MAX_AGE = 365 * 24 * 60 * 60;

// httpOnly: no script reads it (the server draws the words), so none should be able to
export function languageCookie(language: Language, options: CookieOptions): string {
  const parts = [
    `${LANGUAGE_COOKIE}=${language}`,
    'Path=/',
    `Max-Age=${String(LANGUAGE_MAX_AGE)}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

// Where the switch sends the shopper back: the page it was pressed on, as a path on this shop.
// Anything else ("//evil.example", "https://…", nothing) is the home page, so the route can never
// be used to send someone to another site
export function backPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/';
  // A backslash is a slash to some browsers ("/\evil.example"), and a line break has no place in a
  // Location header
  if (/[\\\r\n]/.test(value) || value.length > 2000) return '/';
  return value;
}
