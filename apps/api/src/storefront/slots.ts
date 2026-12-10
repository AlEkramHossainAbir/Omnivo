import { type ShopDeliverySlot, slotKey } from '@omnivo/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 29d.3: delivery time slots (decision E5 and 10.2), the database half: the orders each slot
// took, and its lock. Which slots are open is the pure half, in the contracts since 29d.6
// (storefront-slots.ts), so the shop's mock source works it out the same way.

const takenRowSchema = z.object({
  // Cast to text in the query, so the key is the ISO day ("2026-12-08") whatever the driver does
  // with a date column
  slot_date: z.string(),
  slot_from: z.string(),
  slot_to: z.string(),
  taken: z.number().int(),
});

// The orders each slot took between two days, both included, from 0106's function: the shop's
// roles may not read the orders themselves. An empty range asks nothing
export async function slotTaken(
  tx: Transaction,
  first: string,
  last: string,
): Promise<Map<string, number>> {
  const rows = z
    .array(takenRowSchema)
    .parse(
      await tx.execute(
        sql`SELECT slot_date::text AS slot_date, slot_from, slot_to, taken FROM storefront_slot_taken(${first}::date, ${last}::date)`,
      ),
    );
  return new Map(
    rows.map((row) => [slotKey(row.slot_date, row.slot_from, row.slot_to), row.taken]),
  );
}

// One shop's place in one slot on one day, for the length of the order's transaction (decision
// E5). Two shoppers who pick the last place wait here for each other, and the second counts the
// first one's order. By the day and hours, like the count: two slots with the same hours share
// one window, so they share the lock too
export async function lockSlot(
  tx: Transaction,
  tenantId: string,
  date: string,
  slot: ShopDeliverySlot,
): Promise<void> {
  const key = `storefront_slot:${tenantId}:${slotKey(date, slot.from, slot.to)}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
