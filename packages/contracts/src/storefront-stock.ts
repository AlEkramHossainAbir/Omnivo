import { SHOP_CART_MAX_QUANTITY } from './storefront.js';
import { compareQuantity, subtractQuantity, toBaseQuantity } from './quantities.js';

// Step 43: whether a shop's cart can be sold from the stock there is. A piece and a pack of one
// variant are two listings on one stock, so the lines are counted together, in base units: with 46
// pcs free, 1 box of 42 and 5 pcs do not fit. The shop's mock has no packs and keeps its own count.

export interface CartStockLine {
  variantId: string;
  // Base units in one of the line's unit: '1' for the base unit
  factor: string;
  // Free to sell of the variant, in base units
  free: string;
  inStock: boolean;
  quantity: number;
}

export interface CartStockCount {
  available: boolean;
  // The most of this line the cart can have beside its other lines, at most the cart's own 99
  maxQuantity: number;
}

// One answer per line, in the lines' order; null for a line whose listing is gone. The cart's first
// lines take the stock first, so the line added last is the one that says "out of stock"
export function shopCartStock(lines: readonly (CartStockLine | null)[]): (CartStockCount | null)[] {
  const left = new Map<string, string>();
  const taken = lines.map((line) => {
    if (line === null) return null;
    const free = left.get(line.variantId) ?? line.free;
    const wants = toBaseQuantity(String(line.quantity), line.factor, 4);
    const fits = line.inStock && compareQuantity(free, wants) >= 0;
    left.set(line.variantId, fits ? subtractQuantity(free, wants) : free);
    return fits ? wants : null;
  });
  return lines.map((line, index) => {
    if (line === null) return null;
    const own = taken[index] ?? null;
    // What the other lines leave, with this line's own part put back
    const rest = left.get(line.variantId) ?? line.free;
    const room = Number(rest) + Number(own ?? '0');
    // A count for the stepper, not stock math: `available` above compares the exact decimals. The
    // small part added keeps 0.3 / 0.1 from being 2.9999
    const fit = Math.floor(room / Number(line.factor) + 1e-9);
    return {
      available: own !== null,
      maxQuantity: Math.min(
        Math.max(fit, own === null ? 0 : line.quantity),
        SHOP_CART_MAX_QUANTITY,
      ),
    };
  });
}
