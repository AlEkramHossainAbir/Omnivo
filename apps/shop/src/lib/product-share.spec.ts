import { describe, expect, it } from 'vitest';

import { productShare } from './product-share';

const product = {
  slug: 'neem-face-wash',
  price: '229.50',
  seo: { title: 'Neem face wash', description: 'For oily skin' },
  images: [
    { url: 'https://files.omnivosoft.com/storefront/1/large.webp', alt: 'A green tube' },
    { url: 'https://files.omnivosoft.com/storefront/2/large.webp', alt: 'The back' },
  ],
};

function shareAt(address: string) {
  return productShare(product, new URL(address));
}

describe('productShare', () => {
  it('gives the page’s words, price and first photo', () => {
    expect(shareAt('https://www.sunanshop.com/p/neem-face-wash')).toEqual({
      title: 'Neem face wash',
      description: 'For oily skin',
      url: 'https://www.sunanshop.com/p/neem-face-wash',
      image: { url: 'https://files.omnivosoft.com/storefront/1/large.webp', alt: 'A green tube' },
      price: '229.50',
    });
  });

  it('keeps add=1 in the address and nothing else', () => {
    expect(shareAt('https://a.omnivosoft.com/p/neem-face-wash?fbclid=x&add=1').url).toBe(
      'https://a.omnivosoft.com/p/neem-face-wash?add=1',
    );
    expect(shareAt('https://a.omnivosoft.com/p/neem-face-wash?add=2&utm_source=fb').url).toBe(
      'https://a.omnivosoft.com/p/neem-face-wash',
    );
  });

  it('is https on a real host even when the proxy’s scheme is lost, and http on this machine', () => {
    expect(shareAt('http://nirvorshop.omnivosoft.com/p/neem-face-wash').url).toBe(
      'https://nirvorshop.omnivosoft.com/p/neem-face-wash',
    );
    expect(shareAt('http://nirvorshop.localhost:4321/p/neem-face-wash').url).toBe(
      'http://nirvorshop.localhost:4321/p/neem-face-wash',
    );
  });

  it('makes a photo’s path a whole address', () => {
    const mock = { ...product, images: [{ url: '/mock/products/neem.png', alt: 'Neem' }] };
    expect(productShare(mock, new URL('https://shop.test/p/neem-face-wash')).image?.url).toBe(
      'https://shop.test/mock/products/neem.png',
    );
  });
});
