import { sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 23a: one lock for the whole draft. Every change to the draft and every publish takes it
// first, so they run one after another:
// - two new products never take the same place at the end (both would read the same highest
//   place, and the second would fail on the unique key with a 500)
// - a publish never copies half of a save: it reads the products, then their prices, then their
//   entitlements, and under READ COMMITTED a save that commits in between would mix two drafts
// A transaction-level advisory lock, like the opening balances' (journal/opening-balances.service
// .ts): it ends with the transaction, and the database, not one API process, holds it, so it
// works with many API processes too. The reads (the list, the draft screen) never take it.
// The text names the lock; hashtextextended turns it into the lock's number
export async function lockDraft(tx: Transaction): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('plan_draft', 0))`);
}
