import { describe, expect, it } from 'vitest';

import { mockQuoteContext } from '../data/mock/mock-source';
import { mockCatalog } from '../data/mock/products';
import { quoteCart } from '../data/mock/quote';
import { isCartQuote, lineStock, oneLess } from './quote';

describe('isCartQuote', () => {
  const context = mockQuoteContext(new Date('2026-11-11T10:00:00+06:00'));

  // The guard is hand-written, so it is tested against what the server really sends: every kind
  // of line the mock source can answer
  it('takes the answers the quote route sends', () => {
    const inStock = mockCatalog.find((listing) => listing.inStock);
    const outOfStock = mockCatalog.find((listing) => !listing.inStock);
    if (!inStock || !outOfStock) throw new Error('the mock catalog needs both kinds');

    const quote = quoteCart(
      {
        lines: [
          { listingId: inStock.id, quantity: 3 },
          { listingId: outOfStock.id, quantity: 1 },
          { listingId: 'lst-gone', quantity: 2 },
        ],
      },
      context,
    );
    expect(quote.lines.map((line) => line.status)).toEqual([
      'available',
      'out_of_stock',
      'unavailable',
    ]);
    expect(isCartQuote(quote)).toBe(true);
    expect(isCartQuote(quoteCart({ lines: [] }, context))).toBe(true);
  });

  it('refuses a body it could not draw', () => {
    const line = {
      status: 'available',
      listingId: 'lst-a',
      slug: 'neem',
      name: 'Neem',
      packSize: '150ml',
      originCountry: null,
      image: { url: '/mock/neem.png', alt: 'Neem' },
      quantity: 1,
      unitPrice: '229.0000',
      lineTotal: '229.0000',
      maxQuantity: 99,
    };
    const quote = { lines: [line], itemCount: 1, subtotal: '229.0000' };
    expect(isCartQuote(quote)).toBe(true);

    // A problem+json body, an unknown status, a missing price and an image on another scheme
    expect(isCartQuote({ type: 'about:blank', status: 500, code: 'internal_error' })).toBe(false);
    expect(isCartQuote({ ...quote, lines: [{ ...line, status: 'reserved' }] })).toBe(false);
    expect(isCartQuote({ ...quote, lines: [{ ...line, lineTotal: undefined }] })).toBe(false);
    expect(isCartQuote({ ...quote, lines: [{ ...line, maxQuantity: '2' }] })).toBe(false);
    expect(
      isCartQuote({
        ...quote,
        lines: [{ ...line, image: { url: 'javascript:alert(1)', alt: 'x' } }],
      }),
    ).toBe(false);
    expect(isCartQuote({ ...quote, subtotal: 229 })).toBe(false);
  });

  it("takes the contract's picture addresses: MinIO's http on this computer, never http elsewhere", () => {
    const line = {
      status: 'available',
      listingId: 'lst-a',
      slug: 'neem',
      name: 'Neem',
      packSize: '150ml',
      originCountry: null,
      quantity: 1,
      unitPrice: '229.0000',
      lineTotal: '229.0000',
      maxQuantity: 99,
    };
    const quoteWith = (url: string) => ({
      lines: [{ ...line, image: { url, alt: 'Neem' } }],
      itemCount: 1,
      subtotal: '229.0000',
    });
    expect(isCartQuote(quoteWith('http://localhost:9000/omnivo/storefront/a/small.webp'))).toBe(
      true,
    );
    expect(isCartQuote(quoteWith('https://media.omnivo.shop/storefront/a/small.webp'))).toBe(true);
    expect(isCartQuote(quoteWith('http://media.omnivo.shop/storefront/a/small.webp'))).toBe(false);
    expect(isCartQuote(quoteWith('http://localhost.evil.com/a.webp'))).toBe(false);
    expect(isCartQuote(quoteWith('//evil.com/a.webp'))).toBe(false);
  });
});

describe('a line and its stock', () => {
  it('tells none, too many, all of it and enough apart', () => {
    expect(lineStock(0, 1)).toBe('none');
    expect(lineStock(2, 3)).toBe('over');
    expect(lineStock(2, 2)).toBe('limit');
    expect(lineStock(2, 1)).toBe('enough');
    // 99 is the cart's own limit, not the shop's stock
    expect(lineStock(99, 99)).toBe('enough');
  });

  it('takes one away, or comes down to what there is', () => {
    expect(oneLess(5, 3)).toBe(2);
    expect(oneLess(2, 3)).toBe(2);
    expect(oneLess(2, 9)).toBe(2);
  });
});
