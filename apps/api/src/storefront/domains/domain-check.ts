import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Db, storefrontDomains } from '@omnivo/db';
import { and, eq, inArray } from 'drizzle-orm';

import { getTenantId, runWithTenant } from '../../common/tenant/tenant-context.js';
import type { WithTenant } from '../../common/tenant/with-tenant.js';
import { RELAY_DB, WITH_TENANT } from '../../infra/tokens.js';
import { DomainWork } from './domain-work.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Step 29f: every 5 minutes (STOREFRONT_DOMAIN_CHECK_MINUTES), the shops' own domains. A pending
// one is asked about each time, so a shop goes live within 5 minutes of its CNAME (and times out
// after its week); an active one once a day, which is how a domain that stopped working is found
// (G6). Two halves on two roles, like 28a's parcel poll:
// 1. as omnivo_worker (RELAY_DB): which workspaces have a pending or an active domain. 0110 lets
//    it read the workspace and the status of those rows only
// 2. as omnivo_app inside each one: its row, and DomainWork as the job does it
// Provided by WorkerModule only.
@Injectable()
export class DomainCheck {
  private readonly logger = new Logger(DomainCheck.name);

  constructor(
    @Inject(RELAY_DB) private readonly relayDb: Db,
    @Inject(WITH_TENANT) private readonly withTenant: WithTenant,
    private readonly work: DomainWork,
  ) {}

  // The number of domains asked about
  async run(): Promise<number> {
    const tenants = await this.relayDb
      .selectDistinct({ tenantId: storefrontDomains.tenantId })
      .from(storefrontDomains)
      .where(inArray(storefrontDomains.status, ['pending', 'active']));
    let asked = 0;
    for (const { tenantId } of tenants) {
      try {
        asked += await runWithTenant(tenantId, () => this.check());
      } catch (error) {
        // One workspace's failure (Cloudflare down for a moment) must not stop the others; the
        // next check, 5 minutes later, asks again
        this.logger.warn(`domain (tenant ${tenantId}): ${String(error)}`);
      }
    }
    return asked;
  }

  private async check(): Promise<number> {
    const [row] = await this.withTenant((tx) =>
      tx
        .select({
          id: storefrontDomains.id,
          status: storefrontDomains.status,
          checkedAt: storefrontDomains.checkedAt,
        })
        .from(storefrontDomains)
        .where(
          and(
            eq(storefrontDomains.tenantId, getTenantId()),
            inArray(storefrontDomains.status, ['pending', 'active']),
          ),
        ),
    );
    if (row === undefined) return 0;
    // Active and asked about in the last day: nothing to ask yet
    if (
      row.status === 'active' &&
      row.checkedAt !== null &&
      Date.now() - row.checkedAt.getTime() < DAY_MS
    ) {
      return 0;
    }
    await this.work.run(row.id);
    return 1;
  }
}
