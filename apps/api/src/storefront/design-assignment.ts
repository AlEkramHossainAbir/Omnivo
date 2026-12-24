import { assignedDesignOf, type ShopDesignId } from '@omnivo/contracts';
import { storefrontDesignGrants } from '@omnivo/db';
import { asc, eq, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';

// Step 42: one lock per workspace, taken by the shop's first save and by the console's template
// change. Without it, a change that lands while the shop is being set up finds no shop to change,
// and the new shop, which read the template before that, would start with the old one
export async function lockDesign(tx: Transaction, tenantId: string): Promise<void> {
  const key = `shop-design:${tenantId}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

// The template given to the workspace: the newest row, or Classic with none. Works as omnivo_app
// (tenant_isolation shows its own rows, SELECT only) and as omnivo_platform (every row, so the
// tenant is in the WHERE)
export async function assignedDesign(tx: Transaction, tenantId: string): Promise<ShopDesignId> {
  const rows = await tx
    .select({ design: storefrontDesignGrants.design })
    .from(storefrontDesignGrants)
    .where(eq(storefrontDesignGrants.tenantId, tenantId))
    .orderBy(asc(storefrontDesignGrants.grantedAt), asc(storefrontDesignGrants.design));
  return assignedDesignOf(rows.map((row) => row.design));
}
