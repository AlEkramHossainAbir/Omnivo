import type { ShopProduct } from '@omnivo/contracts';

import { siteAddress } from './seo';

// What a product page tells Facebook, WhatsApp and the like about itself
// (components/ShareTags.astro writes the tags). Plain functions, so the tests check the addresses
// without Astro.

export interface ProductShare {
  title: string;
  // '' when the product has none: the tag is then left out
  description: string;
  // Whole addresses: a crawler does not resolve "/p/…" against the page
  url: string;
  image: { url: string; alt: string } | null;
  // A decimal string, like every amount
  price: string;
}

export function productShare(
  product: Pick<ShopProduct, 'slug' | 'seo' | 'images' | 'price'>,
  pageUrl: URL,
): ProductShare {
  const site = siteAddress(pageUrl);
  // This page's own address, never the canonical: with size chips that is the product's first size,
  // and Facebook draws the card from og:url, so every size would show the first one's photo and
  // price
  const url = new URL(`/p/${product.slug}`, site);
  // add=1 stays, because Facebook may open og:url in place of the address that was posted, and the
  // product would then not go into the cart. Anything else (fbclid, utm_…) is left out: each value
  // would count as another page
  if (pageUrl.searchParams.get('add') === '1') url.searchParams.set('add', '1');
  const photo = product.images[0];
  return {
    title: product.seo.title,
    description: product.seo.description,
    url: url.href,
    // The API sends whole addresses; the mock's photos are paths on the shop
    image: photo === undefined ? null : { url: new URL(photo.url, site).href, alt: photo.alt },
    price: product.price,
  };
}
