import {
  addMoney,
  compareMoney,
  compareQuantity,
  multiplyMoney,
  plainQuantity,
  sameFactor,
  subtractMoney,
  toBaseQuantity,
  unitCostOf,
} from '@omnivo/contracts';
import { productUnits } from '@omnivo/db';
import { and, eq, inArray } from 'drizzle-orm';

import { getTenantId } from '../../common/tenant/tenant-context.js';
import type { Transaction } from '../../common/tenant/with-tenant.js';
import type { OrderLineRow } from './order-view.js';

// Step 43: a pack line ("1 box of 42 at ৳750") in the ERP's documents. The sales order and the
// invoice say it as it was sold, 1 box at ৳750. The challan is always in the base unit, because a
// box may be filled from two batches, and what comes back is counted in pieces.

// What an order line takes out of stock, in the base unit: "84", or "2" for a line in pieces, with no
// zeros at the end, because the Packed dialog shows it as it is
export function baseQuantityOf(line: Pick<OrderLineRow, 'quantity' | 'factor'>): string {
  return plainQuantity(toBaseQuantity(String(line.quantity), line.factor, 4));
}

// A line in pieces that is worth exactly `total`: ৳750 over 42 pcs is ৳17.8572 each, less the paisa
// that 42 × ৳17.8572 is over. The price is rounded up, so the difference is always a discount
export function exactLine(
  total: string,
  quantity: string,
): { unitPrice: string; discount: string } {
  let unitPrice = unitCostOf(total, quantity);
  while (compareMoney(multiplyMoney(quantity, unitPrice), total) < 0) {
    unitPrice = addMoney(unitPrice, '0.0001');
  }
  return { unitPrice, discount: subtractMoney(multiplyMoney(quantity, unitPrice), total) };
}

// How many whole packs a quantity of pieces is ("84" of 42 = "2"), or null when it is not whole
export function wholePacks(baseQuantity: string, factor: string): string | null {
  const count = String(Math.round(Number(baseQuantity) / Number(factor)));
  return count !== '0' && compareQuantity(toBaseQuantity(count, factor, 4), baseQuantity) === 0
    ? count
    : null;
}

// Whether the product still has this pack with this many pieces. An order keeps the pack it was
// sold with; a document can name only a pack the product has now, so after a change of the pack the
// line is written in pieces (exactLine), at the same money
export async function livePacks(
  tx: Transaction,
  lines: readonly { productId: string; unitId: string | null; factor: string }[],
): Promise<(line: { productId: string; unitId: string | null; factor: string }) => boolean> {
  const productIds = lines.flatMap((line) => (line.unitId === null ? [] : [line.productId]));
  if (productIds.length === 0) return () => false;
  const rows = await tx
    .select({
      productId: productUnits.productId,
      unitId: productUnits.unitId,
      factor: productUnits.factor,
    })
    .from(productUnits)
    .where(
      and(eq(productUnits.tenantId, getTenantId()), inArray(productUnits.productId, productIds)),
    );
  const factors = new Map(rows.map((row) => [`${row.productId}:${row.unitId}`, row.factor]));
  return (line) => {
    const factor = factors.get(`${line.productId}:${line.unitId ?? ''}`);
    return factor !== undefined && sameFactor(plainQuantity(factor), plainQuantity(line.factor));
  };
}
