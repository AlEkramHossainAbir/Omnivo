import type { APIRoute } from 'astro';

import { isShopLanguage } from '../../lib/shop-language';
import { backPath, languageCookie } from '../../server/shop-language';

// Step 29d.7 (decision E7): the header's language button posts here; the answer sets the cookie and
// sends the shopper back to the page they were on, drawn in the new language. A form with
// data-astro-reload, so the browser loads the whole page again: the persisted header and cart bar
// hold words too, and a router swap would keep them in the old language.
// A POST, not a link: a link would change the language for anyone a crawler or a prefetch led to
// it. The middleware's origin check already stops another site's form.
export const POST: APIRoute = async ({ request, locals }) => {
  const form = await request.formData().catch(() => null);
  const back = backPath(form?.get('back'));
  const language = form?.get('language');
  const shop = await locals.source.shop();
  const headers = new Headers({ Location: back });
  // A shop without the switch, or a value that is not a language: back to the page, nothing set
  if (shop.languageSwitch && isShopLanguage(language)) {
    headers.append('Set-Cookie', languageCookie(language, { secure: import.meta.env.PROD }));
  }
  // 303: the browser follows with a GET, so a reload of the page never posts the form again
  return new Response(null, { status: 303, headers });
};
