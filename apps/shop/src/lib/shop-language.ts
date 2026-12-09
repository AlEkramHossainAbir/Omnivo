import type { PublicShop } from '@omnivo/contracts';
import type { Language } from '@omnivo/i18n';

import { cookieValue } from './cookie-value';

// Step 29d.7 (language_switch, decision E7): the language a shopper picked with the header's
// button. A cookie, read on the server, because every word of the page is drawn there. Only a shop
// whose design has the switch and whose tenant turned it on (shop.languageSwitch, which the API
// works out) reads it: a shop that turns the switch off, or goes back to Classic, speaks its own
// language again whatever the shopper's browser still holds.
// No cache can serve a page in the old language: the shop's HTML is kept nowhere but the browser's
// 10 seconds (server/browser-cache.ts), and that answer says `Vary: Cookie`.
// In lib, not server: every page reads it, and the header names the other language. The route
// that writes the cookie has its own half (server/shop-language.ts).

export const LANGUAGE_COOKIE = 'omnivo_shop_lang';

export function isShopLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'bn';
}

// The other of the two: the switch offers it ("বাংলা" on an English page)
export function otherLanguage(language: Language): Language {
  return language === 'en' ? 'bn' : 'en';
}

// The page's language: the cookie's when the shop has the switch and the cookie holds one of the
// two, else the shop's own. Every page passes its request here before shopLocale()
export function pageLanguage(
  shop: Pick<PublicShop, 'language' | 'languageSwitch'>,
  request: Request,
): Language {
  if (!shop.languageSwitch) return shop.language;
  const chosen = cookieValue(request.headers.get('Cookie'), LANGUAGE_COOKIE);
  return isShopLanguage(chosen) ? chosen : shop.language;
}
