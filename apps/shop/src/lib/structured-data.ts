import type { PublicShop, ShopCategory, ShopProduct } from '@omnivo/contracts';

import { categoryPath } from './category-tree';
import { canonicalAddress, siteAddress } from './seo';

// Step 36 (decision O6): the schema.org data of a page, as plain objects. Plain functions, so the
// tests check them without Astro. components/JsonLd.astro writes them into the page

// One JSON-LD object. Its values are strings, numbers, other objects or lists of them; unknown
// is the honest type for "any JSON value" here, and JSON.stringify takes it as it is
export type JsonLd = Record<string, unknown>;

const SCHEMA = 'https://schema.org';

function absolute(pathOrUrl: string, pageUrl: URL): string {
  // The API sends whole photo addresses; the mock sends paths on the shop
  return new URL(pathOrUrl, siteAddress(pageUrl)).href;
}

export function productJsonLd(product: ShopProduct, shop: PublicShop, pageUrl: URL): JsonLd {
  // The page's own address: with size chips each size has its own price, so the offer belongs to
  // this page, not to the canonical one
  const url = canonicalAddress(pageUrl);
  const offer: JsonLd = {
    '@type': 'Offer',
    url,
    priceCurrency: 'BDT',
    // A decimal string ("229", "247.50"), never a number (CLAUDE.md: money is a string end to end)
    price: product.price,
    availability: `${SCHEMA}/${product.inStock ? 'InStock' : 'OutOfStock'}`,
    itemCondition: `${SCHEMA}/NewCondition`,
    seller: { '@type': 'Organization', name: shop.name },
  };
  // Only while a sale runs: the sale price is valid until its end. A plain price has no end date,
  // and a made-up one would be a lie Google can check
  if (product.compareAtPrice !== null && product.saleUntil !== null) {
    offer.priceValidUntil = product.saleUntil.slice(0, 10);
  }
  const data: JsonLd = {
    '@context': SCHEMA,
    '@type': 'Product',
    name: product.name,
    image: product.images.map((image) => absolute(image.url, pageUrl)),
    offers: offer,
  };
  if (product.seo.description !== '') data.description = product.seo.description;
  if (product.sku !== null) data.sku = product.sku;
  return data;
}

// "Home › Skin care › Face care", then `last` when there is one (the product, or "All Products" on
// /c/all). `category` null: no category in the trail
export function breadcrumbJsonLd(
  categories: ShopCategory[],
  category: ShopCategory | null,
  last: { name: string; path: string } | null,
  homeName: string,
  pageUrl: URL,
): JsonLd {
  const byId = new Map(categories.map((entry) => [entry.id, entry]));
  const trail = (category === null ? [] : categoryPath(categories, category.slug)).flatMap((id) => {
    const entry = byId.get(id);
    return entry === undefined ? [] : [{ name: entry.name, path: `/c/${entry.slug}` }];
  });
  const items = [{ name: homeName, path: '/' }, ...trail, ...(last === null ? [] : [last])];
  return {
    '@context': SCHEMA,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: canonicalAddress(pageUrl, item.path),
    })),
  };
}

// The home page: who runs the shop, and the site itself
export function storeJsonLd(shop: PublicShop, pageUrl: URL): JsonLd[] {
  const home = canonicalAddress(pageUrl, '/');
  const sameAs = Object.values(shop.social).filter((link): link is string => link !== null);
  const store: JsonLd = {
    '@context': SCHEMA,
    '@type': 'OnlineStore',
    name: shop.name,
    url: home,
    telephone: shop.hotline,
    address: { '@type': 'PostalAddress', streetAddress: shop.address, addressCountry: 'BD' },
  };
  if (shop.logo !== null) store.logo = absolute(shop.logo.url, pageUrl);
  if (sameAs.length > 0) store.sameAs = sameAs;
  return [store, { '@context': SCHEMA, '@type': 'WebSite', name: shop.name, url: home }];
}

// The text for <script type="application/ld+json">. JSON.stringify does not escape "<", so a
// product named "</script><script>…" would end the block and run as a script. < is the same
// character to a JSON reader and never closes a tag
export function jsonLdText(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}
