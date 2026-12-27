import { describe, expect, it } from 'vitest';

import {
  followProduct,
  type ListedProduct,
  listingNameOf,
  ownPrice,
  priceOfUnit,
} from './storefront-follow.js';

const before: ListedProduct = { productName: 'Neem wash', optionValues: [], salePrice: '299.0000' };
const after: ListedProduct = { productName: 'Neem face wash', optionValues: [], salePrice: '320' };

describe('followProduct', () => {
  it('takes the product’s new name and leaves a name typed for the shop', () => {
    expect(followProduct({ name: 'Neem wash', priceOverride: null }, before, after).name).toBe(
      'Neem face wash',
    );
    expect(followProduct({ name: 'Himalaya Neem', priceOverride: null }, before, after).name).toBe(
      'Himalaya Neem',
    );
  });

  it('follows a renamed option', () => {
    const was = { ...before, optionValues: ['150ml'] };
    const is = { ...before, optionValues: ['200ml'] };
    const listing = { name: listingNameOf('Neem wash', ['150ml']), priceOverride: null };
    expect(followProduct(listing, was, is).name).toBe('Neem wash · 200ml');
  });

  it('drops a shop price that only repeated the product’s, and keeps a real one', () => {
    const own = (priceOverride: string) =>
      followProduct({ name: 'x', priceOverride }, before, after).priceOverride;
    expect(own('299')).toBeNull();
    expect(own('250.0000')).toBe('250.0000');
  });

  it('keeps the shop’s price when the product’s is emptied', () => {
    const emptied = { ...after, salePrice: null };
    expect(followProduct({ name: 'x', priceOverride: '299' }, before, emptied).priceOverride).toBe(
      '299',
    );
  });
});

describe('ownPrice', () => {
  it('is none when it is the product’s own price', () => {
    expect(ownPrice('299', '299.0000')).toBeNull();
    expect(ownPrice('280', '299.0000')).toBe('280');
    expect(ownPrice('280', null)).toBe('280');
    expect(ownPrice(null, '299')).toBeNull();
  });
});

// Step 43: what a pack listing follows
describe('priceOfUnit', () => {
  const product = {
    units: [
      { unitId: 'box', factor: '20.000000', salePrice: '900.0000' },
      { unitId: 'case', factor: '40.000000', salePrice: null },
    ],
  };

  it('is the piece’s price, the pack’s own, or the pieces’ together', () => {
    expect(priceOfUnit(product, { salePrice: '50.0000' }, null)).toBe('50.0000');
    expect(priceOfUnit(product, { salePrice: '50.0000' }, 'box')).toBe('900.0000');
    expect(Number(priceOfUnit(product, { salePrice: '50.0000' }, 'case'))).toBe(2000);
  });

  it('is none without a price, or when the pack is gone', () => {
    expect(priceOfUnit(product, { salePrice: null }, 'case')).toBeNull();
    expect(priceOfUnit(product, { salePrice: '50.0000' }, 'dozen')).toBeNull();
  });
});
