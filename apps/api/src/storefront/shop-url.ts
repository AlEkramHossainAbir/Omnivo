import type { Config } from '../config.js';

// Step 29f: where a shop answers. Its Omnivo address always works (the subdomain), and its own
// domain once it is active (null before, and while it is pending or failed)
export interface ShopAddress {
  subdomain: string;
  ownDomain: string | null;
}

// Step 26g: a shop's own address, made the way the shop's server reads it (26f.5's middleware
// takes the subdomain off SHOP_BASE_DOMAIN): "nirvor" → https://nirvor.omnivosoft.com in
// production, http://nirvor.localhost:4321 in dev. path starts with "/" ("/p/neem-face-wash").
// Step 29f: the shop's own domain when it has an active one (https://www.sunanshop.com/p/…), so
// "View shop", the tracking link in an SMS and the design preview never go through the 301 (G5).
// The scheme and the port are the same for both: in dev a domain of the fake (DOMAINS_MODE=fake)
// is reached on the shop's own port, through /etc/hosts
export function shopUrl(
  config: Pick<Config['storefront'], 'baseDomain' | 'shopScheme' | 'shopPort'>,
  shop: ShopAddress,
  path = '',
): string {
  const port = config.shopPort === null ? '' : `:${String(config.shopPort)}`;
  const host = shop.ownDomain ?? `${shop.subdomain}.${config.baseDomain}`;
  return `${config.shopScheme}://${host}${port}${path}`;
}

// Step 29f: the address a payment page sends the shopper back to: the host the checkout ran on.
// The checkout's cookie belongs to that host, so a shopper who paid on the subdomain must come
// back to the subdomain (a POST there is never sent on, G5), and one on the own domain to it
export function checkoutAddress(shop: ShopAddress & { onOwnDomain: boolean }): ShopAddress {
  return { subdomain: shop.subdomain, ownDomain: shop.onOwnDomain ? shop.ownDomain : null };
}
