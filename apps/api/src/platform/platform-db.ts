import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '@omnivo/db';
import { type SQL, sql } from 'drizzle-orm';

import type { Transaction } from '../common/tenant/with-tenant.js';
import { DB } from '../infra/tokens.js';

type AccessMode = 'read only' | 'read write';

// Step 23a: how the platform's routes reach the database (decision 11). The API connects as
// omnivo_app, which migration 0091 closed to every plan_* and platform_* table. Each transaction
// here first becomes the role its caller needs, so the database itself, not only a route's
// guard, says which code may touch a price. Like ShopDb (storefront/shop-db.ts), and never with a
// tenant: these rows belong to no workspace, and the roles below can read no workspace table.
@Injectable()
export class PlatformDb {
  constructor(@Inject(DB) private readonly db: Db) {}

  // The Admin console's routes, as omnivo_platform. Read-write only where a route writes: the
  // reads pass readOnly, so a bug in one of them cannot change a price either
  staff<T>(
    fn: (tx: Transaction) => Promise<T>,
    { readOnly = false }: { readOnly?: boolean } = {},
  ): Promise<T> {
    return this.run(sql`omnivo_platform`, readOnly ? 'read only' : 'read write', fn);
  }

  // The website's read of the newest release, as omnivo_public: three columns of plan_releases
  // and nothing of the draft (0091's step 4)
  publicRead<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.run(sql`omnivo_public`, 'read only', fn);
  }

  // A preview link draws the draft for a route anyone may call, so it needs omnivo_platform's
  // reads. Always read only: a public route that held the console's role read-write would be the
  // widest door in the API
  previewRead<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.run(sql`omnivo_platform`, 'read only', fn);
  }

  private run<T>(
    role: SQL,
    accessMode: AccessMode,
    fn: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.db.transaction(
      async (tx) => {
        // LOCAL: until this transaction ends, so the pooled connection is omnivo_app again for the
        // next request. The role is one of the two written above, never a value from the request
        await tx.execute(sql`SET LOCAL ROLE ${role}`);
        return fn(tx);
      },
      {
        accessMode,
        // A read sees one moment of the database for all its queries. A draft is read in three
        // (products, prices, entitlements), and without this a save that commits between them
        // would show half of it. A read-only REPEATABLE READ transaction takes no lock and never
        // fails for a write it raced; the writes stay READ COMMITTED, under the draft's lock
        isolationLevel: accessMode === 'read only' ? 'repeatable read' : 'read committed',
      },
    );
  }
}
