import type { ShopProduct } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { mockProductPage } from '../data/mock/products';
import { mockCategories, mockShop } from '../data/mock/shop';
import { breadcrumbJsonLd, jsonLdText, productJsonLd, storeJsonLd } from './structured-data';

// Step 36 (docs/step-36-shop-seo.en.md, 12.1): the schema.org data of the product, category and
// home pages. The mock's neem face wash is on sale, its photos are paths on the shop

const NOW = new Date('2026-12-17T06:00:00.000Z');
const SLUG = 'himalaya-purifying-neem-face-wash-150ml';
const PAGE = new URL(`https://www.sunanshop.com/p/${SLUG}?fbclid=abc`);

function neem(): ShopProduct {
  const page = mockProductPage(SLUG, NOW);
  if (page === null) throw new Error('The mock has no neem face wash');
  return page.product;
}

describe('jsonLdText', () => {
  // The security test: a name typed in the ERP must never end the <script> block
  it('never closes the script tag, and reads back the same name', () => {
    const name = 'Neem </script><script>alert(1)</script>';
    const text = jsonLdText(productJsonLd({ ...neem(), name }, mockShop, PAGE));
    expect(text).not.toContain('</script>');
    expect(text).not.toContain('<');
    const parsed: unknown = JSON.parse(text);
    expect(parsed).toMatchObject({ '@type': 'Product', name });
  });

  it('writes a list as a JSON array', () => {
    const parsed: unknown = JSON.parse(jsonLdText(storeJsonLd(mockShop, PAGE)));
    expect(Array.isArray(parsed)).toBe(true);
  });
});

describe('productJsonLd', () => {
  it('describes the product with whole addresses and its offer in taka', () => {
    const data = productJsonLd(neem(), mockShop, PAGE);
    expect(data).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Himalaya Purifying Neem Face Wash 150ml',
      sku: 'MD2346',
      offers: {
        '@type': 'Offer',
        url: `https://www.sunanshop.com/p/${SLUG}`,
        priceCurrency: 'BDT',
        // A string, never a number
        price: '229',
        availability: 'https://schema.org/InStock',
      },
    });
    // The mock's photos are paths on the shop: the data makes them whole
    const front = `https://www.sunanshop.com/mock/products/${SLUG}.png`;
    const tilted = `https://www.sunanshop.com/mock/products/${SLUG}-2.png`;
    expect(data.image).toEqual([front, tilted, front, tilted]);
  });

  it('keeps whole photo addresses as they are', () => {
    const url = 'https://files.omnivosoft.com/storefront/1/large.webp';
    const product = { ...neem(), images: [{ url, alt: 'A green tube' }] };
    expect(productJsonLd(product, mockShop, PAGE).image).toEqual([url]);
  });

  it('says out of stock', () => {
    const data = productJsonLd({ ...neem(), inStock: false }, mockShop, PAGE);
    expect(data.offers).toMatchObject({ availability: 'https://schema.org/OutOfStock' });
  });

  it('gives an end date only while a sale runs', () => {
    const onSale = productJsonLd(neem(), mockShop, PAGE);
    expect(onSale.offers).toMatchObject({ priceValidUntil: '2026-12-18' });

    const plain = { ...neem(), compareAtPrice: null, saleUntil: null };
    expect(productJsonLd(plain, mockShop, PAGE).offers).not.toHaveProperty('priceValidUntil');
  });

  it('leaves out an empty description and a missing SKU', () => {
    const product = { ...neem(), sku: null, seo: { title: 'Neem', description: '' } };
    const data = productJsonLd(product, mockShop, PAGE);
    expect(data).not.toHaveProperty('description');
    expect(data).not.toHaveProperty('sku');
  });
});

describe('breadcrumbJsonLd', () => {
  it('goes from home through the categories to the product', () => {
    const skinCare = mockCategories.find((category) => category.slug === 'skin-care') ?? null;
    const data = breadcrumbJsonLd(
      mockCategories,
      skinCare,
      { name: 'Neem face wash', path: `/p/${SLUG}` },
      'Home',
      PAGE,
    );
    const home = 'https://www.sunanshop.com';
    expect(data.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${home}/` },
      { '@type': 'ListItem', position: 2, name: 'Cosmetics', item: `${home}/c/cosmetics` },
      { '@type': 'ListItem', position: 3, name: 'Skin care', item: `${home}/c/skin-care` },
      { '@type': 'ListItem', position: 4, name: 'Neem face wash', item: `${home}/p/${SLUG}` },
    ]);
  });

  it('is home alone with no category and no last item', () => {
    const data = breadcrumbJsonLd(mockCategories, null, null, 'Home', PAGE);
    expect(data.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.sunanshop.com/' },
    ]);
  });
});

describe('storeJsonLd', () => {
  it('names the store and the site at the home page', () => {
    const [store, site] = storeJsonLd(mockShop, PAGE);
    expect(store).toMatchObject({
      '@type': 'OnlineStore',
      name: 'Omnivo',
      url: 'https://www.sunanshop.com/',
      telephone: '+880 1786 120356',
      address: { '@type': 'PostalAddress', addressCountry: 'BD' },
    });
    expect(store?.sameAs).toHaveLength(4);
    expect(store).not.toHaveProperty('logo');
    expect(site).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Omnivo',
      url: 'https://www.sunanshop.com/',
    });
  });

  it('leaves out sameAs when the shop has no social page', () => {
    const social = { facebook: null, instagram: null, x: null, linkedin: null };
    const [store] = storeJsonLd({ ...mockShop, social }, PAGE);
    expect(store).not.toHaveProperty('sameAs');
  });
});
