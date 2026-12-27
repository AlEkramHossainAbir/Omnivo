import { multiplyMoney, subtractMoney } from '@omnivo/contracts';
import { describe, expect, it } from 'vitest';

import { challanPackGross } from './order-moves.js';
import { baseQuantityOf, exactLine, wholePacks } from './pack-lines.js';

// Step 43: a pack line in the ERP's documents, to the paisa
describe('exactLine', () => {
  it('writes a box in pieces at exactly the box’s money', () => {
    for (const [total, quantity] of [
      ['750.0000', '42.0000'],
      ['900.0000', '20.0000'],
      ['0.0100', '3.0000'],
      ['99999.9900', '7.0000'],
    ] as const) {
      const line = exactLine(total, quantity);
      expect(Number(line.discount)).toBeGreaterThanOrEqual(0);
      expect(Number(subtractMoney(multiplyMoney(quantity, line.unitPrice), line.discount))).toBe(
        Number(total),
      );
    }
  });
});

describe('wholePacks', () => {
  it('is the packs when they are whole, else null', () => {
    expect(wholePacks('84.0000', '42.000000')).toBe('2');
    expect(wholePacks('40.0000', '42.000000')).toBeNull();
    expect(wholePacks('10.0000', '42.000000')).toBeNull();
    expect(wholePacks('5.0000', '2.500000')).toBe('2');
  });
});

describe('baseQuantityOf', () => {
  it('is what the line takes out of stock', () => {
    expect(Number(baseQuantityOf({ quantity: 2, factor: '42.000000' }))).toBe(84);
    expect(Number(baseQuantityOf({ quantity: 3, factor: '1.000000' }))).toBe(3);
  });
});

describe('challanPackGross', () => {
  it('spreads one box over the two batches it was filled from', () => {
    const gross = challanPackGross(
      [
        { id: 'a', orderLineId: 'so1', unitId: 'pcs', quantity: '30.0000' },
        { id: 'b', orderLineId: 'so1', unitId: 'pcs', quantity: '12.0000' },
        // A line sold by the piece is billed by its own price: not in the answer
        { id: 'c', orderLineId: 'so2', unitId: 'pcs', quantity: '5.0000' },
      ],
      new Map([
        ['so1', { unitId: 'box', quantity: '1.0000', unitPrice: '750.0000' }],
        ['so2', { unitId: 'pcs', quantity: '5.0000', unitPrice: '20.0000' }],
      ]),
    );
    expect([...gross.keys()]).toEqual(['a', 'b']);
    expect(Number(gross.get('a'))).toBe(535.71);
    expect(Number(gross.get('b'))).toBe(214.29);
  });
});
