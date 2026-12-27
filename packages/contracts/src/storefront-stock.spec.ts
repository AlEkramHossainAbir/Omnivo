import { describe, expect, it } from 'vitest';

import { type CartStockLine, shopCartStock } from './storefront-stock.js';

// Step 43: a piece and a box of one variant take from one stock
const piece = (quantity: number, free: string): CartStockLine => ({
  variantId: 'kitkat',
  factor: '1',
  free,
  inStock: true,
  quantity,
});
const box = (quantity: number, free: string): CartStockLine => ({
  ...piece(quantity, free),
  factor: '42.000000',
});

describe('shopCartStock', () => {
  it('counts a box and pieces of one variant together', () => {
    // 1 box and 5 pcs need 47
    expect(shopCartStock([box(1, '47'), piece(5, '47')])).toEqual([
      { available: true, maxQuantity: 1 },
      { available: true, maxQuantity: 5 },
    ]);
    // With 46, the line added last does not fit; 4 pcs would
    expect(shopCartStock([box(1, '46'), piece(5, '46')])).toEqual([
      { available: true, maxQuantity: 1 },
      { available: false, maxQuantity: 4 },
    ]);
  });

  it('sells at most the whole boxes there are', () => {
    expect(shopCartStock([box(1, '125.0000')])).toEqual([{ available: true, maxQuantity: 2 }]);
    expect(shopCartStock([box(3, '125.0000')])).toEqual([{ available: false, maxQuantity: 2 }]);
  });

  it('keeps variants apart, and skips a listing that is gone', () => {
    const other = { ...piece(3, '3'), variantId: 'stevia' };
    expect(shopCartStock([box(1, '42'), null, other])).toEqual([
      { available: true, maxQuantity: 1 },
      null,
      { available: true, maxQuantity: 3 },
    ]);
  });

  it('counts a pack of a part exactly', () => {
    // 0.3 kg in packs of 0.1 is 3, not 2.9999
    const pack = { ...piece(3, '0.3000'), factor: '0.100000' };
    expect(shopCartStock([pack])).toEqual([{ available: true, maxQuantity: 3 }]);
  });
});
