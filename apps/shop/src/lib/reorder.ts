import type { CartLine } from './cart';

// Step 35a: what "Order again" answers (server/account-api.ts → answerReorder)
export interface Reorder {
  lines: CartLine[];
  // The names of what the shop has taken out or has none of now
  missing: string[];
}

// A hand-written guard, like the cart's: Zod would come into the page's script for this one check
export function isReorder(value: unknown): value is Reorder {
  if (typeof value !== 'object' || value === null) return false;
  if (!('lines' in value) || !('missing' in value)) return false;
  const { lines, missing } = value;
  return (
    Array.isArray(lines) &&
    lines.every(
      (line: unknown) =>
        typeof line === 'object' &&
        line !== null &&
        'listingId' in line &&
        typeof line.listingId === 'string' &&
        'quantity' in line &&
        typeof line.quantity === 'number',
    ) &&
    Array.isArray(missing) &&
    missing.every((name: unknown) => typeof name === 'string')
  );
}
