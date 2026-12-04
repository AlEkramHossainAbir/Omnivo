import { sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 24b: the two roles of a billing transaction. The API connects as omnivo_app, which may only
// read a workspace's payments and add-ons (0097); everything a payment writes (the payment, the
// subscription, the add-ons, a coupon's use, the receipt counter) is omnivo_platform's. The audit
// row and the outbox event are the workspace's own tables, which only omnivo_app writes. So one
// transaction, with the workspace's tenant context set, switches between the two:
//
//   withTenant(async (tx) => { await asPlatform(tx); …the platform's writes…;
//     await asApp(tx, () => audit(…)) })
//
// LOCAL, like PlatformDb: the role ends with the transaction, so the pooled connection is
// omnivo_app again for the next request, whatever happened. The roles are written here, never
// taken from a request.

export async function asPlatform(tx: Transaction): Promise<void> {
  await tx.execute(sql`SET LOCAL ROLE omnivo_platform`);
}

// fn runs as the connection's own role (omnivo_app: ROLE NONE is the role the connection signed
// in with); the platform's role is back after it. Not in a `finally`: when fn throws, the
// transaction is aborted and rolls back, and one more statement would only hide fn's error
export async function asApp<T>(tx: Transaction, fn: () => Promise<T>): Promise<T> {
  await tx.execute(sql`SET LOCAL ROLE NONE`);
  const result = await fn();
  await tx.execute(sql`SET LOCAL ROLE omnivo_platform`);
  return result;
}
