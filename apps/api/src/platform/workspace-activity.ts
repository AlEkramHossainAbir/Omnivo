import type { Db } from '@omnivo/db';
import { sql } from 'drizzle-orm';

// Step 41 (U1, U2): the workspace was used now. Called for every token AuthService makes (a
// sign-in, a switch, a refresh), so a person who stays signed in counts as using it.
//
// At most one write an hour per workspace: the WHERE makes every other call a read of one row by
// its key, which changes nothing and takes no lock. The job counts in days, so an hour can never
// change its answer, while a write on every refresh would be four writes an hour per open tab on
// the same row. now() is the database's clock, the same clock the job compares with.
//
// The plain connection is omnivo_app, which may update this one column (0126). tenants has no
// row-level security, so no tenant context is needed. updated_at is not touched: it means "the
// workspace's own data changed", and a refresh changes nothing a person typed
export async function touchWorkspace(db: Db, tenantId: string): Promise<void> {
  await db.execute(sql`
    UPDATE tenants
    SET last_active_at = now()
    WHERE id = ${tenantId}::uuid
      AND last_active_at < now() - interval '1 hour'
  `);
}
