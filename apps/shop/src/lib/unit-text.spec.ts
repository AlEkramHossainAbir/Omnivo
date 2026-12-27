import { describe, expect, it } from 'vitest';

import { shopLocale } from './locale';
import { lineQuantityText, perUnitText } from './unit-text';

const en = await shopLocale('en');
const bn = await shopLocale('bn');
const box = { unitName: 'Box', baseUnitName: 'Piece', quantity: '42' };

describe('unit text', () => {
  it('says what one of a listing is', () => {
    expect(perUnitText({ unitName: 'Piece', pack: null }, en)).toBe('Per Piece');
    expect(perUnitText({ unitName: 'Box', pack: box }, en)).toBe('Per Box (42 Piece)');
    expect(perUnitText({ unitName: 'Box', pack: box }, bn)).toBe('প্রতি Box (৪২ Piece)');
  });

  it('keeps a pack’s decimals', () => {
    const sack = { unitName: 'Sack', baseUnitName: 'Kilogram', quantity: '2.5' };
    expect(perUnitText({ unitName: 'Sack', pack: sack }, en)).toBe('Per Sack (2.5 Kilogram)');
    expect(lineQuantityText({ quantity: 3, unitPrice: '200', pack: sack }, en)).toBe(
      '3 Sack (7.5 Kilogram) × ৳200',
    );
  });

  it('says how many pieces an order line comes to', () => {
    expect(lineQuantityText({ quantity: 2, unitPrice: '229', pack: null }, en)).toBe('2 × ৳229');
    expect(lineQuantityText({ quantity: 2, unitPrice: '750', pack: box }, en)).toBe(
      '2 Box (84 Piece) × ৳750',
    );
  });
});
